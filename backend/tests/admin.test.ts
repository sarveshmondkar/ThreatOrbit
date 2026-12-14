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
  const withToken = { ADMIN_TOKEN: 'secret-admin', NODE_ENV: 'production' };

  it('lets reads through without a token', async () => {
    expect(await check('GET', withToken)).toBeUndefined();
  });

  it('rejects writes with a missing or wrong token', async () => {
    expect((await check('POST', withToken))?.status).toBe(401);
    expect((await check('DELETE', withToken, 'Bearer wrong'))?.status).toBe(401);
  });

  it('accepts writes with the right token', async () => {
    expect(await check('PATCH', withToken, 'Bearer secret-admin')).toBeUndefined();
  });

  it('refuses all writes in production when no token is set, allows them in development', async () => {
    expect((await check('POST', { ADMIN_TOKEN: '', NODE_ENV: 'production' }))?.status).toBe(403);
    expect(await check('POST', { ADMIN_TOKEN: '', NODE_ENV: 'development' })).toBeUndefined();
  });
});
