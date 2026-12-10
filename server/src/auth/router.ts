import { Router, type CookieOptions, type Request, type RequestHandler } from 'express';
import { parse } from 'cookie';
import { rateLimit } from 'express-rate-limit';
import { AuthService, sessionLifetimeMs, validToken } from './service.js';
import { AuthError } from './types.js';

export const cookieName = 'notes_session';
export function tokenFrom(req: Request): string | undefined { return parse(req.headers.cookie ?? '')[cookieName]; }
export interface AuthOptions { origin: string; secureCookies: boolean }
export function authOptions(): AuthOptions {
  const origin = process.env.APP_ORIGIN ?? 'http://localhost:5173';
  const url = new URL(origin);
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) throw new Error('APP_ORIGIN must be an exact HTTP origin');
  const secureCookies = process.env.NODE_ENV === 'production';
  if (secureCookies && url.protocol !== 'https:') throw new Error('Production APP_ORIGIN must use HTTPS');
  return { origin, secureCookies };
}
export function createAuthRouter(service: AuthService, options: AuthOptions): Router {
  const router = Router();
  const cookies: CookieOptions = { httpOnly: true, secure: options.secureCookies, sameSite: 'strict', path: '/api' };
  router.use((_req, res, next): void => { res.setHeader('Cache-Control', 'no-store'); next(); });
  // Independent budgets prevent profile requests from consuming login/logout allowance.
  const sessionReads = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
    skip: (req): boolean => !validToken(tokenFrom(req)),
    message: { error: 'Too many profile requests. Please try again later.' } });
  const revocations = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
    skip: (req): boolean => !validToken(tokenFrom(req)),
    message: { error: 'Too many logout requests. Please try again later.' } });
  const protectMutation: RequestHandler = (req, _res, next): void => {
    const origin = req.get('Origin');
    if (req.get('Sec-Fetch-Site') === 'cross-site' || (origin && origin !== options.origin)) {
      next(new AuthError(403, 'Request origin is not allowed')); return;
    }
    if (!req.is('application/json')) { next(new AuthError(415, 'Use application/json')); return; }
    next();
  };
  const attempts = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many attempts. Please try again later.' } });
  router.post('/register', protectMutation, attempts, async (req, res, next): Promise<void> => {
    try {
      const user = await service.register(req.body as unknown);
      req.log.info({ userId: user.id }, 'User registered');
      res.status(201).json({ user });
    } catch (error: unknown) { next(error); }
  });
  router.post('/login', protectMutation, attempts, async (req, res, next): Promise<void> => {
    try {
      const result = await service.login(req.body as unknown, tokenFrom(req));
      res.cookie(cookieName, result.token, { ...cookies, maxAge: sessionLifetimeMs });
      req.log.info({ userId: result.user.id }, 'User logged in');
      res.json({ user: result.user });
    } catch (error: unknown) { next(error); }
  });
  router.get('/me', sessionReads, async (req, res, next): Promise<void> => {
    try { res.json({ user: await service.currentUser(tokenFrom(req)) }); }
    catch (error: unknown) { next(error); }
  });
  router.post('/logout', protectMutation, revocations, async (req, res, next): Promise<void> => {
    try {
      await service.logout(tokenFrom(req));
      res.clearCookie(cookieName, cookies);
      req.log.info('User logged out');
      res.status(204).end();
    } catch (error: unknown) { next(error); }
  });
  return router;
}
