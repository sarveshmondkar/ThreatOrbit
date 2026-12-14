import type { Layer } from '@prisma/client';
import { env } from '../../config/env.js';
import { currentSource } from '../../integrations/cloudflare/source.js';
import { prisma } from '../../lib/prisma.js';

const STALE_AFTER_MS = () => env.SYNC_INTERVAL_MINUTES * 60_000 * 3 + 30 * 60_000;

export async function latestSnapshot(layer: Layer) {
  return prisma.attackSnapshot.findFirst({
    where: { layer, source: await currentSource() },
    orderBy: { fetchedAt: 'desc' },
    include: {
      metrics: { orderBy: [{ dimension: 'asc' }, { rank: 'asc' }] },
      connections: { orderBy: { value: 'desc' } },
    },
  });
}

/** Snapshots are only written on change, so freshness comes from the last successful sync, not the snapshot. */
export async function freshness() {
  const lastOk = await prisma.synchronizationLog.findFirst({
    where: { status: { in: ['SUCCESS', 'PARTIAL'] } },
    orderBy: { startedAt: 'desc' },
  });
  const lastAny = await prisma.synchronizationLog.findFirst({ orderBy: { startedAt: 'desc' } });
  const checkedAt = lastOk?.finishedAt ?? null;
  return {
    lastCheckedAt: checkedAt,
    lastSyncStatus: lastAny?.status ?? null,
    stale: !checkedAt || Date.now() - checkedAt.getTime() > STALE_AFTER_MS() || lastAny?.status === 'FAILED',
  };
}

type Snap = NonNullable<Awaited<ReturnType<typeof latestSnapshot>>>;

export function shapeSnapshot(s: Snap) {
  const byKind = (kind: string) => s.metrics.filter((m) => m.kind === kind);
  const distributions: Record<string, { key: string; value: number }[]> = {};
  for (const m of byKind('DISTRIBUTION'))
    (distributions[m.dimension] ??= []).push({ key: m.key, value: m.value });
  return {
    id: s.id,
    layer: s.layer,
    source: s.source,
    window: { start: s.windowStart, end: s.windowEnd },
    upstreamUpdatedAt: s.upstreamUpdatedAt,
    fetchedAt: s.fetchedAt,
    normalization: s.normalization,
    topOrigins: byKind('TOP_ORIGIN').map((m) => ({ code: m.key, value: m.value, rank: m.rank })),
    topTargets: byKind('TOP_TARGET').map((m) => ({ code: m.key, value: m.value, rank: m.rank })),
    connections: s.connections.map((c) => ({ origin: c.originCode, target: c.targetCode, value: c.value })),
    distributions,
  };
}
