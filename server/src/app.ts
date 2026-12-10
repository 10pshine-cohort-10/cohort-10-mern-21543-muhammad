import { NotesService } from './notes/service.js';
import { MysqlNotesRepository } from './notes/repository.js';
import { createNotesRouter } from './notes/router.js';
import { NotesError } from './notes/types.js';
import express, { type ErrorRequestHandler } from 'express';
import pino, { type Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { AuthError } from './auth/types.js';
import { AuthService } from './auth/service.js';
import { MysqlAuthRepository } from './auth/repository.js';
import { authOptions, createAuthRouter, type AuthOptions } from './auth/router.js';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  redact: ['err.body', 'req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
});

const parserErrors: Readonly<Record<string, { status: number; message: string }>> = {
  'entity.parse.failed': { status: 400, message: 'Invalid JSON body' },
  'entity.too.large': { status: 413, message: 'Request body is too large' },
  'charset.unsupported': { status: 415, message: 'Unsupported request charset' },
  'encoding.unsupported': { status: 415, message: 'Unsupported content encoding' },
  'request.aborted': { status: 400, message: 'Request was aborted' },
  'request.size.invalid': { status: 400, message: 'Invalid request size' },
};

export const handleError: ErrorRequestHandler = (error: unknown, req, res, next): void => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof Error && 'type' in error && typeof error.type === 'string'
      && Object.hasOwn(parserErrors, error.type)) {
    const response = parserErrors[error.type];
    // Parser messages and stacks can contain request text. Log only safe metadata.
    req.log.warn({ status: response.status, errorType: error.type }, 'Request rejected');
    res.status(response.status).json({ error: response.message });
    return;
  }
  if (error instanceof AuthError || error instanceof NotesError) {
    if (error.status === 503) res.setHeader('Retry-After', '2');
    req.log.warn({ status: error.status }, 'Request rejected');
    res.status(error.status).json({ error: error.message });
    return;
  }
  req.log.error({ err: error }, 'Request failed');
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
};

export function createApp(
  appLogger: Logger = logger,
  auth: AuthService = new AuthService(new MysqlAuthRepository()),
  options: AuthOptions = authOptions(),
  notes: NotesService = new NotesService(new MysqlNotesRepository()),
): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(pinoHttp({ logger: appLogger }));
  // Set before parsing so rejected JSON bodies also receive the privacy header.
  app.use('/api/notes', (_req, res, next): void => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use(express.json({ limit: '100kb' }));
  app.get('/api/health', (_req, res): void => {
    res.json({ status: 'ok', service: 'notes-api' });
  });
  app.use('/api/auth', createAuthRouter(auth, options));
  app.use('/api/notes', createNotesRouter(notes, auth, options));
  app.use((_req, res): void => { res.status(404).json({ error: 'Route not found' }); });
  app.use(handleError);
  return app;
}

export const app = createApp();
