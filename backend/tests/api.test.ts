import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { redis } from '../src/lib/redis.js';
import { syncQueue } from '../src/workers/sync.worker.js';

// Integration tests: need Postgres + Redis from docker-compose with migrations applied.
const app = createApp();
// Writes need the admin token when one is configured in backend/.env.
const auth = { Authorization: `Bearer ${process.env.ADMIN_TOKEN ?? ''}` };
afterAll(async () => {
  await syncQueue.close();
  await prisma.$disconnect();
  redis.disconnect();
});

describe('API', () => {
  it('reports mode and attribution', async () => {
    const r = await request(app).get('/api/meta').expect(200);
    expect(r.body.success).toBe(true);
    expect(r.body.data.attribution.license).toContain('by-nc/4.0');
  });

  it('validates query parameters', async () => {
    const r = await request(app).get('/api/analytics/timeseries?range=999d').expect(400);
    expect(r.body.success).toBe(false);
    expect(r.body.error.details.range).toBeDefined();
    await request(app).get('/api/analytics/distribution?layer=L7&dimension=VECTOR').expect(400);
    await request(app).get('/api/analytics/timeseries?range=7d&location=ZZ').expect(400);
  });

  it('refuses new Cloudflare queries once the per-minute budget is spent, without calling Cloudflare', async () => {
    const { budgetKey, UPSTREAM_PER_MINUTE } = await import('../src/modules/analytics/analytics.service.js');
    const keys = [budgetKey(), budgetKey(Date.now() + 60_000)]; // also the next minute, in case it rolls over
    for (const k of keys) await redis.set(k, UPSTREAM_PER_MINUTE, 'EX', 120);
    await redis.del('threatorbit:radar:CLOUDFLARE:ts:L3:363d:US:TARGET');
    try {
      const r = await request(app)
        .get('/api/analytics/timeseries?range=363d&location=US&direction=TARGET')
        .expect(503);
      expect(r.body.error.message).toMatch(/try again/);
    } finally {
      await redis.del(...keys);
    }
  });

  it('shares one budget unit between identical requests that arrive together', async () => {
    const { budgetKey, UPSTREAM_PER_MINUTE } = await import('../src/modules/analytics/analytics.service.js');
    const keys = [budgetKey(), budgetKey(Date.now() + 60_000)];
    for (const k of keys) await redis.set(k, UPSTREAM_PER_MINUTE, 'EX', 120); // spent, so nothing reaches Cloudflare
    await redis.del('threatorbit:radar:CLOUDFLARE:ts:L3:362d:DE:TARGET');
    try {
      const url = '/api/analytics/timeseries?range=362d&location=DE&direction=TARGET';
      await Promise.all([request(app).get(url).expect(503), request(app).get(url).expect(503)]);
      const used = Math.max(...(await Promise.all(keys.map((k) => redis.get(k)))).map(Number));
      expect(used).toBe(UPSTREAM_PER_MINUTE + 1);
    } finally {
      await redis.del(...keys);
    }
  });

  it('refuses uncached Cloudflare queries when Redis is down instead of sending them all upstream', async () => {
    const spy = vi.spyOn(redis, 'incr').mockRejectedValueOnce(new Error('redis down'));
    await redis.del('threatorbit:radar:CLOUDFLARE:ts:L3:361d:FR:TARGET');
    try {
      const r = await request(app)
        .get('/api/analytics/timeseries?range=361d&location=FR&direction=TARGET')
        .expect(503);
      expect(r.body.error.message).toMatch(/temporarily unavailable/);
    } finally {
      spy.mockRestore();
    }
  });

  it('returns 404 envelope for unknown routes', async () => {
    const r = await request(app).get('/api/nope').expect(404);
    expect(r.body.error.message).toMatch(/not found/);
  });

  it('serves overview with freshness', async () => {
    const r = await request(app).get('/api/attacks/overview').expect(200);
    expect(r.body.data.freshness).toHaveProperty('stale');
  });

  it('enforces alert rule validation and CRUD', async () => {
    await request(app)
      .post('/api/alert-rules')
      .set(auth)
      .send({ name: 'x', scope: 'GLOBAL', countryCode: 'US' })
      .expect(400);
    const created = await request(app)
      .post('/api/alert-rules')
      .set(auth)
      .send({ name: 'test rule', scope: 'COUNTRY', countryCode: 'us', zThreshold: 4 })
      .expect(201);
    expect(created.body.data.countryCode).toBe('US');
    // A threshold below the detector's would never fire, so it is rejected.
    const low = await request(app)
      .post('/api/alert-rules')
      .set(auth)
      .send({ name: 'low', scope: 'GLOBAL', zThreshold: 1.5 })
      .expect(400);
    expect(low.body.error.details.zThreshold).toBeDefined();
    await request(app).delete(`/api/alert-rules/${created.body.data.id}`).set(auth).expect(200);
    await request(app).delete(`/api/alert-rules/${created.body.data.id}`).set(auth).expect(404);
  });

  it('reports system health', async () => {
    const r = await request(app).get('/api/health/status').expect(200);
    expect(r.body.data.database.ok).toBe(true);
    expect(r.body.data.redis.ok).toBe(true);
  });

  it.skipIf(!process.env.ADMIN_TOKEN)(
    'signs in with an HttpOnly cookie that authorizes same-site writes only',
    async () => {
      await request(app).post('/api/auth/login').send({ token: 'wrong' }).expect(401);
      const r = await request(app)
        .post('/api/auth/login')
        .send({ token: process.env.ADMIN_TOKEN })
        .expect(200);
      const cookie = String(r.headers['set-cookie']).split(';')[0];
      expect(String(r.headers['set-cookie'])).toMatch(/HttpOnly/i);
      expect(String(r.headers['set-cookie'])).toMatch(/SameSite=Strict/i);
      expect(cookie).not.toContain(process.env.ADMIN_TOKEN!);
      expect((await request(app).get('/api/auth/session').set('Cookie', cookie)).body.data.admin).toBe(true);
      // An invalid rule body: 400 means the write got past the admin check, without changing anything.
      await request(app).post('/api/alert-rules').send({}).expect(401);
      await request(app).post('/api/alert-rules').set('Cookie', cookie).send({}).expect(400);
      await request(app)
        .post('/api/alert-rules')
        .set('Cookie', cookie)
        .set('Origin', 'https://evil.example')
        .send({})
        .expect(403);
      await request(app)
        .post('/api/alert-rules')
        .set('Cookie', 'threatorbit_admin=9999999999999.forged')
        .send({})
        .expect(401);
      const out = await request(app).post('/api/auth/logout').set('Cookie', cookie).expect(200);
      expect(String(out.headers['set-cookie'])).toMatch(/threatorbit_admin=;/);
    },
  );
});
