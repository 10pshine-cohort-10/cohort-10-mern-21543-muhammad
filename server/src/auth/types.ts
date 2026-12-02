export interface PublicUser { id: number; name: string; email: string }
export interface StoredUser extends PublicUser { passwordHash: string }
export interface AuthRepository {
  createUser(name: string, email: string, passwordHash: string): Promise<PublicUser>;
  findUser(email: string): Promise<StoredUser | undefined>;
  createSession(tokenHash: string, userId: number, expiresAt: Date): Promise<void>;
  findSession(tokenHash: string): Promise<PublicUser | undefined>;
  deleteSession(tokenHash: string): Promise<void>;
}
export class AuthError extends Error {
  constructor(public readonly status: number, message: string) { super(message); this.name = 'AuthError'; }
}
