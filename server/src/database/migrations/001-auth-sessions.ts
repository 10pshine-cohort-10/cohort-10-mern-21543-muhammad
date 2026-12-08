import type { Pool } from 'mysql2/promise';

// Additive, rerunnable migration for databases initialized by PR #2.
export async function migrateAuthSessions(database: Pool): Promise<void> {
  try {
    await database.query(`CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      expires_at DATETIME(3) NOT NULL,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX idx_auth_sessions_expiry (expires_at),
      CONSTRAINT fk_auth_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB`);
    await database.query('DELETE FROM auth_sessions WHERE expires_at <= UTC_TIMESTAMP(3)');
  } catch { throw new Error('Authentication migration failed. Check MySQL settings and permissions.'); }
}
