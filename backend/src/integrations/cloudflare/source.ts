import { env, hasToken } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { redis } from '../../lib/redis.js';
import { CloudflareRadarTransport, RadarError } from './client.js';

export type DataSource = 'CLOUDFLARE' | 'DEMO';
/** missing: no token · valid: Radar answered · rejected: Cloudflare refused the token · unreachable: network/5xx. */
export type TokenStatus = 'missing' | 'valid' | 'rejected' | 'unreachable' | 'unchecked';
export interface SourceState {
  source: DataSource;
  token: TokenStatus;
  detail: string | null;
  checkedAt: string | null;
}

// Tests share the dev Redis; their own key keeps them from changing a running app's token status.
const KEY = env.NODE_ENV === 'test' ? 'threatorbit:test:source' : 'threatorbit:source';
const MISSING: SourceState = { source: 'CLOUDFLARE', token: 'missing', detail: null, checkedAt: null };

/**
 * The platform only ever serves Cloudflare data. A missing or failing token stops new data from arriving;
 * it never switches to the demo fixtures (those exist only for tests). Shared through Redis so API and
 * worker processes report the same token status.
 */
export async function getSource(): Promise<SourceState> {
  if (!hasToken) return MISSING;
  const raw = await redis.get(KEY).catch(() => null);
  return raw
    ? (JSON.parse(raw) as SourceState)
    : { source: 'CLOUDFLARE', token: 'unchecked', detail: null, checkedAt: null };
}

export const currentSource = async () => (await getSource()).source;

/** Probes the token with one cheap Radar call; `changed` means it started or stopped working. */
export async function checkSource(): Promise<{ state: SourceState; changed: boolean }> {
  const previous = await getSource();
  if (!hasToken) return { state: MISSING, changed: false };
  let state: SourceState;
  try {
    await new CloudflareRadarTransport(env.CLOUDFLARE_API_TOKEN, undefined, 1).get(
      '/attacks/layer3/summary/protocol',
      {
        dateRange: '1d',
      },
    );
    state = { source: 'CLOUDFLARE', token: 'valid', detail: null, checkedAt: new Date().toISOString() };
  } catch (err) {
    const status = err instanceof RadarError ? err.status : undefined;
    // Cloudflare answered and said no (4xx, or 200 with success=false); 429, 5xx and network errors are outages.
    const rejected = status !== undefined && status < 500 && status !== 429;
    state = {
      source: 'CLOUDFLARE',
      token: rejected ? 'rejected' : 'unreachable',
      detail: (err as Error).message.slice(0, 300),
      checkedAt: new Date().toISOString(),
    };
  }
  await redis.set(KEY, JSON.stringify(state));
  const changed = (previous.token === 'valid') !== (state.token === 'valid');
  if (state.token !== 'valid')
    logger.warn({ token: state.token, detail: state.detail }, 'Cloudflare token not working: no new data');
  return { state, changed };
}
