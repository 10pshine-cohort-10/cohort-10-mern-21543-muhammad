import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AuthService } from '../auth/service.js';
import { tokenFrom, type AuthOptions } from '../auth/router.js';
import type { PublicUser } from '../auth/types.js';
import { NotesError } from './types.js';
import type { NotesService } from './service.js';

export function createNotesRouter(service: NotesService, auth: AuthService, options: AuthOptions): Router {
  const router = Router();
  router.use((_req, res, next): void => { res.setHeader('Cache-Control', 'no-store'); next(); });
  router.use((req, _res, next): void => {
    if (['POST', 'PUT', 'DELETE'].includes(req.method)) {
      const origin = req.get('Origin');
      if (req.get('Sec-Fetch-Site') === 'cross-site' || (origin && origin !== options.origin)) { next(new NotesError(403, 'Request origin is not allowed')); return; }
      if (req.method !== 'DELETE' && !req.is('application/json')) { next(new NotesError(415, 'Use application/json')); return; }
    }
    next();
  });
  router.use(rateLimit({ windowMs: 60000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many notes requests. Please try again later.' } }));
  router.use(async (req, res, next): Promise<void> => {
    try { res.locals.user = await auth.currentUser(tokenFrom(req)); next(); }
    catch (error: unknown) { next(error); }
  });
  router.get('/', async (req, res, next): Promise<void> => {
    try { res.json(await service.list((res.locals.user as PublicUser).id, req.query)); }
    catch (error: unknown) { next(error); }
  });
  router.get('/:id', async (req, res, next): Promise<void> => {
    try { res.json({ note: await service.find((res.locals.user as PublicUser).id, req.params.id) }); }
    catch (error: unknown) { next(error); }
  });
  router.post('/', async (req, res, next): Promise<void> => {
    try {
      const userId = (res.locals.user as PublicUser).id;
      const note = await service.create(userId, req.body as unknown);
      req.log.info({ userId, noteId: note.id }, 'Note created');
      res.location('/api/notes/' + note.id).status(201).json({ note });
    } catch (error: unknown) { next(error); }
  });
  router.put('/:id', async (req, res, next): Promise<void> => {
    try {
      const userId = (res.locals.user as PublicUser).id;
      await service.update(userId, req.params.id, req.body as unknown);
      req.log.info({ userId, noteId: req.params.id }, 'Note updated');
      res.status(204).end();
    } catch (error: unknown) { next(error); }
  });
  router.delete('/:id', async (req, res, next): Promise<void> => {
    try {
      const userId = (res.locals.user as PublicUser).id;
      await service.delete(userId, req.params.id);
      req.log.info({ userId, noteId: req.params.id }, 'Note deleted');
      res.status(204).end();
    } catch (error: unknown) { next(error); }
  });
  return router;
}
