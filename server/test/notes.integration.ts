import { expect } from 'chai';
import { describe, it, before, after } from 'mocha';
import mysql, { type Pool } from 'mysql2/promise';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { AuthService, sessionHash } from '../src/auth/service.js';
import { MysqlAuthRepository } from '../src/auth/repository.js';
import { NotesService } from '../src/notes/service.js';
import { MysqlNotesRepository } from '../src/notes/repository.js';
import { databaseConfig } from '../src/database/config.js';
import { initializeSchema } from '../src/database/schema.js';
import { migrateAuthSessions } from '../src/database/migrations/001-auth-sessions.js';

describe('Notes with MySQL', function (): void {
  this.timeout(30000);
  let database: Pool; const users: number[] = [];
  before(async (): Promise<void> => {
    try {
      const config = databaseConfig();
      if (!String(config.database).endsWith('_test')) throw new Error('Use a dedicated DB_NAME ending in _test');
      database = mysql.createPool(config); await initializeSchema(database); await migrateAuthSessions(database);
    } catch (error: unknown) { throw error; }
  });
  after(async (): Promise<void> => {
    try { for (const id of users) await database.execute('DELETE FROM users WHERE id = ?', [id]); }
    catch (error: unknown) { throw error; }
    finally { try { await database?.end(); } catch (error: unknown) { throw error; } }
  });
  it('returns UTC timestamps from a non-UTC session', async (): Promise<void> => {
    const pool = mysql.createPool({ ...databaseConfig(), connectionLimit: 1 });
    try {
      await pool.query("SET SESSION time_zone = '+05:00'");
      const accounts = new MysqlAuthRepository(() => pool);
      const user = await accounts.createUser('Timezone tester', randomUUID() + '@example.test', 'unused-test-hash');
      // Clean up this fixture separately from the lifecycle test's user IDs.
      try {
        const notes = new MysqlNotesRepository(() => pool);
        const note = await notes.create(user.id, { title: 'Timezone', content: '' });
        await pool.execute('UPDATE notes SET created_at = ?, updated_at = ? WHERE id = ?',
          ['2026-01-02 08:00:00.123', '2026-01-02 09:00:00.456', note.id]);
        const found = await notes.find(user.id, note.id);
        const [listed] = await notes.list(user.id, 1, 0);
        for (const row of [found, listed]) {
          expect(row?.createdAt.toISOString()).to.equal('2026-01-02T03:00:00.123Z');
          expect(row?.updatedAt.toISOString()).to.equal('2026-01-02T04:00:00.456Z');
        }
      } finally { await pool.execute('DELETE FROM users WHERE id = ?', [user.id]); }
    } finally { await pool.end(); }
  });
  it('persists notes and prevents cross-user reads, updates and deletion', async (): Promise<void> => {
    const authRepo = new MysqlAuthRepository(() => database, () => database, () => database);
    const notesRepo = new MysqlNotesRepository(() => database);
    const app = createApp(pino({ level: 'silent' }), new AuthService(authRepo), { origin: 'http://localhost:5173', secureCookies: false }, new NotesService(notesRepo));
    try {
      const cookies: string[] = [];
      for (let i = 0; i < 2; i++) {
        const user = await authRepo.createUser('Notes tester', randomUUID() + '@example.test', 'unused-test-hash'); users.push(user.id);
        const token = (i ? 'b' : 'a').repeat(43);
        await authRepo.replaceSession(sessionHash(token), user.id, new Date(Date.now() + 60000)); cookies.push('notes_session=' + token);
      }
      const data = { title: "Private 📝 ' OR 1=1 --", content: '<p>Hello دنیا</p>' };
      const created = await request(app).post('/api/notes').set('Cookie', cookies[0]).send(data).expect(201);
      const url = '/api/notes/' + created.body.note.id;
      expect((await notesRepo.find(users[0], created.body.note.id))?.content).to.equal(data.content);
      const otherList = await request(app).get('/api/notes').set('Cookie', cookies[1]).expect(200);
      expect(otherList.body.notes).to.have.length(0);
      await request(app).get(url).set('Cookie', cookies[1]).expect(404);
      await request(app).put(url).set('Cookie', cookies[1]).send({ title: 'Stolen', content: '' }).expect(404);
      await request(app).delete(url).set('Cookie', cookies[1]).expect(404);
      const unchanged = await request(app).get(url).set('Cookie', cookies[0]).expect(200);
      expect(unchanged.body.note.title).to.equal(data.title);
      await request(app).put(url).set('Cookie', cookies[0]).send(data).expect(204);
      await request(app).put(url).set('Cookie', cookies[0]).send({ title: 'Changed', content: '' }).expect(204);
      expect((await notesRepo.find(users[0], created.body.note.id))?.content).to.equal('');
      await request(app).post('/api/notes').set('Cookie', cookies[0]).send({ title: 'Second', content: '' }).expect(201);
      const page1 = await request(app).get('/api/notes?limit=1').set('Cookie', cookies[0]).expect(200);
      const page2 = await request(app).get('/api/notes?limit=1&page=2').set('Cookie', cookies[0]).expect(200);
      expect(page1.body.notes).to.have.length(1); expect(page2.body.notes).to.have.length(1);
      expect(page1.body.notes[0].id).not.to.equal(page2.body.notes[0].id);
      await request(app).delete(url).set('Cookie', cookies[0]).expect(204);
      await request(app).get(url).set('Cookie', cookies[0]).expect(404);
      await database.execute('UPDATE auth_sessions SET expires_at = ? WHERE user_id = ?', [new Date(0), users[0]]);
      await request(app).get('/api/notes').set('Cookie', cookies[0]).expect(401);
      await authRepo.deleteSession(sessionHash('b'.repeat(43)));
      await request(app).get('/api/notes').set('Cookie', cookies[1]).expect(401);
    } catch (error: unknown) { throw new Error('Notes MySQL lifecycle failed', { cause: error }); }
  });
});
