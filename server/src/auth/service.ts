import { createHash, randomBytes } from 'node:crypto';
import { dummyHash, hashPassword, verifyPassword } from './password.js';
import { AuthError, type AuthRepository, type PublicUser } from './types.js';

export const sessionLifetimeMs = 7 * 24 * 60 * 60 * 1000;
export function sessionHash(token: string): string { return createHash('sha256').update(token).digest('hex'); }
export function validToken(token: string | undefined): token is string { return !!token && /^[A-Za-z0-9_-]{43}$/.test(token); }
function credentials(input: unknown): { email: string; password: string; name?: unknown } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AuthError(400, 'A JSON object is required');
  const data = input as Record<string, unknown>;
  if (typeof data.email !== 'string' || typeof data.password !== 'string') throw new AuthError(400, 'Email and password are required');
  const email = data.email.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AuthError(400, 'Enter a valid email address');
  if (data.password.length < 12 || data.password.length > 128) throw new AuthError(400, 'Password must contain 12 to 128 characters');
  return { email, password: data.password, name: data.name };
}
export class AuthService {
  constructor(private readonly repository: AuthRepository) {}
  async register(input: unknown): Promise<PublicUser> {
    const data = credentials(input);
    if (typeof data.name !== 'string' || !data.name.trim() || data.name.trim().length > 100) {
      throw new AuthError(400, 'Name must contain 1 to 100 characters');
    }
    try { return await this.repository.createUser(data.name.trim(), data.email, await hashPassword(data.password)); }
    catch (error: unknown) { throw error; }
  }
  async login(input: unknown, oldToken?: string): Promise<{ user: PublicUser; token: string }> {
    const data = credentials(input);
    try {
      const stored = await this.repository.findUser(data.email);
      const verified = await verifyPassword(data.password, stored?.passwordHash ?? dummyHash);
      if (!stored || !verified) throw new AuthError(401, 'Invalid email or password');
      const token = randomBytes(32).toString('base64url');
      // Commit revocation and replacement together so a failed insert keeps the old session.
      await this.repository.replaceSession(
        sessionHash(token), stored.id, new Date(Date.now() + sessionLifetimeMs),
        validToken(oldToken) ? sessionHash(oldToken) : undefined,
      );
      return { user: { id: stored.id, name: stored.name, email: stored.email }, token };
    } catch (error: unknown) { throw error; }
  }
  async currentUser(token?: string): Promise<PublicUser> {
    if (!validToken(token)) throw new AuthError(401, 'Please log in');
    try {
      const user = await this.repository.findSession(sessionHash(token));
      if (!user) throw new AuthError(401, 'Please log in');
      return user;
    } catch (error: unknown) { throw error; }
  }
  async logout(token?: string): Promise<void> {
    try { if (validToken(token)) await this.repository.deleteSession(sessionHash(token)); }
    catch (error: unknown) { throw error; }
  }
}
