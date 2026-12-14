import { Router } from 'express';
import { z } from 'zod';
import { currentSource } from '../../integrations/cloudflare/source.js';
import { prisma } from '../../lib/prisma.js';
import { asyncHandler, HttpError, ok, pageMeta, paginationSchema, parseQuery } from '../../utils/http.js';
import { evenlySpaced } from '../../utils/sample.js';
import { isoDate, layerSchema } from '../../utils/schemas.js';
import { shapeSnapshot } from '../attacks/attacks.service.js';

export const snapshotsRouter = Router();

const range = z.object({ layer: layerSchema.optional(), from: isoDate.optional(), to: isoDate.optional() });
const where = async (q: z.infer<typeof range>) => ({
  source: await currentSource(),
  ...(q.layer ? { layer: q.layer } : {}),
  fetchedAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) },
});

snapshotsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = parseQuery(range.extend(paginationSchema.shape), req);
    const [total, items] = await Promise.all([
      prisma.attackSnapshot.count({ where: await where(q) }),
      prisma.attackSnapshot.findMany({
        where: await where(q),
        orderBy: { fetchedAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { _count: { select: { connections: true, metrics: true } } },
      }),
    ]);
    ok(res, items, pageMeta(q.page, q.pageSize, total));
  }),
);

/**
 * Replay frames: stored snapshots in chronological order, each with its connections. When the range holds
 * more than `limit` snapshots, evenly spaced ones are returned so playback still covers the whole range.
 */
snapshotsRouter.get(
  '/timeline',
  asyncHandler(async (req, res) => {
    const q = parseQuery(range.extend({ limit: z.coerce.number().int().min(1).max(500).default(200) }), req);
    const all = await prisma.attackSnapshot.findMany({
      where: await where(q),
      orderBy: { fetchedAt: 'asc' },
      select: { id: true },
    });
    const ids = evenlySpaced(all, q.limit).map((s) => s.id);
    const frames = await prisma.attackSnapshot.findMany({
      where: { id: { in: ids } },
      orderBy: { fetchedAt: 'asc' },
      include: {
        connections: { orderBy: { value: 'desc' }, take: 40 },
        metrics: { where: { kind: { in: ['TOP_ORIGIN', 'TOP_TARGET'] } }, orderBy: { rank: 'asc' } },
      },
    });
    ok(res, frames.map(shapeSnapshot), { total: all.length, shown: frames.length });
  }),
);

snapshotsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const s = await prisma.attackSnapshot.findFirst({
      where: { id: String(req.params.id), source: await currentSource() },
      include: { connections: { orderBy: { value: 'desc' } }, metrics: { orderBy: { rank: 'asc' } } },
    });
    if (!s) throw new HttpError(404, 'Snapshot not found');
    ok(res, shapeSnapshot(s));
  }),
);
