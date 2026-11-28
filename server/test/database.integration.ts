import { expect } from 'chai';
import { describe, it, before, after } from 'mocha';
import mysql, { type Pool, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { databaseConfig } from '../src/database/config.js';
import { initializeSchema } from '../src/database/schema.js';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });
describe('MySQL schema integration', function (): void {
  this.timeout(20000);
  let database: Pool;
  before(async (): Promise<void> => {
    try {
      const config = databaseConfig();
      if (!String(config.database).endsWith('_test')) throw new Error('Use a dedicated DB_NAME ending in _test');
      database = mysql.createPool(config);
      await initializeSchema(database);
      await initializeSchema(database);
    } catch (error: unknown) { throw new Error('Test database setup failed', { cause: error }); }
  });
  after(async (): Promise<void> => {
    try { await database?.end(); }
    catch (error: unknown) { throw new Error('Test database cleanup failed', { cause: error }); }
  });
  it('enforces unique emails, ownership, Unicode storage and cascading deletion', async (): Promise<void> => {
    const email = randomUUID() + '@example.test';
    let userId: number | undefined;
    try {
      const [user] = await database.execute<ResultSetHeader>(
        'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', ['Test user', email, 'test-hash']);
      userId = user.insertId;
      let duplicateRejected = false;
      try { await database.execute('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', ['Duplicate', email, 'test-hash']); }
      catch (error: unknown) { duplicateRejected = error instanceof Error && 'code' in error && error.code === 'ER_DUP_ENTRY'; }
      expect(duplicateRejected).to.equal(true);
      const content = '<p>Hello 🌍 — نوٹ</p>';
      const [note] = await database.execute<ResultSetHeader>('INSERT INTO notes (user_id, title, content) VALUES (?, ?, ?)', [userId, 'Test note', content]);
      const [rows] = await database.execute<RowDataPacket[]>('SELECT content FROM notes WHERE id = ? AND user_id = ?', [note.insertId, userId]);
      expect(rows[0].content).to.equal(content);
      await database.execute('DELETE FROM users WHERE id = ?', [userId]);
      const [remaining] = await database.execute<RowDataPacket[]>('SELECT id FROM notes WHERE id = ?', [note.insertId]);
      expect(remaining).to.have.length(0);
      let orphanRejected = false;
      try { await database.execute('INSERT INTO notes (user_id, title, content) VALUES (?, ?, ?)', [userId, 'Orphan', '']); }
      catch (error: unknown) { orphanRejected = error instanceof Error && 'code' in error && error.code === 'ER_NO_REFERENCED_ROW_2'; }
      expect(orphanRejected).to.equal(true);
    } catch (error: unknown) { throw new Error('Schema constraints test failed', { cause: error }); }
    finally {
      if (userId !== undefined) {
        try { await database.execute('DELETE FROM users WHERE id = ?', [userId]); }
        catch (error: unknown) { throw new Error('Test user cleanup failed', { cause: error }); }
      }
    }
  });
});
