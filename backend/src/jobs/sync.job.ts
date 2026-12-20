import type { Anomaly, DataSource, Layer, Prisma } from '@prisma/client';
import { env } from '../config/env.js';
import { COUNTRY_BY_CODE } from '../constants/countries.js';
import { checkSource } from '../integrations/cloudflare/source.js';
import {
  createRadarClient,
  DIMENSIONS,
  type LayerCode,
  type RadarClient,
} from '../integrations/cloudflare/radar.js';
import type { TopItem } from '../integrations/cloudflare/schemas.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { alertOnAnomalies, raiseAlert } from '../modules/alerts/alerts.service.js';
import { detectSpikes } from '../modules/anomalies/detector.js';
import { publishEvent } from '../sockets/events.js';
import { hashOf } from '../utils/hash.js';
import {
  countryNamesFrom,
  toConnections,
  toDistribution,
  toLocationMetrics,
  type MetricRow,
} from './normalize.js';

const SNAPSHOT_WINDOW = '1d';
const SERIES_WINDOW = '7d';
const SERIES_INTERVAL = '1h';
/** Only anomalies on points this recent raise alerts; older ones are stored as history. */
const ALERTABLE_AGE_MS = 6 * 3600_000;

async function ensureCountries(names: Map<string, string>) {
  const known = new Set((await prisma.country.findMany({ select: { code: true } })).map((c) => c.code));
  const missing = [...names].filter(([code]) => !known.has(code));
  if (!missing.length) return;
  await prisma.country.createMany({
    data: missing.map(([code, name]) => {
      const c = COUNTRY_BY_CODE.get(code);
      return {
        code,
        name: c?.name ?? name,
        lat: c?.lat ?? null,
        lng: c?.lng ?? null,
        region: c?.region ?? null,
      };
    }),
    skipDuplicates: true,
  });
}

interface Ctx {
  radar: RadarClient;
  syncLogId: string;
  source: DataSource;
  errors: string[];
}

async function guard<T>(ctx: Ctx, label: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    ctx.errors.push(`${label}: ${(err as Error).message}`);
    logger.warn({ label, err: (err as Error).message }, 'sync step failed');
    return null;
  }
}

/** Fetch top lists + distributions for a layer and store a snapshot if the content changed. */
async function syncLayerSnapshot(ctx: Ctx, layer: LayerCode) {
  const w = { dateRange: SNAPSHOT_WINDOW };
  const [attacks, origins, targets] = await Promise.all([
    guard(ctx, `${layer} top/attacks`, () => ctx.radar.topAttacks(layer, { ...w, limit: 50 })),
    guard(ctx, `${layer} top/origin`, () => ctx.radar.topLocations(layer, 'origin', { ...w, limit: 20 })),
    guard(ctx, `${layer} top/target`, () => ctx.radar.topLocations(layer, 'target', { ...w, limit: 20 })),
  ]);
  if (!attacks || !origins || !targets) return null;

  const metrics: MetricRow[] = [
    ...toLocationMetrics(origins.top_0, 'origin'),
    ...toLocationMetrics(targets.top_0, 'target'),
  ];
  for (const dim of DIMENSIONS[layer]) {
    const s = await guard(ctx, `${layer} summary/${dim}`, () => ctx.radar.summary(layer, dim, w));
    // A snapshot missing a distribution would replace a complete one and blank that chart: keep the last one.
    if (!s) return null;
    metrics.push(...toDistribution(dim, s.summary_0));
  }
  const connections = toConnections(attacks.top_0);
  const contentHash = hashOf({ connections, metrics });

  const last = await prisma.attackSnapshot.findFirst({
    where: { layer, source: ctx.source },
    orderBy: { fetchedAt: 'desc' },
  });
  if (last?.contentHash === contentHash) return null; // upstream unchanged

  const all: TopItem[] = [...attacks.top_0, ...origins.top_0, ...targets.top_0];
  await ensureCountries(countryNamesFrom(all));
  const range = attacks.meta.dateRange[0];
  const snap = await prisma.attackSnapshot.create({
    data: {
      layer,
      source: ctx.source,
      windowStart: new Date(range.startTime),
      windowEnd: new Date(range.endTime),
      upstreamUpdatedAt: attacks.meta.lastUpdated ? new Date(attacks.meta.lastUpdated) : null,
      normalization: attacks.meta.normalization ?? 'PERCENTAGE',
      contentHash,
      syncLogId: ctx.syncLogId,
      connections: { createMany: { data: connections } },
      metrics: { createMany: { data: metrics } },
    },
  });
  return snap;
}

