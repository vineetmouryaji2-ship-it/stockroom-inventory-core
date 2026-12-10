import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';

export class HttpError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, details: err.details });
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    return res.status(409).json({ error: 'A record with the same unique value already exists' });
  }
  const maybe = err as { status?: number; type?: string };
  if (maybe && maybe.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  if (maybe && maybe.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large' });
  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
}
