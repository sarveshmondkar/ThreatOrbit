import { afterAll, describe, expect, it } from 'vitest';
import type { Prisma } from '@prisma/client';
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

  it('keeps the newest snapshot of each layer and source, however old', async () => {
    // Runs against the shared dev database, so everything happens inside a transaction that is always
    // rolled back: pruning with a clock 10 years ahead (every row "too old") changes nothing for real.
    const ROLLBACK = new Error('rollback');
    const run = prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const newest = await Promise.all(
          (['L3', 'L7'] as const).flatMap((layer) =>
            (['CLOUDFLARE', 'DEMO'] as const).map((source) =>
              tx.attackSnapshot.findFirst({ where: { layer, source }, orderBy: { fetchedAt: 'desc' } }),
            ),
          ),
        );
        const ids = newest.flatMap((s) => (s ? [s.id] : []));
        expect(ids.length).toBeGreaterThan(0);
        await pruneOldData(tx, Date.now() + 3650 * 86_400_000);
        const left = await tx.attackSnapshot.findMany({ select: { id: true } });
        expect(left.map((s) => s.id).sort()).toEqual([...ids].sort());
        throw ROLLBACK;
      },
      { timeout: 30_000 },
    );
    await expect(run).rejects.toBe(ROLLBACK);
  });
});
