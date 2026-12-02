import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject): void => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key): void => {
      if (error) reject(error); else resolve(key);
    });
  });
}
export async function hashPassword(password: string): Promise<string> {
  try {
    const salt = randomBytes(16).toString('hex');
    const key = await derive(password, salt);
    return 'scrypt-v1:' + salt + ':' + key.toString('hex');
  } catch { throw new Error('Unable to hash password'); }
}
// A valid-format dummy hash keeps unknown-email login attempts on the same KDF path.
export const dummyHash = 'scrypt-v1:' + '0'.repeat(32) + ':' + '0'.repeat(128);
export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  if (!/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{128}$/.test(encoded)) return false;
  const [, salt, hash] = encoded.split(':');
  try { return timingSafeEqual(await derive(password, salt), Buffer.from(hash, 'hex')); }
  catch { throw new Error('Unable to verify password'); }
}
