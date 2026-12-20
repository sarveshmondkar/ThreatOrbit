import { timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http.js';

const READ_ONLY = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Whether the request carries the right `Authorization: Bearer <ADMIN_TOKEN>` (constant-time compare). */
export function hasAdminToken(req: Request) {
  if (!env.ADMIN_TOKEN) return false;
  const given = Buffer.from(req.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '');
  const expected = Buffer.from(env.ADMIN_TOKEN);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Admin rights: the token, or anyone in development when no token is set. */
export const isAdmin = (req: Request) =>
  hasAdminToken(req) || (!env.ADMIN_TOKEN && env.NODE_ENV !== 'production');

/** Every request that changes something needs `Authorization: Bearer <ADMIN_TOKEN>`. */
export const requireAdminForWrites: RequestHandler = (req, _res, next) => {
  if (READ_ONLY.has(req.method) || isAdmin(req)) return next();
  next(
    env.ADMIN_TOKEN
      ? new HttpError(401, 'Admin token required: enter it in Settings')
      : new HttpError(403, 'Changes are disabled: set ADMIN_TOKEN on the server'),
  );
};

export const adminTokenStatus = () =>
  env.ADMIN_TOKEN ? 'required' : env.NODE_ENV === 'production' ? 'unset' : 'not-required';
