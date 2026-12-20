import { Router } from 'express';
import { z } from 'zod';
import { currentSource } from '../../integrations/cloudflare/source.js';
import { prisma } from '../../lib/prisma.js';
import { asyncHandler, ok, parseQuery } from '../../utils/http.js';
import { countryCode, layerOrAll } from '../../utils/schemas.js';
import { freshness, latestSnapshot, shapeSnapshot } from './attacks.service.js';

export const attacksRouter = Router();

const layersOf = (l: 'L3' | 'L7' | 'ALL') => (l === 'ALL' ? (['L3', 'L7'] as const) : ([l] as const));

attacksRouter.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const { layer } = parseQuery(z.object({ layer: layerOrAll }), req);
    const snaps = await Promise.all(layersOf(layer).map((l) => latestSnapshot(l)));
    const recentAnomalies = await prisma.anomaly.count({
      where: { source: await currentSource(), detectedAt: { gte: new Date(Date.now() - 86_400_000) } },
    });
    ok(res, {
      layers: Object.fromEntries(snaps.filter((s) => s !== null).map((s) => [s.layer, shapeSnapshot(s)])),
      recentAnomalies,
      freshness: await freshness(),
    });
  }),
);

attacksRouter.get(
  '/connections',
  asyncHandler(async (req, res) => {
    const q = parseQuery(
      z.object({
        layer: layerOrAll,
        country: countryCode.optional(),
        snapshotId: z.string().optional(),
        limit: z.coerce.number().int().min(1).max(200).default(50),
      }),
      req,
    );
    const snapshotIds = q.snapshotId
      ? [q.snapshotId]
      : (await Promise.all(layersOf(q.layer).map((l) => latestSnapshot(l)))).flatMap((s) =>
          s ? [s.id] : [],
        );
    const source = await currentSource();
    // Each layer's shares are out of its own total, so they can't be ranked against each other:
    // with both layers, each gets its own half of the limit.
    const perSnapshot = Math.ceil(q.limit / Math.max(1, snapshotIds.length));
    const rows = (
      await Promise.all(
        snapshotIds.map((snapshotId) =>
          prisma.attackConnection.findMany({
            where: {
              snapshotId,
              snapshot: { source },
              ...(q.country ? { OR: [{ originCode: q.country }, { targetCode: q.country }] } : {}),
            },
            include: {
              snapshot: { select: { layer: true, source: true, normalization: true } },
              origin: true,
              target: true,
            },
            orderBy: { value: 'desc' },
            take: perSnapshot,
          }),
        ),
      )
    )
      .flat()
      .slice(0, q.limit); // an odd limit rounds each half up
    ok(
      res,
      rows.map((r) => ({
        layer: r.snapshot.layer,
        source: r.snapshot.source,
        value: r.value,
        normalization: r.snapshot.normalization,
        origin: { code: r.origin.code, name: r.origin.name, lat: r.origin.lat, lng: r.origin.lng },
        target: { code: r.target.code, name: r.target.name, lat: r.target.lat, lng: r.target.lng },
      })),
    );
  }),
);
