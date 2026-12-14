import { afterAll, describe, expect, it } from 'vitest';
import { pruneOldData } from '../src/jobs/sync.job.js';
import { prisma } from '../src/lib/prisma.js';
import { redis } from '../src/lib/redis.js';

// Integration test: needs Postgres + Redis from docker-compose.
const KEY = 'L3:test:retention';
afterAll(async () => {
  await prisma.attackTimeSeries.deleteMany({ where: { seriesKey: KEY } });
  await prisma.$disconnect();
  redis.disconnect();
});

describe('pruneOldData', () => {
  it('deletes snapshots past retention and all but the newest copy of each series', async () => {
    const old = await prisma.attackSnapshot.create({
      data: {
        layer: 'L3',
        source: 'DEMO',
        windowStart: new Date(),
        windowEnd: new Date(),
        normalization: 'PERCENTAGE',
        contentHash: 'retention-test',
        fetchedAt: new Date(Date.now() - 400 * 86_400_000),
        connections: { create: [{ originCode: 'US', targetCode: 'DE', value: 1 }] },
      },
    });
    const series = (hash: string, minutesAgo: number) =>
      prisma.attackTimeSeries.create({
        data: {
          seriesKey: KEY,
          layer: 'L3',
          source: 'DEMO',
          normalization: 'MIN0_MAX',
          aggInterval: 'ONE_HOUR',
          windowStart: new Date(),
          windowEnd: new Date(),
          timestamps: [new Date()],
          values: [1],
          contentHash: hash,
          fetchedAt: new Date(Date.now() - minutesAgo * 60_000),
        },
      });
    await series('older', 10);
    const newest = await series('newest', 1);

    await pruneOldData();

    expect(await prisma.attackSnapshot.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await prisma.attackConnection.count({ where: { snapshotId: old.id } })).toBe(0);
    const left = await prisma.attackTimeSeries.findMany({ where: { seriesKey: KEY } });
    expect(left.map((s) => s.id)).toEqual([newest.id]);
  });
});
