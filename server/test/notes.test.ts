import { expect } from 'chai';
import { describe, it } from 'mocha';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { AuthService } from '../src/auth/service.js';
import type { AuthRepository } from '../src/auth/types.js';
import { NotesService } from '../src/notes/service.js';
import type { NotesRepository, Note, NoteInput } from '../src/notes/types.js';

function fixture(): { app: ReturnType<typeof createApp>; records: Map<number, Note>; cookie: string; logs: string[] } {
  const records = new Map<number, Note>(); let sequence = 0;
  const repository: NotesRepository = {
    list(_owner, limit, offset) { return Promise.resolve([...records.values()].reverse().slice(offset, offset + limit).map(({ content: _content, ...note }) => note)); },
    find(_owner, id) { return Promise.resolve(records.get(id)); },
    create(_owner, input) { const note = { ...input, id: ++sequence, createdAt: new Date(), updatedAt: new Date() }; records.set(note.id, note); return Promise.resolve(note); },
    update(_owner, id, input) { const note = records.get(id); if (note) records.set(id, { ...note, ...input }); return Promise.resolve(!!note); },
    delete(_owner, id) { return Promise.resolve(records.delete(id)); },
  };
  const authRepository: AuthRepository = {
    createUser() { throw new Error('Not used'); }, findUser() { throw new Error('Not used'); }, replaceSession() { throw new Error('Not used'); }, deleteSession() { throw new Error('Not used'); },
    findSession() { return Promise.resolve({ id: 1, name: 'Test', email: 'test@example.test' }); },
  };
  const logs: string[] = [];
  const logger = pino({}, { write(chunk: string): void { logs.push(chunk); } });
  return { app: createApp(logger, new AuthService(authRepository), { origin: 'http://localhost:5173', secureCookies: false }, new NotesService(repository)), records, cookie: 'notes_session=' + 'a'.repeat(43), logs };
}
describe('Notes API', (): void => {
  it('sets no-store on parser errors before the notes router runs', async (): Promise<void> => {
    const { app } = fixture();
    try {
      await request(app).post('/api/notes').type('json').send('{"title":')
        .expect(400).expect('Cache-Control', 'no-store');
      await request(app).put('/api/notes/1').type('json').send('{"content":')
        .expect(400).expect('Cache-Control', 'no-store');
      await request(app).post('/api/notes').send({ title: 'Large', content: 'x'.repeat(110000) })
        .expect(413).expect('Cache-Control', 'no-store');
      await request(app).post('/api/notes').set('Content-Type', 'application/json; charset=iso-8859-1').send('{}')
        .expect(415).expect('Cache-Control', 'no-store');
      await request(app).get('/api/notes').expect(401).expect('Cache-Control', 'no-store');
    } catch (error: unknown) { throw error; }
  });
  it('requires authentication for every operation', async (): Promise<void> => {
    const { app } = fixture();
    try {
      await request(app).get('/api/notes').expect(401);
      await request(app).get('/api/notes/1').expect(401);
      await request(app).post('/api/notes').send({ title: 't', content: '' }).expect(401);
      await request(app).put('/api/notes/1').send({ title: 't', content: '' }).expect(401);
      await request(app).delete('/api/notes/1').expect(401);
    } catch (error: unknown) { throw error; }
  });
  it('creates, lists, reads, replaces and deletes without logging note text', async (): Promise<void> => {
    const { app, cookie, logs } = fixture();
    const data = { title: '  Private title marker  ', content: '<p>Private body marker 📝</p>' };
    try {
      const created = await request(app).post('/api/notes').set('Cookie', cookie).send(data).expect(201);
      expect(created.body.note.title).to.equal(data.title.trim());
      expect(created.headers.location).to.equal('/api/notes/1');
      expect(created.headers['cache-control']).to.equal('no-store');
      const list = await request(app).get('/api/notes').set('Cookie', cookie).expect(200);
      expect(list.body.notes).to.have.length(1); expect(list.body.notes[0]).not.to.have.property('content');
      const read = await request(app).get('/api/notes/1').set('Cookie', cookie).expect(200);
      expect(read.body.note.content).to.equal(data.content);
      await request(app).put('/api/notes/1').set('Cookie', cookie).send({ title: 'Changed', content: '' }).expect(204);
      await request(app).delete('/api/notes/1').set('Cookie', cookie).expect(204);
      await request(app).get('/api/notes/1').set('Cookie', cookie).expect(404);
      await request(app).put('/api/notes/1').set('Cookie', cookie).send(data).expect(404);
      await request(app).delete('/api/notes/1').set('Cookie', cookie).expect(404);
      expect(logs.join('')).not.to.include('Private title marker'); expect(logs.join('')).not.to.include('Private body marker');
    } catch (error: unknown) { throw error; }
  });
  it('rejects invalid fields, ownership injection, IDs, and pagination', async (): Promise<void> => {
    const { app, cookie, records } = fixture();
    try {
      for (const body of [{}, [], { title: ' ', content: '' }, { title: 'x'.repeat(201), content: '' }, { title: 't', content: 1 }, { title: 't', content: '📝'.repeat(12501) }, { title: 't', content: '', user_id: 2 }]) {
        await request(app).post('/api/notes').set('Cookie', cookie).send(body).expect(400);
      }
      for (const id of ['0', '-1', '1abc', '4294967296']) await request(app).get('/api/notes/' + id).set('Cookie', cookie).expect(400);
      for (const query of ['page=0', 'limit=101', 'page=10001', 'limit=1&limit=2']) await request(app).get('/api/notes?' + query).set('Cookie', cookie).expect(400);
      expect(records.size).to.equal(0);
      await request(app).post('/api/notes').set('Cookie', cookie).send({ title: '📝'.repeat(200), content: '' }).expect(201);
      const page = await request(app).get('/api/notes?page=2&limit=1').set('Cookie', cookie).expect(200);
      expect(page.body.notes).to.deep.equal([]);
    } catch (error: unknown) { throw error; }
  });
  it('rejects cross-site mutations and unsupported content types', async (): Promise<void> => {
    const { app, cookie } = fixture();
    try {
      await request(app).post('/api/notes').set('Cookie', cookie).set('Origin', 'https://evil.example').send({}).expect(403);
      await request(app).put('/api/notes/1').set('Cookie', cookie).set('Sec-Fetch-Site', 'cross-site').send({}).expect(403);
      await request(app).delete('/api/notes/1').set('Cookie', cookie).set('Origin', 'https://evil.example').expect(403);
      await request(app).post('/api/notes').set('Cookie', cookie).type('text').send('text').expect(415);
    } catch (error: unknown) { throw error; }
  });
  it('bounds notes traffic separately from authentication requests', async (): Promise<void> => {
    const { app, cookie } = fixture();
    try {
      for (let i = 0; i < 120; i++) await request(app).get('/api/notes').set('Cookie', cookie).expect(200);
      await request(app).get('/api/notes').set('Cookie', cookie).expect(429);
      await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);
    } catch (error: unknown) { throw error; }
  });
});
