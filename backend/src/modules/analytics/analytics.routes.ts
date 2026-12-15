import { Router } from 'express';
import { z } from 'zod';
import { COUNTRY_BY_CODE } from '../../constants/countries.js';
import { DIMENSIONS } from '../../integrations/cloudflare/radar.js';
import { asyncHandler, HttpError, ok, parseQuery } from '../../utils/http.js';
import { countryCode, dateRangeSchema, layerSchema } from '../../utils/schemas.js';
import * as svc from './analytics.service.js';

export const analyticsRouter = Router();

// Known countries only: every unknown code would otherwise be a fresh, uncached Cloudflare call.
const location = countryCode.refine((c) => COUNTRY_BY_CODE.has(c), 'Unknown country code').optional();
const base = z.object({ layer: layerSchema.default('L3'), range: dateRangeSchema });
const dimQuery = base.extend({ dimension: z.string().toUpperCase() });
const checkDim = (layer: 'L3' | 'L7', d: string) => {
  if (!DIMENSIONS[layer].includes(d))
    throw new HttpError(400, `dimension must be one of ${DIMENSIONS[layer].join(', ')}`);
};

analyticsRouter.get('/dimensions', (_req, res) => ok(res, DIMENSIONS));

analyticsRouter.get(
  '/timeseries',
  asyncHandler(async (req, res) => {
    const q = parseQuery(base.extend({ location, direction: z.enum(['ORIGIN', 'TARGET']).optional() }), req);
    ok(res, await svc.getTimeseries(q.layer, q.range, q.location, q.direction));
  }),
);

analyticsRouter.get(
  '/distribution',
  asyncHandler(async (req, res) => {
    const q = parseQuery(dimQuery, req);
    checkDim(q.layer, q.dimension);
    ok(res, await svc.getDistribution(q.layer, q.dimension, q.range));
  }),
);

analyticsRouter.get(
  '/distribution-series',
  asyncHandler(async (req, res) => {
    const q = parseQuery(dimQuery, req);
    checkDim(q.layer, q.dimension);
    ok(res, await svc.getDistributionSeries(q.layer, q.dimension, q.range));
  }),
);

analyticsRouter.get(
  '/rankings',
  asyncHandler(async (req, res) => {
    const q = parseQuery(
      base.extend({
        direction: z.enum(['origin', 'target']).default('target'),
        limit: z.coerce.number().int().min(1).max(50).default(20),
      }),
      req,
    );
    ok(res, await svc.getRankings(q.layer, q.direction, q.range, q.limit));
  }),
);

analyticsRouter.get(
  '/pairs',
  asyncHandler(async (req, res) => {
    const q = parseQuery(
      base.extend({
        limit: z.coerce.number().int().min(1).max(100).default(25),
        location,
      }),
      req,
    );
    ok(res, await svc.getPairs(q.layer, q.range, q.limit, q.location));
  }),
);

analyticsRouter.get(
  '/comparison',
  asyncHandler(async (req, res) => {
    const q = parseQuery(base, req);
    ok(res, await svc.getPeriodComparison(q.layer, q.range));
  }),
);
