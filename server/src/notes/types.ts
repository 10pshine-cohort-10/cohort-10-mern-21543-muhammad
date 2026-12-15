export interface NoteInput { title: string; content: string }
export interface Note extends NoteInput { id: number; createdAt: Date; updatedAt: Date }
export type NoteSummary = Omit<Note, 'content'>;
export interface NotesRepository {
  list(userId: number, limit: number, offset: number): Promise<NoteSummary[]>;
  find(userId: number, id: number): Promise<Note | undefined>;
  create(userId: number, input: NoteInput): Promise<Note>;
  update(userId: number, id: number, input: NoteInput): Promise<boolean>;
  delete(userId: number, id: number): Promise<boolean>;
}
export class NotesError extends Error {
  constructor(public readonly status: number, message: string) { super(message); this.name = 'NotesError'; }
}
