import mysql, { type Pool } from 'mysql2/promise';
import { databaseConfig } from './config.js';

let pool: Pool | undefined;
export function getDatabase(): Pool {
  pool ??= mysql.createPool(databaseConfig());
  return pool;
}
export async function checkDatabase(): Promise<void> {
  try { await getDatabase().query('SELECT 1'); }
  catch { throw new Error('Database connection failed. Check MySQL and DB settings.'); }
}
export async function closeDatabase(): Promise<void> {
  const current = pool;
  pool = undefined;
  try { await current?.end(); }
  catch { throw new Error('Unable to close database connections'); }
}
