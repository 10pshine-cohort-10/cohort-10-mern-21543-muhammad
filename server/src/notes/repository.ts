import type { Pool, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { getDatabase } from '../database/pool.js';
import type { Note, NoteInput, NoteSummary, NotesRepository } from './types.js';
interface SummaryRow extends RowDataPacket {
  id: number;
  title: string;
  createdMs: string | number;
  updatedMs: string | number;
}
interface NoteRow extends SummaryRow { content: string }
function toSummary(row: SummaryRow): NoteSummary {
  return { id: row.id, title: row.title, createdAt: new Date(Number(row.createdMs)), updatedAt: new Date(Number(row.updatedMs)) };
}
const summary = `id, title,
  UNIX_TIMESTAMP(created_at) * 1000 AS createdMs,
  UNIX_TIMESTAMP(updated_at) * 1000 AS updatedMs`;
export class MysqlNotesRepository implements NotesRepository {
  constructor(private readonly database: () => Pool = getDatabase) {}
  async list(userId: number, limit: number, offset: number): Promise<NoteSummary[]> {
    try {
      const [rows] = await this.database().execute<SummaryRow[]>('SELECT ' + summary + ' FROM notes WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?', [userId, String(limit), String(offset)]);
      return rows.map(toSummary);
    } catch { throw new Error('Unable to list notes'); }
  }
  async find(userId: number, id: number): Promise<Note | undefined> {
    try {
      const [rows] = await this.database().execute<NoteRow[]>('SELECT ' + summary + ', content FROM notes WHERE user_id = ? AND id = ?', [userId, id]);
      const row = rows[0];
      return row ? { ...toSummary(row), content: row.content } : undefined;
    } catch { throw new Error('Unable to read note'); }
  }
  async create(userId: number, input: NoteInput): Promise<Note> {
    try {
      const [result] = await this.database().execute<ResultSetHeader>('INSERT INTO notes (user_id, title, content) VALUES (?, ?, ?)', [userId, input.title, input.content]);
      const note = await this.find(userId, result.insertId);
      if (!note) throw new Error('Created note unavailable');
      return note;
    } catch { throw new Error('Unable to create note'); }
  }
  async update(userId: number, id: number, input: NoteInput): Promise<boolean> {
    try {
      const [result] = await this.database().execute<ResultSetHeader>('UPDATE notes SET title = ?, content = ? WHERE user_id = ? AND id = ?', [input.title, input.content, userId, id]);
      // FOUND_ROWS is enabled by mysql2: an unchanged owned note still matches.
      return result.affectedRows > 0;
    } catch { throw new Error('Unable to update note'); }
  }
  async delete(userId: number, id: number): Promise<boolean> {
    try {
      const [result] = await this.database().execute<ResultSetHeader>('DELETE FROM notes WHERE user_id = ? AND id = ?', [userId, id]);
      return result.affectedRows > 0;
    } catch { throw new Error('Unable to delete note'); }
  }
}
