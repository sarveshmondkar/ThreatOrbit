import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RadarParams, RadarTransport } from '../src/integrations/cloudflare/client.js';

let server: Server;
let hits = 0;
let lastAuth: string | undefined;

beforeAll(async () => {
  server = createServer((req, res) => {
    hits++;
    lastAuth = req.headers.authorization;
    if (req.url?.includes('flaky') && hits === 1) {
      res.writeHead(429, { 'retry-after': '0' }).end('{}');
      return;
    }
    if (req.url?.includes('refused')) {
      res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ success: false, errors: [{ message: 'not allowed' }], result: null }));
      return;
    }
    if (req.url?.includes('bad')) {
      res
        .writeHead(400, { 'content-type': 'application/json' })
        .end(JSON.stringify({ success: false, errors: [{ message: 'bad param' }], result: {} }));
      return;
    }
    res
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify({ success: true, result: { ok: true } }));
  });
  await new Promise<void>((r) => server.listen(0, r));
  process.env.CLOUDFLARE_API_BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

describe('CloudflareRadarTransport', () => {
  it('retries 429 with backoff and sends bearer token', async () => {
    const { CloudflareRadarTransport, newStats } = await import('../src/integrations/cloudflare/client.js');
    const stats = newStats();
    hits = 0;
    const t = new CloudflareRadarTransport('tok', stats);
    await expect(t.get('flaky', {})).resolves.toEqual({ ok: true });
    expect(hits).toBe(2);
    expect(lastAuth).toBe('Bearer tok');
    expect(stats.requests).toBe(2);
    expect(stats.failures).toBe(0);
  });

  it('does not retry 4xx and surfaces upstream message', async () => {
    const { CloudflareRadarTransport, newStats } = await import('../src/integrations/cloudflare/client.js');
    const stats = newStats();
    hits = 0;
    await expect(new CloudflareRadarTransport('tok', stats).get('bad', {})).rejects.toThrow(/bad param/);
    expect(hits).toBe(1);
    expect(stats.failures).toBe(1);
  });

  it('does not retry a 200 answer with success=false, and reports it as non-retryable', async () => {
    const { CloudflareRadarTransport, newStats, RadarError } =
      await import('../src/integrations/cloudflare/client.js');
    const stats = newStats();
    hits = 0;
    const err = await new CloudflareRadarTransport('tok', stats).get('refused', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RadarError);
    expect((err as InstanceType<typeof RadarError>).message).toMatch(/not allowed/);
    expect((err as InstanceType<typeof RadarError>).retryable).toBe(false);
    expect(hits).toBe(1);
    expect(stats.failures).toBe(1);
  });

  it('backoff grows exponentially and honours Retry-After', async () => {
    const { backoffDelay } = await import('../src/integrations/cloudflare/client.js');
    expect(backoffDelay(0)).toBeLessThan(800);
    expect(backoffDelay(3)).toBeGreaterThanOrEqual(4000);
    expect(backoffDelay(10)).toBeLessThanOrEqual(10_250);
    expect(backoffDelay(0, '7')).toBe(7000);
  });
});

describe('RadarClient', () => {
  it('pins mitigationProduct=DDOS for Layer 7 except the mitigation dimension, and drops L7 direction', async () => {
    const { RadarClient } = await import('../src/integrations/cloudflare/radar.js');
    const { newStats } = await import('../src/integrations/cloudflare/client.js');
    const calls: [string, RadarParams][] = [];
    const meta = { dateRange: [{ startTime: 'a', endTime: 'b' }] };
    const fake: RadarTransport = {
      async get(path, params) {
        calls.push([path, params]);
        return path.includes('summary')
          ? { meta, summary_0: {} }
          : { meta, serie_0: { timestamps: [], values: [] } };
      },
    };
    const c = new RadarClient(fake, newStats());
    await c.timeseries('L7', { dateRange: '1d', direction: 'TARGET' });
    await c.summary('L7', 'MITIGATION_PRODUCT', {});
    await c.summary('L3', 'PROTOCOL', { direction: 'TARGET' });
    expect(calls[0][0]).toBe('attacks/layer7/timeseries');
    expect(calls[0][1]).toMatchObject({ mitigationProduct: 'DDOS', direction: undefined });
    expect(calls[1][1].mitigationProduct).toBeUndefined();
    expect(calls[2][1]).toMatchObject({ direction: 'TARGET' });
  });

  it('puts MIN0_MAX series on a 0-100 scale whether Radar sends 0-1 or 0-100', async () => {
    const { toPercentScale } = await import('../src/integrations/cloudflare/radar.js');
    expect(toPercentScale([0, 0.25, 0.814695, 1])).toEqual([0, 25, 81.4695, 100]);
    expect(toPercentScale([20.9, 100])).toEqual([20.9, 100]);
    expect(toPercentScale([])).toEqual([]);
  });
});
