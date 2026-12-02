import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { getDatabase, getSessionReadDatabase, getRevocationDatabase } from '../database/pool.js';
import { AuthError, type AuthRepository, type PublicUser, type StoredUser } from './types.js';

interface UserRow extends RowDataPacket { id: number; name: string; email: string; password_hash: string }
interface SessionRow extends RowDataPacket { id: number; name: string; email: string }
export class MysqlAuthRepository implements AuthRepository {
  constructor(
    private readonly database: () => Pool = getDatabase,
    private readonly sessionDatabase: () => Pool = getSessionReadDatabase,
    private readonly revocationDatabase: () => Pool = getRevocationDatabase,
  ) {}
  async createUser(name: string, email: string, passwordHash: string): Promise<PublicUser> {
    try {
      const [result] = await this.database().execute<ResultSetHeader>(
        'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', [name, email, passwordHash]);
      return { id: result.insertId, name, email };
    } catch (error: unknown) {
      if (error instanceof Error && 'code' in error && error.code === 'ER_DUP_ENTRY') {
        throw new AuthError(409, 'An account with this email already exists');
      }
      throw new Error('Unable to create account');
    }
  }
  async findUser(email: string): Promise<StoredUser | undefined> {
    try {
      const [rows] = await this.database().execute<UserRow[]>('SELECT id, name, email, password_hash FROM users WHERE email = ? LIMIT 1', [email]);
      const row = rows[0];
      return row ? { id: row.id, name: row.name, email: row.email, passwordHash: row.password_hash } : undefined;
    } catch { throw new Error('Unable to look up account'); }
  }
  async replaceSession(tokenHash: string, userId: number, expiresAt: Date, oldTokenHash?: string): Promise<void> {
    let connection: PoolConnection | undefined;
    let reusable = true;
    try {
      connection = await this.database().getConnection();
      await connection.beginTransaction();
      if (oldTokenHash) await connection.execute('DELETE FROM auth_sessions WHERE token_hash = ?', [oldTokenHash]);
      await connection.execute('INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [tokenHash, userId, expiresAt]);
      await connection.commit();
    } catch {
      if (connection) {
        try { await connection.rollback(); }
        catch { reusable = false; connection.destroy(); }
      }
      throw new Error('Unable to create session');
    } finally {
      if (reusable) connection?.release();
    }
  }
  async findSession(tokenHash: string): Promise<PublicUser | undefined> {
    try {
      const [rows] = await this.sessionDatabase().execute<SessionRow[]>(
        'SELECT u.id, u.name, u.email FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(3) LIMIT 1', [tokenHash]);
      const row = rows[0];
      return row ? { id: row.id, name: row.name, email: row.email } : undefined;
    } catch { throw new Error('Unable to look up session'); }
  }
  async deleteSession(tokenHash: string): Promise<void> {
    try { await this.revocationDatabase().execute('DELETE FROM auth_sessions WHERE token_hash = ?', [tokenHash]); }
    catch { throw new Error('Unable to revoke session'); }
  }
}
