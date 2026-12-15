import { NotesError, type NoteInput, type Note, type NoteSummary, type NotesRepository } from './types.js';

function integer(value: unknown, fallback?: number): number {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value)) throw new NotesError(400, 'Invalid numeric parameter');
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result > 4294967295) throw new NotesError(400, 'Numeric parameter is too large');
  return result;
}
function input(value: unknown): NoteInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new NotesError(400, 'A JSON object is required');
  const data = value as Record<string, unknown>;
  if (Object.keys(data).some(key => !['title', 'content'].includes(key))) throw new NotesError(400, 'Only title and content are allowed');
  if (typeof data.title !== 'string' || !data.title.trim() || Array.from(data.title.trim()).length > 200) throw new NotesError(400, 'Title must contain 1 to 200 characters');
  if (typeof data.content !== 'string' || Buffer.byteLength(data.content, 'utf8') > 50000) throw new NotesError(400, 'Content must be text of at most 50000 UTF-8 bytes');
  return { title: data.title.trim(), content: data.content };
}
export class NotesService {
  constructor(private readonly repository: NotesRepository) {}
  async list(userId: number, query: Record<string, unknown>): Promise<{ notes: NoteSummary[]; page: number; limit: number }> {
    const page = integer(query.page, 1);
    const limit = integer(query.limit, 20);
    if (limit > 100 || page > 10000) throw new NotesError(400, 'Limit must be at most 100 and page at most 10000');
    try { return { notes: await this.repository.list(userId, limit, (page - 1) * limit), page, limit }; }
    catch (error: unknown) { throw error; }
  }
  async find(userId: number, rawId: unknown): Promise<Note> {
    const id = integer(rawId);
    try {
      const note = await this.repository.find(userId, id);
      if (!note) throw new NotesError(404, 'Note not found');
      return note;
    } catch (error: unknown) { throw error; }
  }
  async create(userId: number, value: unknown): Promise<Note> {
    const data = input(value);
    try { return await this.repository.create(userId, data); }
    catch (error: unknown) { throw error; }
  }
  async update(userId: number, rawId: unknown, value: unknown): Promise<void> {
    const id = integer(rawId); const data = input(value);
    try { if (!await this.repository.update(userId, id, data)) throw new NotesError(404, 'Note not found'); }
    catch (error: unknown) { throw error; }
  }
  async delete(userId: number, rawId: unknown): Promise<void> {
    const id = integer(rawId);
    try { if (!await this.repository.delete(userId, id)) throw new NotesError(404, 'Note not found'); }
    catch (error: unknown) { throw error; }
  }
}
