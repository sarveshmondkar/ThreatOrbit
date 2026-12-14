import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http.js';

const READ_ONLY = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Every request that changes something needs `Authorization: Bearer <ADMIN_TOKEN>`. */
export const requireAdminForWrites: RequestHandler = (req, _res, next) => {
  if (READ_ONLY.has(req.method)) return next();
  if (!env.ADMIN_TOKEN) {
    return env.NODE_ENV === 'production'
      ? next(new HttpError(403, 'Changes are disabled: set ADMIN_TOKEN on the server'))
      : next();
  }
  const given = Buffer.from(req.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '');
  const expected = Buffer.from(env.ADMIN_TOKEN);
  if (given.length === expected.length && timingSafeEqual(given, expected)) return next();
  next(new HttpError(401, 'Admin token required: enter it in Settings'));
};

export const adminTokenStatus = () =>
  env.ADMIN_TOKEN ? 'required' : env.NODE_ENV === 'production' ? 'unset' : 'not-required';
