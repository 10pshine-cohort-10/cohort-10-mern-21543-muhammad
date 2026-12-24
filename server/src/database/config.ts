import { readFileSync } from 'node:fs';
import type { PoolOptions } from 'mysql2/promise';

export function databaseConfig(env: NodeJS.ProcessEnv = process.env): PoolOptions {
  const required = (name: string): string => {
    const value = env[name];
    if (!value?.trim()) throw new Error(name + ' is required');
    return value;
  };
  const port = Number(env.DB_PORT ?? '3306');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DB_PORT must be an integer from 1 to 65535');
  }
  return {
    host: required('DB_HOST'), port,
    user: required('DB_USER'), password: required('DB_PASSWORD'),
    database: required('DB_NAME'),
    ...(env.DB_SERVER_PUBLIC_KEY_PATH ? { serverPublicKey: readFileSync(env.DB_SERVER_PUBLIC_KEY_PATH, 'utf8') } : {}),
    waitForConnections: true, connectionLimit: 5, queueLimit: 20,
    connectTimeout: 10000, charset: 'utf8mb4', timezone: 'Z',
    multipleStatements: false,
  };
}
