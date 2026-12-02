import { expect } from 'chai';
import { describe, it, before, after } from 'mocha';
import mysql, { type Pool, type RowDataPacket } from 'mysql2/promise';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { AuthService, sessionHash } from '../src/auth/service.js';
import { MysqlAuthRepository } from '../src/auth/repository.js';
import { databaseConfig } from '../src/database/config.js';
import { initializeSchema } from '../src/database/schema.js';
import { getSessionReadDatabase, getRevocationDatabase, closeDatabase } from '../src/database/pool.js';
import { assertAuthSchema } from '../src/database/readiness.js';
import { migrateAuthSessions } from '../src/database/migrations/001-auth-sessions.js';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });
describe('Authentication with MySQL', function (): void {
  this.timeout(30000);
  let database: Pool;
  const email = randomUUID() + '@example.test';
  before(async (): Promise<void> => {
    try {
      const config = databaseConfig();
      if (!String(config.database).endsWith('_test')) throw new Error('Use a dedicated DB_NAME ending in _test');
      database = mysql.createPool(config);
      await initializeSchema(database);
      await migrateAuthSessions(database);
      await migrateAuthSessions(database);
      await assertAuthSchema(database);
    } catch (error: unknown) { throw new Error('Auth database setup failed', { cause: error }); }
  });
  after(async (): Promise<void> => {
    try { if (database) await database.execute('DELETE FROM users WHERE email = ?', [email]); }
    catch (error: unknown) { throw new Error('Auth fixture cleanup failed', { cause: error }); }
    finally {
      try { await database?.end(); }
      catch (error: unknown) { throw new Error('Auth connection cleanup failed', { cause: error }); }
    }
  });
  it('reserves credential and logout capacity when the profile pool is occupied', async (): Promise<void> => {
    const held: Awaited<ReturnType<Pool['getConnection']>>[] = [];
    const repository = new MysqlAuthRepository();
    function bounded<T>(operation: Promise<T>): Promise<T> {
      let timer: ReturnType<typeof setTimeout>;
      return Promise.race([operation, new Promise<never>((_resolve, reject): void => {
        timer = setTimeout(() => reject(new Error('Independent pool operation stalled')), 3000);
      })]).finally(() => clearTimeout(timer));
    }
    try {
      held.push(await getSessionReadDatabase().getConnection());
      held.push(await getSessionReadDatabase().getConnection());
      // Both profile connections are held, but credentials and revocation must still run.
      await bounded(repository.findUser(email));
      await bounded(repository.deleteSession(sessionHash('nonexistent-isolation-fixture')));
      held.push(await getRevocationDatabase().getConnection());
      // Occupying logout capacity must not exhaust the credential pool either.
      await bounded(repository.findUser(email));
    } catch (error: unknown) { throw new Error('Auth pool isolation failed', { cause: error }); }
    finally {
      for (const connection of held) connection.release();
      try { await closeDatabase(); }
      catch (error: unknown) { throw new Error('Isolated pool cleanup failed', { cause: error }); }
    }
  });
  it('persists accounts and sessions, enforces expiry and revokes logout', async (): Promise<void> => {
    const service = new AuthService(new MysqlAuthRepository(() => database, () => database, () => database));
    const app = createApp(pino({ level: 'silent' }), service);
    const account = { name: 'Integration user', email, password: 'Integration password 123!' };
    try {
      const created = await request(app).post('/api/auth/register').send(account).expect(201);
      const [users] = await database.execute<RowDataPacket[]>('SELECT password_hash FROM users WHERE id = ?', [created.body.user.id]);
      expect(users[0].password_hash).to.match(/^scrypt-v1:/);
      await request(app).post('/api/auth/register').send(account).expect(409);
      await request(app).post('/api/auth/login').send({ ...account, password: 'Wrong password 123!' }).expect(401);
      const login = await request(app).post('/api/auth/login').send(account).expect(200);
      const cookie = String(login.headers['set-cookie'][0]).split(';')[0];
      const token = cookie.split('=')[1];
      const [sessions] = await database.execute<RowDataPacket[]>('SELECT token_hash FROM auth_sessions WHERE user_id = ?', [created.body.user.id]);
      expect(sessions[0].token_hash).to.equal(sessionHash(token));
      const me = await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);
      expect(me.body.user.id).to.equal(created.body.user.id);
      // Force a duplicate-key insertion failure after revocation: rollback must restore the old token.
      const repository = new MysqlAuthRepository(() => database, () => database, () => database);
      const occupiedHash = sessionHash('occupied-test-token');
      await repository.replaceSession(occupiedHash, created.body.user.id, new Date(Date.now() + 60000));
      let rejected = false;
      try { await repository.replaceSession(occupiedHash, created.body.user.id, new Date(Date.now() + 60000), sessionHash(token)); }
      catch { rejected = true; }
      expect(rejected).to.equal(true);
      await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);
      // A successful rotation must revoke the old token and authenticate the new one.
      const rotated = await request(app).post('/api/auth/login').set('Cookie', cookie).send(account).expect(200);
      const rotatedCookie = String(rotated.headers['set-cookie'][0]).split(';')[0];
      await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401);
      await request(app).get('/api/auth/me').set('Cookie', rotatedCookie).expect(200);
      await repository.deleteSession(occupiedHash);
      await database.execute('UPDATE auth_sessions SET expires_at = ? WHERE token_hash = ?', [new Date(0), sessionHash(rotatedCookie.split('=')[1])]);
      await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401);
      await request(app).get('/api/auth/me').set('Cookie', rotatedCookie).expect(401);
      const secondLogin = await request(app).post('/api/auth/login').send(account).expect(200);
      const secondCookie = String(secondLogin.headers['set-cookie'][0]).split(';')[0];
      await request(app).post('/api/auth/logout').set('Cookie', secondCookie).send({}).expect(204);
      await request(app).get('/api/auth/me').set('Cookie', secondCookie).expect(401);
      const third = await request(app).post('/api/auth/login').send(account).expect(200);
      await database.execute('DELETE FROM users WHERE id = ?', [created.body.user.id]);
      await request(app).get('/api/auth/me').set('Cookie', String(third.headers['set-cookie'][0]).split(';')[0]).expect(401);
      const [remaining] = await database.execute<RowDataPacket[]>('SELECT token_hash FROM auth_sessions WHERE user_id = ?', [created.body.user.id]);
      expect(remaining).to.have.length(0);
    } catch (error: unknown) { throw new Error('Auth MySQL lifecycle failed', { cause: error }); }
  });
});