/** Fetch one series, store it if new, and run anomaly detection over it. */
async function syncSeries(
  ctx: Ctx,
  layer: Layer,
  opts: { countryCode?: string; direction?: 'ORIGIN' | 'TARGET' },
): Promise<{ created: boolean; anomalies: Anomaly[] }> {
  // L7 has no direction in Radar, only a location filter: its country series are `L7:location:<cc>`.
  const seriesKey = opts.countryCode
    ? `${layer}:${(opts.direction ?? 'location').toLowerCase()}:${opts.countryCode}`
    : `${layer}:global`;
  const res = await guard(ctx, `timeseries ${seriesKey}`, () =>
    ctx.radar.timeseries(layer, {
      dateRange: SERIES_WINDOW,
      aggInterval: SERIES_INTERVAL,
      location: opts.countryCode,
      direction: opts.direction,
    }),
  );
  if (!res) return { created: false, anomalies: [] };

  const timestamps = res.series.timestamps.map((t) => new Date(t));
  const values = res.series.values;
  const contentHash = hashOf({ t: res.series.timestamps, v: values });
  const exists = await prisma.attackTimeSeries.findUnique({
    where: { seriesKey_contentHash: { seriesKey, contentHash } },
  });
  if (exists) return { created: false, anomalies: [] };

  const normalization = res.meta.normalization ?? 'MIN0_MAX';
  const range = res.meta.dateRange[0];
  await prisma.attackTimeSeries.create({
    data: {
      seriesKey,
      layer,
      countryCode: opts.countryCode ?? null,
      direction: opts.direction ?? null,
      source: ctx.source,
      normalization,
      aggInterval: res.meta.aggInterval ?? SERIES_INTERVAL,
      windowStart: new Date(range.startTime),
      windowEnd: new Date(range.endTime),
      timestamps,
      values,
      contentHash,
    },
  });

  const spikes = detectSpikes(values, {
    window: env.ANOMALY_WINDOW,
    threshold: env.ANOMALY_Z_THRESHOLD,
    minPoints: env.ANOMALY_MIN_POINTS,
  });
  const anomalies: Anomaly[] = [];
  for (const s of spikes) {
    const timestamp = timestamps[s.index];
    const existing = await prisma.anomaly.findUnique({
      where: { seriesKey_timestamp_source: { seriesKey, timestamp, source: ctx.source } },
    });
    if (existing) continue;
    anomalies.push(
      await prisma.anomaly.create({
        data: {
          seriesKey,
          layer,
          countryCode: opts.countryCode ?? null,
          timestamp,
          value: s.value,
          baselineMean: s.mean,
          baselineStd: s.std,
          zScore: s.zScore,
          threshold: env.ANOMALY_Z_THRESHOLD,
          window: env.ANOMALY_WINDOW,
          normalization,
          source: ctx.source,
        },
      }),
    );
  }
  return { created: true, anomalies };
}

/** Countries watched for per-country anomaly detection: latest top L3 targets + countries with alert rules. */
async function watchedCountries(source: DataSource) {
  const latest = await prisma.attackSnapshot.findFirst({
    where: { layer: 'L3', source },
    orderBy: { fetchedAt: 'desc' },
  });
  const top = latest
    ? await prisma.attackMetric.findMany({
        where: { snapshotId: latest.id, kind: 'TOP_TARGET' },
        orderBy: { rank: 'asc' },
        take: env.ANOMALY_COUNTRY_COUNT,
      })
    : [];
  const ruled = await prisma.alertRule.findMany({
    where: { enabled: true, scope: 'COUNTRY', countryCode: { not: null } },
  });
  return [...new Set([...top.map((m) => m.key), ...ruled.map((r) => r.countryCode!)])];
}

/**
 * Keeps storage bounded: snapshots (with their connections and metrics) and sync logs older than
 * RETENTION_DAYS, and every stored series except the newest copy per series and source.
 * Anomalies and alerts are small and kept as history.
 */
/** `db` and `now` exist so the test can run this inside a transaction it rolls back. */
export async function pruneOldData(db: Prisma.TransactionClient = prisma, now = Date.now()) {
  const cutoff = new Date(now - env.RETENTION_DAYS * 86_400_000);
  // The newest snapshot of each layer and source always stays, however old: if syncing stops for longer
  // than the retention period, the dashboard keeps showing the last data instead of going empty.
  const newest = await Promise.all(
    (['L3', 'L7'] as const).flatMap((layer) =>
      (['CLOUDFLARE', 'DEMO'] as const).map((source) =>
        db.attackSnapshot.findFirst({
          where: { layer, source },
          orderBy: { fetchedAt: 'desc' },
          select: { id: true },
        }),
      ),
    ),
  );
  const keep = newest.flatMap((s) => (s ? [s.id] : []));
  const snapshots = await db.attackSnapshot.deleteMany({
    where: { fetchedAt: { lt: cutoff }, id: { notIn: keep } },
  });
  const series = await db.$executeRaw`
    DELETE FROM "AttackTimeSeries" a
    WHERE EXISTS (
      SELECT 1 FROM "AttackTimeSeries" b
      WHERE b."seriesKey" = a."seriesKey" AND b.source = a.source AND b."fetchedAt" > a."fetchedAt"
    )`;
  const logs = await db.synchronizationLog.deleteMany({ where: { startedAt: { lt: cutoff } } });
  return { snapshots: snapshots.count, series, syncLogs: logs.count };
}

