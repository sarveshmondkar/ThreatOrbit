import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { currentSource } from '../../integrations/cloudflare/source.js';
import { prisma } from '../../lib/prisma.js';
import { asyncHandler, HttpError, ok, pageMeta, paginationSchema, parseQuery } from '../../utils/http.js';
import { countryCode, isoDate, layerSchema } from '../../utils/schemas.js';
import { rollingZScores } from './detector.js';

export const anomaliesRouter = Router();

anomaliesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = parseQuery(
      paginationSchema.extend({
        layer: layerSchema.optional(),
        country: countryCode.optional(),
        from: isoDate.optional(),
        to: isoDate.optional(),
      }),
      req,
    );
    const where = {
      source: await currentSource(),
      ...(q.layer ? { layer: q.layer } : {}),
      ...(q.country ? { countryCode: q.country } : {}),
      timestamp: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) },
    };
    const [total, items] = await Promise.all([
      prisma.anomaly.count({ where }),
      prisma.anomaly.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    ok(res, items, pageMeta(q.page, q.pageSize, total));
  }),
);

anomaliesRouter.get('/config', (_req, res) =>
  ok(res, {
    method: 'rolling-zscore',
    window: env.ANOMALY_WINDOW,
    threshold: env.ANOMALY_Z_THRESHOLD,
    minPoints: env.ANOMALY_MIN_POINTS,
  }),
);

anomaliesRouter.get(
  '/series-keys',
  asyncHandler(async (_req, res) => {
    const rows = await prisma.attackTimeSeries.findMany({
      where: { source: await currentSource() },
      distinct: ['seriesKey'],
      select: { seriesKey: true },
      orderBy: { seriesKey: 'asc' },
    });
    ok(
      res,
      rows.map((r) => r.seriesKey),
    );
  }),
);

/** Latest stored series with its rolling baseline band and z-scores, for the anomaly chart. */
anomaliesRouter.get(
  '/series',
  asyncHandler(async (req, res) => {
    const q = parseQuery(
      z.object({
        key: z.string().regex(/^L[37]:(global|target|origin):?[A-Z]{0,2}$/),
        window: z.coerce.number().int().min(4).max(168).default(env.ANOMALY_WINDOW),
        threshold: z.coerce.number().positive().max(20).default(env.ANOMALY_Z_THRESHOLD),
      }),
      req,
    );
    const s = await prisma.attackTimeSeries.findFirst({
      where: { seriesKey: q.key, source: await currentSource() },
      orderBy: { fetchedAt: 'desc' },
    });
    if (!s) throw new HttpError(404, 'No stored series for that key yet');
    const evals = new Map(
      rollingZScores(s.values, {
        window: q.window,
        threshold: q.threshold,
        minPoints: env.ANOMALY_MIN_POINTS,
      }).map((e) => [e.index, e]),
    );
    ok(res, {
      seriesKey: s.seriesKey,
      source: s.source,
      normalization: s.normalization,
      aggInterval: s.aggInterval,
      fetchedAt: s.fetchedAt,
      window: q.window,
      threshold: q.threshold,
      points: s.timestamps.map((t, i) => {
        const e = evals.get(i);
        return {
          t,
          v: s.values[i],
          mean: e?.mean ?? null,
          upper: e ? e.mean + q.threshold * e.std : null,
          z: e?.zScore ?? null,
          anomalous: e ? e.zScore >= q.threshold : false,
        };
      }),
    });
  }),
);
