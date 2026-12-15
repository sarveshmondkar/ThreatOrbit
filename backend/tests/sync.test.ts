import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Integration test: runs the real sync job on the demo fixtures against Postgres + Redis from docker-compose,
// then removes every row it created (the dev database is shared with a running app).
const realStart = new Date();

// The app itself never picks the fixtures; the test forces them so it needs no network or token.
vi.mock('../src/integrations/cloudflare/source.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkSource: async () => ({
    state: { source: 'DEMO', token: 'valid', detail: null, checkedAt: null },
    changed: false,
  }),
}));

beforeAll(() => {
  // Fixed clock so both runs see the same demo variant and the same hourly series.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T10:07:00Z') });
});

afterAll(async () => {
  vi.useRealTimers();
  const { prisma } = await import('../src/lib/prisma.js');
  const { redis } = await import('../src/lib/redis.js');
  const anomalies = await prisma.anomaly.findMany({
    where: { source: 'DEMO', detectedAt: { gte: realStart } },
    select: { id: true },
  });
  const anomalyIds = anomalies.map((a) => a.id);
  await prisma.alert.deleteMany({ where: { anomalyId: { in: anomalyIds } } });
  await prisma.anomaly.deleteMany({ where: { id: { in: anomalyIds } } });
  await prisma.attackTimeSeries.deleteMany({ where: { source: 'DEMO', fetchedAt: { gte: realStart } } });
  // By time, not by returned id, so a run cut off by a timeout is cleaned up too.
  await prisma.attackSnapshot.deleteMany({ where: { source: 'DEMO', fetchedAt: { gte: realStart } } });
  await prisma.synchronizationLog.deleteMany({ where: { source: 'DEMO', startedAt: { gte: realStart } } });
  await prisma.$disconnect();
  redis.disconnect();
});

// Two full syncs; slower while the other test files run in parallel.
describe('runSync', { timeout: 30_000 }, () => {
  it('stores demo snapshots and series once, and skips them when nothing changed', async () => {
    const { runSync } = await import('../src/jobs/sync.job.js');

    const first = await runSync();
    expect(first).toMatchObject({ status: 'SUCCESS', source: 'DEMO', snapshotsCreated: 2 });
    expect(first.seriesCreated).toBeGreaterThan(0);

    const second = await runSync();
    expect(second).toMatchObject({
      status: 'SUCCESS',
      source: 'DEMO',
      snapshotsCreated: 0,
      seriesCreated: 0,
    });
  });
});
