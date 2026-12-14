import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { z, type ZodType } from 'zod';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

/** Consistent envelope: { success, data, meta? } or { success: false, error }. */
export const ok = (res: Response, data: unknown, meta?: Record<string, unknown>) =>
  res.json({ success: true, data, ...(meta ? { meta } : {}) });

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;
export const asyncHandler =
  (fn: Handler): RequestHandler =>
  (req, res, next) =>
    void fn(req, res, next).catch(next);

/** Validate and coerce the query string; the parsed value is returned, never mutated onto req. */
export function parseQuery<T extends ZodType>(schema: T, req: Request): z.infer<T> {
  const r = schema.safeParse(req.query);
  if (!r.success) throw new HttpError(400, 'Invalid query parameters', z.flattenError(r.error).fieldErrors);
  return r.data;
}

export function parseBody<T extends ZodType>(schema: T, req: Request): z.infer<T> {
  const r = schema.safeParse(req.body);
  if (!r.success) throw new HttpError(400, 'Invalid request body', z.flattenError(r.error).fieldErrors);
  return r.data;
}

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export const pageMeta = (page: number, pageSize: number, total: number) => ({
  page,
  pageSize,
  total,
  totalPages: Math.ceil(total / pageSize),
});
