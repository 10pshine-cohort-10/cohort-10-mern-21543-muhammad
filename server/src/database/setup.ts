import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import pino from 'pino';
import { getDatabase, closeDatabase, checkDatabase } from './pool.js';
import { initializeSchema } from './schema.js';
import { migrateAuthSessions } from './migrations/001-auth-sessions.js';

dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });
const logger = pino();
try {
  await checkDatabase();
  await initializeSchema(getDatabase());
  await migrateAuthSessions(getDatabase());
  logger.info('Database schema is ready');
} catch (error: unknown) {
  logger.error({ message: error instanceof Error ? error.message : 'Database setup failed' }, 'Database setup failed');
  process.exitCode = 1;
} finally {
  try { await closeDatabase(); }
  catch { logger.error('Database cleanup failed'); process.exitCode = 1; }
}
