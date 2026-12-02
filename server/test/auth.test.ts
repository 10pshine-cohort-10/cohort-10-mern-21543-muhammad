import { expect } from 'chai';
import { describe, it } from 'mocha';
import request from 'supertest';
import pino from 'pino';
import { Writable } from 'node:stream';
import { createApp } from '../src/app.js';
import { AuthService, sessionHash } from '../src/auth/service.js';
import { AuthError, type AuthRepository, type PublicUser, type StoredUser } from '../src/auth/types.js';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { authOptions } from '../src/auth/router.js';

class MemoryAuthRepository implements AuthRepository {
  users: StoredUser[] = [];
  sessions = new Map<string, { userId: number; expiresAt: Date }>();
  createUser(name: string, email: string, passwordHash: string): Promise<PublicUser> {
    if (this.users.some(user => user.email === email)) return Promise.reject(new AuthError(409, 'An account with this email already exists'));
    const user = { id: this.users.length + 1, name, email, passwordHash };
    this.users.push(user);
    return Promise.resolve({ id: user.id, name, email });
  }
  findUser(email: string): Promise<StoredUser | undefined> { return Promise.resolve(this.users.find(user => user.email === email)); }
  replaceSession(tokenHash: string, userId: number, expiresAt: Date, oldTokenHash?: string): Promise<void> {
    if (oldTokenHash) this.sessions.delete(oldTokenHash);
    this.sessions.set(tokenHash, { userId, expiresAt }); return Promise.resolve();
  }
  findSession(tokenHash: string): Promise<PublicUser | undefined> {
    const session = this.sessions.get(tokenHash);
    const user = session && session.expiresAt > new Date() ? this.users.find(user => user.id === session.userId) : undefined;
    return Promise.resolve(user ? { id: user.id, name: user.name, email: user.email } : undefined);
  }
  deleteSession(tokenHash: string): Promise<void> { this.sessions.delete(tokenHash); return Promise.resolve(); }
}
const account = { name: '  Test user  ', email: 'Person@Example.test', password: 'A long test password 123!' };
function fixture(secureCookies = false): { repo: MemoryAuthRepository; service: AuthService; app: ReturnType<typeof createApp> } {
  const repo = new MemoryAuthRepository();
  const service = new AuthService(repo);
  return { repo, service, app: createApp(pino({ level: 'silent' }), service, { origin: 'http://localhost:5173', secureCookies }) };
}
function scenario(name: string, test: () => Promise<void>): void {
  it(name, async (): Promise<void> => {
    try { await test(); } catch (error: unknown) { throw new Error(name, { cause: error }); }
  });
}
describe('Authentication', function (): void {
  this.timeout(15000);
  scenario('salts password hashes and verifies only the correct password', async (): Promise<void> => {
    try {
      const first = await hashPassword(account.password);
      const second = await hashPassword(account.password);
      expect(first).not.to.equal(second);
      expect(first).not.to.include(account.password);
      expect(await verifyPassword(account.password, first)).to.equal(true);
      expect(await verifyPassword('wrong password', first)).to.equal(false);
      expect(await verifyPassword(account.password, 'invalid')).to.equal(false);
    } catch (error: unknown) { throw new Error('Password hashing test failed', { cause: error }); }
  });
  scenario('registers, normalizes email, logs in, authenticates and revokes logout', async (): Promise<void> => {
    const { app, repo } = fixture();
    const agent = request.agent(app);
    try {
      const registered = await agent.post('/api/auth/register').send(account).expect(201);
      expect(registered.body.user).to.deep.equal({ id: 1, name: 'Test user', email: 'person@example.test' });
      expect(repo.users[0].passwordHash).not.to.equal(account.password);
      await agent.post('/api/auth/register').send(account).expect(409);
      const login = await agent.post('/api/auth/login').send(account).expect(200);
      const cookie = String(login.headers['set-cookie'][0]);
      expect(cookie).to.include('HttpOnly'); expect(cookie).to.include('SameSite=Strict'); expect(cookie).to.include('Path=/api');
      expect(login.headers['cache-control']).to.equal('no-store');
      expect(login.body.user).not.to.have.property('passwordHash');
      expect(login.body).not.to.have.property('token');
      const token = cookie.split(';')[0].split('=')[1];
      expect(repo.sessions.has(token)).to.equal(false);
      expect(repo.sessions.has(sessionHash(token))).to.equal(true);
      await agent.get('/api/auth/me').expect(200);
      const logout = await agent.post('/api/auth/logout').send({}).expect(204);
      expect(String(logout.headers['set-cookie'][0])).to.include('Expires=Thu, 01 Jan 1970');
      await request(app).get('/api/auth/me').set('Cookie', cookie.split(';')[0]).expect(401);
      await agent.post('/api/auth/logout').send({}).expect(204);
    } catch (error: unknown) { throw new Error('Authentication lifecycle failed', { cause: error }); }
  });
  scenario('rejects wrong passwords, unknown users, malformed and expired sessions', async (): Promise<void> => {
    const { app, repo, service } = fixture();
    try {
      await service.register(account);
      const wrong = await request(app).post('/api/auth/login').send({ ...account, password: 'Wrong password 123!' }).expect(401);
      const unknown = await request(app).post('/api/auth/login').send({ ...account, email: 'missing@example.test' }).expect(401);
      expect(wrong.body).to.deep.equal(unknown.body);
      await request(app).get('/api/auth/me').expect(401);
      await request(app).get('/api/auth/me').set('Cookie', 'notes_session=invalid').expect(401);
      const session = await service.login(account);
      repo.sessions.get(sessionHash(session.token))!.expiresAt = new Date(0);
      await request(app).get('/api/auth/me').set('Cookie', 'notes_session=' + session.token).expect(401);
    } catch (error: unknown) { throw new Error('Invalid authentication test failed', { cause: error }); }
  });
  scenario('rotates the browser session on login and sets Secure cookies when configured', async (): Promise<void> => {
    const { app, service, repo } = fixture(true);
    try {
      await service.register(account);
      const first = await service.login(account);
      const second = await request(app).post('/api/auth/login').set('Cookie', 'notes_session=' + first.token).send(account).expect(200);
      expect(String(second.headers['set-cookie'][0])).to.include('Secure');
      expect(repo.sessions.has(sessionHash(first.token))).to.equal(false);
    } catch (error: unknown) { throw new Error('Session rotation failed', { cause: error }); }
  });
  scenario('validates input and rejects untrusted browser mutations', async (): Promise<void> => {
    const { app, repo } = fixture();
    try {
      for (const body of [{}, { ...account, email: 'bad' }, { ...account, password: 'short' }, { ...account, name: ' ' }, { ...account, password: 'x'.repeat(129) }]) {
        await request(app).post('/api/auth/register').send(body).expect(400);
      }
      await request(app).post('/api/auth/login').type('form').send('email=test').expect(415);
      await request(app).post('/api/auth/register').set('Origin', 'https://evil.example').send(account).expect(403);
      await request(app).post('/api/auth/logout').set('Sec-Fetch-Site', 'cross-site').send({}).expect(403);
      expect(repo.users).to.have.length(0);
    } catch (error: unknown) { throw new Error('Input protection test failed', { cause: error }); }
  });
  scenario('limits repeated login and registration attempts', async (): Promise<void> => {
    const { app } = fixture();
    try {
      for (let index = 0; index < 20; index++) await request(app).post('/api/auth/login').send({}).expect(400);
      await request(app).post('/api/auth/register').send(account).expect(429);
    } catch (error: unknown) { throw new Error('Rate limit test failed', { cause: error }); }
  });
  scenario('isolates profile, credential and logout request budgets', async (): Promise<void> => {
    const { app, repo } = fixture();
    let reads = 0; let revocations = 0;
    repo.findSession = (): Promise<PublicUser | undefined> => { reads++; return Promise.resolve(undefined); };
    repo.deleteSession = (): Promise<void> => { revocations++; return Promise.resolve(); };
    const cookie = 'notes_session=' + 'a'.repeat(43);
    try {
      for (let index = 0; index < 70; index++) {
        await request(app).get('/api/auth/me').set('Cookie', 'notes_session=bad').expect(401);
        await request(app).post('/api/auth/logout').send({}).expect(204);
      }
      expect(reads).to.equal(0); expect(revocations).to.equal(0);
      for (let index = 0; index < 60; index++) await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401);
      await request(app).get('/api/auth/me').set('Cookie', cookie).expect(429);
      expect(reads).to.equal(60);
      await request(app).post('/api/auth/register').send(account).expect(201);
      await request(app).post('/api/auth/login').send(account).expect(200);
      for (let index = 0; index < 30; index++) await request(app).post('/api/auth/logout').set('Cookie', cookie).send({}).expect(204);
      await request(app).post('/api/auth/logout').set('Cookie', cookie).send({}).expect(429);
      expect(revocations).to.equal(30);
      await request(app).post('/api/auth/login').send(account).expect(200);
    } catch (error: unknown) { throw new Error('Independent auth rate limits failed', { cause: error }); }
  });
  scenario('does not log passwords or session tokens', async (): Promise<void> => {
    const logs: string[] = [];
    const stream = new Writable({ write(chunk, _encoding, done): void { logs.push(String(chunk)); done(); } });
    const repo = new MemoryAuthRepository();
    const app = createApp(pino({ redact: ['req.headers.cookie', 'res.headers["set-cookie"]'] }, stream), new AuthService(repo));
    try {
      await request(app).post('/api/auth/register').send(account).expect(201);
      const login = await request(app).post('/api/auth/login').send(account).expect(200);
      const cookie = String(login.headers['set-cookie'][0]).split(';')[0];
      await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);
      expect(logs.join('')).not.to.include(account.password);
      expect(logs.join('')).not.to.include(cookie.split('=')[1]);
    } catch (error: unknown) { throw new Error('Log privacy test failed', { cause: error }); }
  });
  scenario('does not report successful logout when revocation fails', async (): Promise<void> => {
    const { app, repo, service } = fixture();
    try {
      await service.register(account);
      const session = await service.login(account);
      repo.deleteSession = (): Promise<void> => Promise.reject(new Error('Database unavailable'));
      const cookie = 'notes_session=' + session.token;
      const response = await request(app).post('/api/auth/logout').set('Cookie', cookie).send({}).expect(500);
      expect(response.headers['set-cookie']).to.equal(undefined);
      expect(response.body.error).to.equal('Something went wrong. Please try again.');
      await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);
    } catch (error: unknown) { throw new Error('Failed revocation behavior test failed', { cause: error }); }
  });
  scenario('returns a generic response for repository failures', () => {
    const { repo } = fixture();
    repo.findUser = (): Promise<StoredUser | undefined> => Promise.reject(new Error('private database details'));
    const app = createApp(pino({ level: 'silent' }), new AuthService(repo));
    return request(app).post('/api/auth/login').send(account).expect(500)
      .expect({ error: 'Something went wrong. Please try again.' }).then(() => {});
  });
  it('requires HTTPS origins for production', (): void => {
    const previous = { node: process.env.NODE_ENV, origin: process.env.APP_ORIGIN };
    try {
      process.env.NODE_ENV = 'production'; process.env.APP_ORIGIN = 'http://localhost:5173';
      expect(() => authOptions()).to.throw('HTTPS');
      process.env.APP_ORIGIN = 'https://notes.example';
      expect(authOptions().secureCookies).to.equal(true);
    } finally {
      if (previous.node === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous.node;
      if (previous.origin === undefined) delete process.env.APP_ORIGIN; else process.env.APP_ORIGIN = previous.origin;
    }
  });
});