/**
 * Raises alerts for recent anomalies not yet checked against the rules, then marks them checked. Reading them
 * from the database instead of this run's memory means a crash between storing and alerting loses nothing:
 * the next sync picks them up. A crash after alerting but before marking repeats them, and the rule cooldown
 * drops the repeat.
 */
export async function alertPendingAnomalies(source: DataSource, now = Date.now()) {
  const pending = await prisma.anomaly.findMany({
    where: { source, alertsCheckedAt: null, timestamp: { gte: new Date(now - ALERTABLE_AGE_MS) } },
    orderBy: { timestamp: 'asc' },
  });
  await alertOnAnomalies(pending);
  await prisma.anomaly.updateMany({
    where: { id: { in: pending.map((a) => a.id) } },
    data: { alertsCheckedAt: new Date(now) },
  });
  return pending.length;
}

export async function runSync() {
  const { state, changed: sourceChanged } = await checkSource();
  const { source } = state;
  const log = await prisma.synchronizationLog.create({ data: { source } });
  const radar = createRadarClient(source);
  const ctx: Ctx = { radar, syncLogId: log.id, source, errors: [] };
  let snapshotsCreated = 0;
  let seriesCreated = 0;
  const anomalies: Anomaly[] = [];

  try {
    // No working token: fetch nothing rather than fail every request (the alert below says why).
    if (state.token !== 'valid') throw new Error(`Cloudflare API token ${state.token}: no data fetched`);
    for (const layer of ['L3', 'L7'] as const) {
      if (await syncLayerSnapshot(ctx, layer)) snapshotsCreated++;
      const r = await syncSeries(ctx, layer, {});
      if (r.created) seriesCreated++;
      anomalies.push(...r.anomalies);
    }
    // Both layers per watched country, so COUNTRY alert rules fire for L7 as well as L3.
    for (const cc of await watchedCountries(source)) {
      for (const r of [
        await syncSeries(ctx, 'L3', { countryCode: cc, direction: 'TARGET' }),
        await syncSeries(ctx, 'L7', { countryCode: cc }),
      ]) {
        if (r.created) seriesCreated++;
        anomalies.push(...r.anomalies);
      }
    }
  } catch (err) {
    ctx.errors.push((err as Error).message);
    logger.error({ err }, 'sync aborted');
  }

  const { requests, failures, totalLatencyMs } = radar.stats;
  const status =
    ctx.errors.length === 0
      ? 'SUCCESS'
      : snapshotsCreated + seriesCreated > 0 || failures < requests
        ? 'PARTIAL'
        : 'FAILED';
  const finished = await prisma.synchronizationLog.update({
    where: { id: log.id },
    data: {
      status,
      finishedAt: new Date(),
      requestCount: requests,
      failedRequests: failures,
      avgLatencyMs: requests ? Math.round(totalLatencyMs / requests) : null,
      snapshotsCreated,
      seriesCreated,
      anomaliesFound: anomalies.length,
      error: ctx.errors.length ? ctx.errors.slice(0, 20).join('\n') : null,
    },
  });

  await pruneOldData()
    .then((removed) => logger.debug({ removed }, 'old data pruned'))
    .catch((err: Error) => logger.warn({ err: err.message }, 'pruning old data failed'));

  await alertPendingAnomalies(source);

  if (status !== 'SUCCESS') {
    await raiseAlert(
      {
        type: 'SYSTEM',
        severity: status === 'FAILED' ? 'HIGH' : 'LOW',
        title:
          status === 'FAILED'
            ? 'Cloudflare Radar synchronization failed'
            : 'Synchronization partially failed',
        message: ctx.errors.slice(0, 3).join(' | '),
        dedupeKey: `system:sync:${status}`,
      },
      60,
    );
  }
  if (state.token !== 'valid') {
    await raiseAlert(
      {
        type: 'SYSTEM',
        severity: 'HIGH',
        title:
          state.token === 'missing'
            ? 'No Cloudflare API token configured, no new data'
            : state.token === 'rejected'
              ? 'Cloudflare API token rejected, no new data'
              : 'Cloudflare Radar unreachable, no new data',
        message: state.detail ?? '',
        dedupeKey: `system:source:${state.token}`,
      },
      60,
    );
  }
  const changed = sourceChanged || snapshotsCreated + seriesCreated > 0;
  await publishEvent({
    type: 'sync:completed',
    payload: { syncId: log.id, changed, sourceChanged, source, status },
  });
  logger.info(
    { status, snapshotsCreated, seriesCreated, anomalies: anomalies.length, requests },
    'sync finished',
  );
  return finished;
}
