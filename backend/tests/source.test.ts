import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let server: Server;
let reply = 200;

beforeAll(async () => {
  server = createServer((_req, res) => {
    res.writeHead(reply, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify(
        reply === 200
          ? { success: true, result: { summary_0: {} } }
          : { success: false, errors: [{ message: 'Authentication error' }] },
      ),
    );
  });
  await new Promise<void>((r) => server.listen(0, r));
  process.env.CLOUDFLARE_API_BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.CLOUDFLARE_API_TOKEN = 'test-token';
  process.env.NODE_ENV = 'test';
});

afterAll(async () => {
  server.close();
  const { redis } = await import('../src/lib/redis.js');
  await redis.del('threatorbit:test:source');
  redis.disconnect();
});

describe('checkSource', () => {
  it('serves Cloudflare data when the token works', async () => {
    const { checkSource, currentSource } = await import('../src/integrations/cloudflare/source.js');
    reply = 200;
    const { state } = await checkSource();
    expect(state).toMatchObject({ source: 'CLOUDFLARE', token: 'valid' });
    expect(await currentSource()).toBe('CLOUDFLARE');
  });

  it('never switches to demo data when Cloudflare rejects the token, and reports when it works again', async () => {
    const { checkSource, currentSource } = await import('../src/integrations/cloudflare/source.js');
    reply = 403;
    const bad = await checkSource();
    expect(bad.state).toMatchObject({ source: 'CLOUDFLARE', token: 'rejected' });
    expect(bad.changed).toBe(true);
    expect(await currentSource()).toBe('CLOUDFLARE');

    reply = 200;
    const good = await checkSource();
    expect(good.changed).toBe(true);
    expect(await currentSource()).toBe('CLOUDFLARE');
  });

  it('stays on Cloudflare data when Radar is unreachable', async () => {
    const { checkSource } = await import('../src/integrations/cloudflare/source.js');
    reply = 503;
    const { state } = await checkSource();
    expect(state).toMatchObject({ source: 'CLOUDFLARE', token: 'unreachable' });
  });
});
