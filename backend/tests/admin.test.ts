import { describe, expect, it, vi } from 'vitest';
import type { HttpError } from '../src/utils/http.js';

// Runs the middleware with a fake request and returns what it passed to next(): undefined = allowed.
async function check(method: string, env: { ADMIN_TOKEN: string; NODE_ENV: string }, authorization?: string) {
  vi.resetModules();
  process.env.ADMIN_TOKEN = env.ADMIN_TOKEN;
  process.env.NODE_ENV = env.NODE_ENV;
  const { requireAdminForWrites } = await import('../src/middlewares/admin.js');
  let passed: unknown = 'not called';
  const req = {
    method,
    get: (h: string) => (h.toLowerCase() === 'authorization' ? authorization : undefined),
  };
  requireAdminForWrites(req as never, {} as never, (err?: unknown) => (passed = err));
  return passed as HttpError | undefined;
}

describe('requireAdminForWrites', () => {
  const withToken = { ADMIN_TOKEN: 'secret-admin-token-0123456789abcdef', NODE_ENV: 'production' };

  it('lets reads through without a token', async () => {
    expect(await check('GET', withToken)).toBeUndefined();
  });

  it('rejects writes with a missing or wrong token', async () => {
    expect((await check('POST', withToken))?.status).toBe(401);
    expect((await check('DELETE', withToken, 'Bearer wrong'))?.status).toBe(401);
  });

  it('accepts writes with the right token', async () => {
    expect(await check('PATCH', withToken, 'Bearer secret-admin-token-0123456789abcdef')).toBeUndefined();
  });

  it('refuses all writes in production when no token is set, allows them in development', async () => {
    expect((await check('POST', { ADMIN_TOKEN: '', NODE_ENV: 'production' }))?.status).toBe(403);
    expect(await check('POST', { ADMIN_TOKEN: '', NODE_ENV: 'development' })).toBeUndefined();
  });
});

describe('ADMIN_TOKEN length', () => {
  it('refuses a short token in production and allows it in development', async () => {
    const { envSchema } = await import('../src/config/env.js');
    const base = { DATABASE_URL: 'postgresql://x' };
    expect(envSchema.safeParse({ ...base, NODE_ENV: 'production', ADMIN_TOKEN: 'admin' }).success).toBe(
      false,
    );
    expect(
      envSchema.safeParse({ ...base, NODE_ENV: 'production', ADMIN_TOKEN: 'a'.repeat(32) }).success,
    ).toBe(true);
    expect(envSchema.safeParse({ ...base, NODE_ENV: 'production', ADMIN_TOKEN: '' }).success).toBe(true);
    expect(envSchema.safeParse({ ...base, NODE_ENV: 'development', ADMIN_TOKEN: 'admin' }).success).toBe(
      true,
    );
  });
});

describe('isAdmin (health error details)', () => {
  const req = (authorization?: string) =>
    ({ get: (h: string) => (h.toLowerCase() === 'authorization' ? authorization : undefined) }) as never;
  const load = async (ADMIN_TOKEN: string, NODE_ENV: string) => {
    vi.resetModules();
    process.env.ADMIN_TOKEN = ADMIN_TOKEN;
    process.env.NODE_ENV = NODE_ENV;
    return (await import('../src/middlewares/admin.js')).isAdmin;
  };
  it('needs the token in production and is open in development without one', async () => {
    const token = 'secret-admin-token-0123456789abcdef';
    let isAdmin = await load(token, 'production');
    expect(isAdmin(req())).toBe(false);
    expect(isAdmin(req('Bearer wrong'))).toBe(false);
    expect(isAdmin(req(`Bearer ${token}`))).toBe(true);
    isAdmin = await load('', 'production');
    expect(isAdmin(req())).toBe(false);
    isAdmin = await load('', 'development');
    expect(isAdmin(req())).toBe(true);
  });
});

describe('admin session value', () => {
  it('expires, and rejects a tampered signature', async () => {
    vi.resetModules();
    process.env.ADMIN_TOKEN = 'secret-admin-token-0123456789abcdef';
    process.env.NODE_ENV = 'production';
    const { isValidSession, newSessionValue } = await import('../src/middlewares/admin.js');
    const now = Date.now();
    const v = newSessionValue(now);
    expect(isValidSession(v, now)).toBe(true);
    expect(isValidSession(v, now + 8 * 86_400_000)).toBe(false);
    const [exp] = v.split('.');
    expect(isValidSession(`${Number(exp) + 1}.${v.split('.')[1]}`, now)).toBe(false);
    expect(isValidSession('garbage', now)).toBe(false);
  });
});
