import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { currentSource } from '../../integrations/cloudflare/source.js';
import { prisma } from '../../lib/prisma.js';
import {
  asyncHandler,
  HttpError,
  ok,
  pageMeta,
  paginationSchema,
  parseBody,
  parseQuery,
} from '../../utils/http.js';
import { countryCode, layerSchema } from '../../utils/schemas.js';

export const alertsRouter = Router();
export const alertRulesRouter = Router();

/** Anomaly alerts belong to their anomaly's data source; system alerts (no anomaly) always show. */
const sourceFilter = async () => ({
  OR: [{ anomalyId: null }, { anomaly: { is: { source: await currentSource() } } }],
});

const severity = z.enum(['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);

alertsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = parseQuery(
      paginationSchema.extend({
        read: z.enum(['true', 'false']).optional(),
        severity: severity.optional(),
        type: z.enum(['ANOMALY', 'SYSTEM']).optional(),
      }),
      req,
    );
    const where = {
      ...(await sourceFilter()),
      ...(q.read ? { read: q.read === 'true' } : {}),
      ...(q.severity ? { severity: q.severity } : {}),
      ...(q.type ? { type: q.type } : {}),
    };
    const [total, items, unread] = await Promise.all([
      prisma.alert.count({ where }),
      prisma.alert.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.alert.count({ where: { read: false, ...(await sourceFilter()) } }),
    ]);
    ok(res, items, { ...pageMeta(q.page, q.pageSize, total), unread });
  }),
);

alertsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { read } = parseBody(z.object({ read: z.boolean() }), req);
    const r = await prisma.alert.updateMany({ where: { id: String(req.params.id) }, data: { read } });
    if (!r.count) throw new HttpError(404, 'Alert not found');
    ok(res, { id: req.params.id, read });
  }),
);

alertsRouter.post(
  '/read-all',
  asyncHandler(async (_req, res) => {
    const r = await prisma.alert.updateMany({
      where: { read: false, ...(await sourceFilter()) },
      data: { read: true },
    });
    ok(res, { updated: r.count });
  }),
);

const ruleBody = z
  .object({
    name: z.string().trim().min(1).max(100),
    scope: z.enum(['GLOBAL', 'COUNTRY']),
    layer: layerSchema.nullable().default(null),
    countryCode: countryCode.nullable().default(null),
    // Spikes below the detector's threshold are never stored, so a lower rule threshold could never fire.
    zThreshold: z
      .number()
      .min(
        env.ANOMALY_Z_THRESHOLD,
        `must be at least ${env.ANOMALY_Z_THRESHOLD}, the detection threshold (ANOMALY_Z_THRESHOLD)`,
      )
      .max(20)
      .default(env.ANOMALY_Z_THRESHOLD),
    cooldownMinutes: z.number().int().min(1).max(10080).default(60),
    enabled: z.boolean().default(true),
  })
  .refine((r) => r.scope === 'COUNTRY' || r.countryCode === null, {
    message: 'countryCode is not allowed for GLOBAL scope (COUNTRY scope with null = any watched country)',
    path: ['countryCode'],
  });

alertRulesRouter.get(
  '/',
  asyncHandler(async (_req, res) =>
    ok(res, await prisma.alertRule.findMany({ orderBy: { createdAt: 'asc' } })),
  ),
);

alertRulesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = parseBody(ruleBody, req);
    res.status(201);
    ok(res, await prisma.alertRule.create({ data }));
  }),
);

alertRulesRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const data = parseBody(ruleBody, req);
    const r = await prisma.alertRule.updateMany({ where: { id: String(req.params.id) }, data });
    if (!r.count) throw new HttpError(404, 'Rule not found');
    ok(res, await prisma.alertRule.findUnique({ where: { id: String(req.params.id) } }));
  }),
);

alertRulesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const r = await prisma.alertRule.deleteMany({ where: { id: String(req.params.id) } });
    if (!r.count) throw new HttpError(404, 'Rule not found');
    ok(res, { deleted: true });
  }),
);
