import { Router } from 'express';
import { z } from 'zod';
import { currentSource } from '../../integrations/cloudflare/source.js';
import { prisma } from '../../lib/prisma.js';
import { asyncHandler, HttpError, ok, parseQuery } from '../../utils/http.js';
import { countryCode, dateRangeSchema } from '../../utils/schemas.js';
import { getDistribution, getPairs, getTimeseries } from '../analytics/analytics.service.js';

export const countriesRouter = Router();

countriesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    ok(res, await prisma.country.findMany({ orderBy: { name: 'asc' } }));
  }),
);

/**
 * Country intelligence. Incoming/outgoing L3 activity uses Radar's documented `direction` parameter.
 * Layer 7 has no direction parameter, so L7 data is reported as "location-filtered" only.
 * Origin = where Cloudflare observed the attack traffic come from; this is not attacker identity.
 */
countriesRouter.get(
  '/:code/intelligence',
  asyncHandler(async (req, res) => {
    const parsed = countryCode.safeParse(req.params.code);
    if (!parsed.success) throw new HttpError(400, 'Country code must be two letters (ISO 3166-1 alpha-2)');
    const code = parsed.data;
    const { range } = parseQuery(z.object({ range: dateRangeSchema }), req);
    const country = await prisma.country.findUnique({ where: { code } });
    if (!country) throw new HttpError(404, `Unknown country ${code}`);

    const settle = async <T>(p: Promise<T>) => {
      try {
        return { data: await p, error: null };
      } catch (e) {
        return { data: null, error: (e as Error).message };
      }
    };
    const [incoming, outgoing, l7, protocolsIn, pairsL3, pairsL7] = await Promise.all([
      settle(getTimeseries('L3', range, code, 'TARGET')),
      settle(getTimeseries('L3', range, code, 'ORIGIN')),
      settle(getTimeseries('L7', range, code)),
      settle(getDistribution('L3', 'PROTOCOL', range, code, 'TARGET')),
      settle(getPairs('L3', range, 50, code)),
      settle(getPairs('L7', range, 50, code)),
    ]);
    const pairs = [
      ...(pairsL3.data?.items.map((p) => ({ ...p, layer: 'L3' })) ?? []),
      ...(pairsL7.data?.items.map((p) => ({ ...p, layer: 'L7' })) ?? []),
    ];

    const [anomalies, storedConnections] = await Promise.all([
      prisma.anomaly.findMany({
        where: { countryCode: code, source: await currentSource() },
        orderBy: { timestamp: 'desc' },
        take: 50,
      }),
      prisma.attackConnection.findMany({
        where: {
          OR: [{ originCode: code }, { targetCode: code }],
          snapshot: { source: await currentSource() },
        },
        orderBy: { snapshot: { fetchedAt: 'desc' } },
        take: 100,
        include: { snapshot: { select: { layer: true, fetchedAt: true } } },
      }),
    ]);

    ok(res, {
      country,
      range,
      incomingL3: incoming,
      outgoingL3: outgoing,
      l7Location: l7,
      protocolsIncoming: protocolsIn,
      topOrigins: pairs
        .filter((p) => p.target === code && p.origin !== code)
        .sort((a, b) => b.value - a.value),
      topDestinations: pairs
        .filter((p) => p.origin === code && p.target !== code)
        .sort((a, b) => b.value - a.value),
      domestic: pairs.filter((p) => p.origin === code && p.target === code),
      anomalies,
      recentConnections: storedConnections.map((c) => ({
        layer: c.snapshot.layer,
        observedAt: c.snapshot.fetchedAt,
        origin: c.originCode,
        target: c.targetCode,
        value: c.value,
      })),
    });
  }),
);
