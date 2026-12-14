import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.js';
import type { RadarParams, RadarTransport } from './client.js';

// DEMO transport: serves bundled synthetic fixtures (fixtures/demo) shaped like Radar responses so the
// whole pipeline runs without a token. Everything it produces is stored with source = DEMO.
const dir = fileURLToPath(new URL('../../../fixtures/demo/', import.meta.url));
const load = (name: string) => JSON.parse(readFileSync(`${dir}${name}.json`, 'utf8'));
type Item = { originCountryAlpha2?: string; targetCountryAlpha2?: string };

const HOUR = 3600_000;
const codeShift = (code?: string) => (code ? code.charCodeAt(0) * 7 + code.charCodeAt(1) : 0);

function nowMeta(meta: Record<string, unknown>) {
  const end = new Date(Math.floor(Date.now() / (15 * 60_000)) * 15 * 60_000);
  return {
    ...meta,
    lastUpdated: end.toISOString(),
    dateRange: [{ startTime: new Date(end.getTime() - 24 * HOUR).toISOString(), endTime: end.toISOString() }],
  };
}

function series(layer: string, location?: string) {
  const f = load(`${layer}.timeseries`);
  const values: string[] = f.serie_0.values;
  const shift = codeShift(location) % values.length;
  const rotated = shift ? [...values.slice(shift), ...values.slice(0, shift)] : values;
  const end = Math.floor(Date.now() / HOUR) * HOUR;
  const timestamps = rotated.map((_, i) => new Date(end - (rotated.length - 1 - i) * HOUR).toISOString());
  return { meta: nowMeta(f.meta), serie_0: { timestamps, values: rotated } };
}

export class DemoRadarTransport implements RadarTransport {
  async get(path: string, params: RadarParams): Promise<unknown> {
    const [, layer, ...rest] = path.split('/');
    const kind = rest.join('.');
    const location = params.location as string | undefined;
    const limit = Number(params.limit ?? 5);

    if (kind === 'top.attacks') {
      const f = load(`${layer}.top.attacks`);
      const slot = Math.floor(Date.now() / (env.SYNC_INTERVAL_MINUTES * 60_000)) % f.variants.length;
      const items: Item[] = f.variants[slot];
      const filtered = location
        ? items.filter((i) => i.originCountryAlpha2 === location || i.targetCountryAlpha2 === location)
        : items;
      return { meta: nowMeta(f.meta), top_0: filtered.slice(0, limit) };
    }
    if (kind.startsWith('top.locations')) {
      const f = load(`${layer}.${kind}`);
      return { meta: nowMeta(f.meta), top_0: f.top_0.slice(0, limit) };
    }
    if (kind === 'timeseries') return series(layer, location);
    if (kind.startsWith('summary.')) {
      const f = load(`${layer}.${kind}`);
      return { meta: nowMeta(f.meta), summary_0: f.summary_0 };
    }
    if (kind.startsWith('timeseries_groups.')) {
      const dim = kind.split('.')[1];
      const summary: Record<string, string> = load(`${layer}.summary.${dim}`).summary_0;
      const { meta, serie_0 } = series(layer, location);
      // Vary each group over time, then renormalize so shares at every timestamp sum to 100.
      const keys = Object.keys(summary);
      const raw = serie_0.timestamps.map((_, i) =>
        keys.map((k, gi) => Number(summary[k]) * (1 + 0.15 * Math.sin(i / 6 + gi))),
      );
      const groups = Object.fromEntries(
        keys.map((k, gi) => [
          k,
          raw.map((row) => ((row[gi] / row.reduce((a, b) => a + b, 0)) * 100).toFixed(4)),
        ]),
      );
      return {
        meta: { ...meta, normalization: 'PERCENTAGE' },
        serie_0: { timestamps: serie_0.timestamps, ...groups },
      };
    }
    throw new Error(`demo fixture not available for ${path}`);
  }
}
