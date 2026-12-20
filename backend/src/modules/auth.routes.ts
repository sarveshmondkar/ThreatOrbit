import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env.js';
import {
  adminTokenStatus,
  clearSessionCookie,
  isAdmin,
  isAdminToken,
  setSessionCookie,
} from '../middlewares/admin.js';
import { HttpError, ok } from '../utils/http.js';

export const authRouter = Router();

// Guessing the token: a few tries a minute per IP is plenty for a person.
const loginLimit = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

/** Trades the ADMIN_TOKEN for an HttpOnly session cookie; the browser never stores the token. */
authRouter.post('/login', loginLimit, (req, res, next) => {
  const body = z.object({ token: z.string().min(1).max(512) }).safeParse(req.body);
  if (!body.success) return next(new HttpError(400, 'Enter the admin token'));
  if (!env.ADMIN_TOKEN) return next(new HttpError(400, 'This server has no ADMIN_TOKEN set'));
  if (!isAdminToken(body.data.token.trim())) return next(new HttpError(401, 'Wrong admin token'));
  setSessionCookie(res);
  ok(res, { admin: true });
});

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  ok(res, { admin: false });
});

authRouter.get('/session', (req, res) => ok(res, { admin: isAdmin(req), adminToken: adminTokenStatus() }));
