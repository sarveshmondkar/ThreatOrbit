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
  // The system alert the failing-distribution run raises (its message carries the fake upstream error).
  await prisma.alert.deleteMany({ where: { type: 'SYSTEM', message: { contains: 'upstream 500' } } });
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

  it('keeps the last complete snapshot when a distribution call fails', { timeout: 60_000 }, async () => {
    const { runSync } = await import('../src/jobs/sync.job.js');
    const { DemoRadarTransport } = await import('../src/integrations/cloudflare/demo.js');
    vi.setSystemTime(new Date('2026-12-15T10:12:00Z')); // the next 5-minute demo variant, so the content changes
    const real = DemoRadarTransport.prototype.get;
    const spy = vi.spyOn(DemoRadarTransport.prototype, 'get').mockImplementation(function (
      this: unknown,
      path,
      params,
    ) {
      if (path.includes('summary/')) return Promise.reject(new Error('upstream 500'));
      return real.call(this, path, params);
    });
    try {
      const failed = await runSync();
      expect(failed.snapshotsCreated).toBe(0);
      expect(failed.status).not.toBe('SUCCESS');
    } finally {
      spy.mockRestore();
    }
    expect(await runSync()).toMatchObject({ status: 'SUCCESS', snapshotsCreated: 2 }); // the same variant, complete
  });
});

describe('alertPendingAnomalies', () => {
  it('alerts on anomalies a crashed sync stored but never alerted, once', async () => {
    vi.useRealTimers();
    const { prisma } = await import('../src/lib/prisma.js');
    const { alertPendingAnomalies } = await import('../src/jobs/sync.job.js');
    const rule = await prisma.alertRule.create({
      data: {
        name: 'test: pending anomalies',
        scope: 'GLOBAL',
        layer: 'L7',
        zThreshold: 3,
        cooldownMinutes: 60,
      },
    });
    // What a crash leaves behind: the anomaly row, never checked against the rules.
    const a = await prisma.anomaly.create({
      data: {
        seriesKey: 'L7:test:pending',
        layer: 'L7',
        timestamp: new Date(Date.now() - 3600_000),
        value: 90,
        baselineMean: 40,
        baselineStd: 5,
        zScore: 10,
        threshold: 3,
        window: 24,
        normalization: 'MIN0_MAX',
        source: 'DEMO',
      },
    });
    try {
      expect(await alertPendingAnomalies('DEMO')).toBe(1);
      expect(await prisma.alert.count({ where: { anomalyId: a.id, ruleId: rule.id } })).toBe(1);
      expect((await prisma.anomaly.findUnique({ where: { id: a.id } }))?.alertsCheckedAt).not.toBeNull();
      expect(await alertPendingAnomalies('DEMO')).toBe(0); // marked checked: not picked up again
    } finally {
      await prisma.alert.deleteMany({ where: { anomalyId: a.id } });
      await prisma.anomaly.delete({ where: { id: a.id } });
      await prisma.alertRule.delete({ where: { id: rule.id } });
    }
  });
});
