import { getDatabase } from './pool.js';

export interface SchemaReader { query(sql: string): Promise<unknown> }
export async function assertAuthSchema(database: SchemaReader = getDatabase()): Promise<void> {
  try {
    await database.query('SELECT id, name, email, password_hash FROM users LIMIT 0');
    await database.query('SELECT token_hash, user_id, expires_at FROM auth_sessions LIMIT 0');
    await database.query('SELECT id, user_id, title, content, created_at, updated_at FROM notes LIMIT 0');
  } catch {
    throw new Error('Application database is not ready. Check MySQL and run npm run db:setup -w server.');
  }
}
