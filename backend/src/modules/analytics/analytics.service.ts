import {
  createRadarClient,
  type Direction,
  type LayerCode,
  type RadarClient,
} from '../../integrations/cloudflare/radar.js';
import { currentSource } from '../../integrations/cloudflare/source.js';
import { RadarError } from '../../integrations/cloudflare/client.js';
import { cached, redis } from '../../lib/redis.js';
import { HttpError } from '../../utils/http.js';
import { mean } from '../anomalies/detector.js';

// Historical analytics are served from Radar through a shared Redis cache: one upstream call per
// (query, TTL) for all users. TTL follows Radar's 15-minute aggregation granularity.
const TTL = 15 * 60;

/** Radar picks the interval from the range unless told; we pin it so long ranges stay chartable. */
export const intervalFor = (range: string) => {
  const days = range.endsWith('w') ? +range.slice(0, -1) * 7 : +range.slice(0, -1);
  return days <= 1 ? '15m' : days <= 14 ? '1h' : days <= 120 ? '1d' : '1w';
};

/**
 * Upstream budget shared by every API process: at most this many uncached Radar calls per minute from user
 * queries, so visitors can't use up the token's Cloudflare quota and stall the sync. Cache hits are free.
 */
export const UPSTREAM_PER_MINUTE = 120;
export const budgetKey = (now = Date.now()) => `threatorbit:radar:budget:${Math.floor(now / 60_000)}`;

async function spendUpstreamBudget() {
  const key = budgetKey();
  // Redis down means no cache and no budget: refuse instead of sending every request to Cloudflare.
  const used = await redis.incr(key).catch(() => {
    throw new HttpError(503, 'Analytics temporarily unavailable: try again in a minute');
  });
  if (used === 1) void redis.expire(key, 120).catch(() => undefined);
  if (used > UPSTREAM_PER_MINUTE)
    throw new HttpError(503, 'Too many new analytics queries right now: try again in a minute');
}

// shortcut: shared per API process only; with several API replicas each may fill a key once.
const inflight = new Map<string, Promise<unknown>>();

async function radarCall<T>(key: string, fn: (radar: RadarClient) => Promise<T>) {
  const source = await currentSource();
  const cacheKey = `threatorbit:radar:${source}:${key}`;
  try {
    // Identical requests that arrive together share one cache fill (one Cloudflare call, one budget unit).
    let pending = inflight.get(cacheKey) as Promise<T> | undefined;
    if (!pending) {
      pending = cached(cacheKey, TTL, async () => {
        await spendUpstreamBudget();
        return fn(createRadarClient(source));
      }).finally(() => inflight.delete(cacheKey));
      inflight.set(cacheKey, pending);
    }
    return await pending;
  } catch (err) {
    if (err instanceof RadarError)
      throw new HttpError(502, `Upstream Cloudflare Radar error: ${err.message}`);
    throw err;
  }
}

export const getTimeseries = (layer: LayerCode, range: string, location?: string, direction?: Direction) =>
  radarCall(`ts:${layer}:${range}:${location ?? '*'}:${direction ?? '*'}`, async (radar) => {
    const r = await radar.timeseries(layer, {
      dateRange: range,
      aggInterval: intervalFor(range),
      location,
      direction,
    });
    return {
      layer,
      range,
      normalization: r.meta.normalization ?? 'MIN0_MAX',
      aggInterval: r.meta.aggInterval ?? intervalFor(range),
      lastUpdated: r.meta.lastUpdated ?? null,
      points: r.series.timestamps.map((t, i) => ({ t, v: r.series.values[i] })),
    };
  });

export const getDistribution = (
  layer: LayerCode,
  dimension: string,
  range: string,
  location?: string,
  direction?: Direction,
) =>
  radarCall(`sum:${layer}:${dimension}:${range}:${location ?? '*'}:${direction ?? '*'}`, async (radar) => {
    const r = await radar.summary(layer, dimension, { dateRange: range, location, direction });
    return {
      layer,
      dimension,
      range,
      unit: 'percent',
      lastUpdated: r.meta.lastUpdated ?? null,
      items: Object.entries(r.summary_0)
        .map(([key, value]) => ({ key, value }))
        .sort((a, b) => b.value - a.value),
    };
  });

export const getDistributionSeries = (layer: LayerCode, dimension: string, range: string) =>
  radarCall(`tsg:${layer}:${dimension}:${range}`, async (radar) => {
    const r = await radar.timeseriesGroups(layer, dimension, {
      dateRange: range,
      aggInterval: intervalFor(range),
    });
    const { timestamps, ...groups } = r.serie_0 as { timestamps: string[] } & Record<string, unknown>;
    const keys = Object.keys(groups).filter((k) => Array.isArray(groups[k]));
    return {
      layer,
      dimension,
      range,
      unit: 'percent',
      keys,
      points: timestamps.map((t, i) => ({
        t,
        ...Object.fromEntries(keys.map((k) => [k, Number((groups[k] as string[])[i])])),
      })),
    };
  });

export const getRankings = (layer: LayerCode, dir: 'origin' | 'target', range: string, limit: number) =>
  radarCall(`rank:${layer}:${dir}:${range}:${limit}`, async (radar) => {
    const r = await radar.topLocations(layer, dir, { dateRange: range, limit });
    return {
      layer,
      direction: dir,
      range,
      unit: 'percent',
      items: r.top_0.map((i, idx) => ({
        code: (dir === 'origin' ? i.originCountryAlpha2 : i.targetCountryAlpha2) ?? '??',
        name: (dir === 'origin' ? i.originCountryName : i.targetCountryName) ?? '',
        value: i.value,
        rank: i.rank ?? idx + 1,
      })),
    };
  });

export const getPairs = (layer: LayerCode, range: string, limit: number, location?: string) =>
  radarCall(`pairs:${layer}:${range}:${limit}:${location ?? '*'}`, async (radar) => {
    const r = await radar.topAttacks(layer, { dateRange: range, limit, location });
    return {
      layer,
      range,
      unit: 'percent',
      items: r.top_0
        .filter((i) => i.originCountryAlpha2 && i.targetCountryAlpha2)
        .map((i) => ({
          origin: i.originCountryAlpha2!,
          originName: i.originCountryName ?? '',
          target: i.targetCountryAlpha2!,
          targetName: i.targetCountryName ?? '',
          value: i.value,
        })),
    };
  });

/**
 * Period-over-period: fetch 2x the range as ONE series (single normalization scale), then compare the
 * mean of the latest half with the previous half. Radar allows at most 364d / 52w, so for longer
 * doubles the chosen range itself is split in half (52w -> last 26w vs previous 26w).
 * Output is a change in relative activity, not counts.
 */
export async function getPeriodComparison(layer: LayerCode, range: string) {
  const n = +range.slice(0, -1);
  const unit = range.slice(-1);
  const fits = unit === 'd' ? n * 2 <= 364 : n * 2 <= 52;
  const ts = await getTimeseries(layer, fits ? `${n * 2}${unit}` : range);
  const half = Math.floor(ts.points.length / 2);
  const prev = ts.points.slice(0, half).map((p) => p.v);
  const curr = ts.points.slice(half).map((p) => p.v);
  const pm = prev.length ? mean(prev) : 0;
  const cm = curr.length ? mean(curr) : 0;
  return {
    layer,
    range,
    /** Length of each compared period. */
    period: fits ? range : `${n / 2}${unit}`,
    normalization: ts.normalization,
    previousMean: pm,
    currentMean: cm,
    changePct: pm > 0 ? ((cm - pm) / pm) * 100 : null,
    points: ts.points,
  };
}
