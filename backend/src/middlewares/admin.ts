import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http.js';

const READ_ONLY = new Set(['GET', 'HEAD', 'OPTIONS']);

export const SESSION_COOKIE = 'threatorbit_admin';
const SESSION_DAYS = 7;

const sameText = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Whether `token` is the server's ADMIN_TOKEN (constant-time compare). */
export const isAdminToken = (token: string) => env.ADMIN_TOKEN !== '' && sameText(token, env.ADMIN_TOKEN);

/** `Authorization: Bearer <ADMIN_TOKEN>`: for scripts and tools. Browsers use the session cookie. */
export const hasAdminToken = (req: Request) =>
  isAdminToken(req.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '');

// The session value is `<expiry ms>.<HMAC of it keyed by ADMIN_TOKEN>`: no server-side store, and changing
// ADMIN_TOKEN signs everyone out. The cookie never contains the token itself.
const sign = (expires: number) =>
  createHmac('sha256', env.ADMIN_TOKEN).update(`admin:${expires}`).digest('base64url');

export function newSessionValue(now = Date.now()) {
  const expires = now + SESSION_DAYS * 86_400_000;
  return `${expires}.${sign(expires)}`;
}

export function isValidSession(value: string | undefined, now = Date.now()) {
  if (!env.ADMIN_TOKEN || !value) return false;
  const [exp, mac] = value.split('.');
  const expires = Number(exp);
  return Number.isFinite(expires) && expires > now && !!mac && sameText(mac, sign(expires));
}

const readCookie = (req: Request, name: string) =>
  req
    .get('cookie')
    ?.split(';')
    .map((c) => c.trim().split('='))
    .find(([k]) => k === name)?.[1];

const hasSession = (req: Request) => isValidSession(readCookie(req, SESSION_COOKIE));

/** Admin rights: a valid session cookie or bearer token, or anyone in development when no token is set. */
export const isAdmin = (req: Request) =>
  hasSession(req) || hasAdminToken(req) || (!env.ADMIN_TOKEN && env.NODE_ENV !== 'production');

/** HttpOnly: page scripts can't read it. SameSite=Strict: other sites can't make the browser send it. */
export function setSessionCookie(res: Response) {
  res.cookie(SESSION_COOKIE, newSessionValue(), {
    httpOnly: true,
    sameSite: 'strict',
    // Production needs HTTPS (or http://localhost, which browsers treat as secure).
    secure: env.NODE_ENV === 'production',
    path: '/api',
    maxAge: SESSION_DAYS * 86_400_000,
  });
}

export const clearSessionCookie = (res: Response) =>
  res.clearCookie(SESSION_COOKIE, {
    path: '/api',
    sameSite: 'strict',
    secure: env.NODE_ENV === 'production',
  });

/** A write sent by a page that is neither this site nor a CORS_ORIGIN: refused even with a valid cookie (backup for SameSite). */
const crossSite = (req: Request) => {
  const origin = req.get('origin');
  if (!origin) return false;
  try {
    const allowed = env.CORS_ORIGIN.split(',').map((o) => o.trim());
    return new URL(origin).host !== req.get('host') && !allowed.includes(origin);
  } catch {
    return true;
  }
};

/** Every request that changes something needs an admin session (or bearer token). Sign-in itself is open. */
export const requireAdminForWrites: RequestHandler = (req, _res, next) => {
  if (READ_ONLY.has(req.method) || req.path === '/auth/login' || req.path === '/auth/logout') return next();
  if (hasSession(req) && crossSite(req)) return next(new HttpError(403, 'Cross-site request refused'));
  if (isAdmin(req)) return next();
  next(
    env.ADMIN_TOKEN
      ? new HttpError(401, 'Admin sign-in required: use the Settings page')
      : new HttpError(403, 'Changes are disabled: set ADMIN_TOKEN on the server'),
  );
};

export const adminTokenStatus = () =>
  env.ADMIN_TOKEN ? 'required' : env.NODE_ENV === 'production' ? 'unset' : 'not-required';
