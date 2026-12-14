import { Router } from 'express';
import { env } from '../config/env.js';
import { getSource } from '../integrations/cloudflare/source.js';
import { adminTokenStatus } from '../middlewares/admin.js';
import { asyncHandler, ok } from '../utils/http.js';

export const metaRouter = Router();

metaRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const s = await getSource();
    ok(res, {
      mode: s.source === 'DEMO' ? 'DEMO' : 'LIVE',
      token: s.token,
      adminToken: adminTokenStatus(),
      syncIntervalMinutes: env.SYNC_INTERVAL_MINUTES,
      attribution: {
        text: 'Data: Cloudflare Radar (radar.cloudflare.com), licensed CC BY-NC 4.0',
        source: 'https://radar.cloudflare.com/',
        license: 'https://creativecommons.org/licenses/by-nc/4.0/',
      },
      notes: [
        'Values are shares (percentages) or min-max normalized activity as published by Cloudflare Radar, not attack counts.',
        'Attack origin is where Cloudflare observed traffic come from; it does not identify the attacker.',
        'Country positions are approximate geographic centers.',
      ],
    });
  }),
);
