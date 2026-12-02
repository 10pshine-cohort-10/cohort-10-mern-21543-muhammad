import mysql, { type Pool } from 'mysql2/promise';
import { databaseConfig } from './config.js';

let pool: Pool | undefined;
let sessionReadPool: Pool | undefined;
let revocationPool: Pool | undefined;
export function getSessionReadDatabase(): Pool {
  sessionReadPool ??= mysql.createPool({ ...databaseConfig(), connectionLimit: 2, queueLimit: 5 });
  return sessionReadPool;
}
export function getRevocationDatabase(): Pool {
  revocationPool ??= mysql.createPool({ ...databaseConfig(), connectionLimit: 1, queueLimit: 5 });
  return revocationPool;
}
export function getDatabase(): Pool {
  pool ??= mysql.createPool(databaseConfig());
  return pool;
}
export async function checkDatabase(): Promise<void> {
  try { await getDatabase().query('SELECT 1'); }
  catch { throw new Error('Database connection failed. Check MySQL and DB settings.'); }
}
export async function closeDatabase(): Promise<void> {
  const current = [pool, sessionReadPool, revocationPool];
  pool = undefined; sessionReadPool = undefined; revocationPool = undefined;
  try {
    const results = await Promise.allSettled(current.map(connection => connection?.end()));
    if (results.some(result => result.status === 'rejected')) throw new Error('Database cleanup failed');
  } catch { throw new Error('Unable to close database connections'); }
}
