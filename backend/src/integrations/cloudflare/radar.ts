import { env } from '../../config/env.js';
import {
  CloudflareRadarTransport,
  fetchValidated,
  newStats,
  type RadarParams,
  type RadarTransport,
  type RequestStats,
} from './client.js';
import { DemoRadarTransport } from './demo.js';
import type { DataSource } from './source.js';
import {
  summaryResultSchema,
  timeseriesGroupsResultSchema,
  timeseriesResultSchema,
  topResultSchema,
} from './schemas.js';

export type LayerCode = 'L3' | 'L7';
export type Direction = 'ORIGIN' | 'TARGET';

export const L3_DIMENSIONS = ['PROTOCOL', 'VECTOR', 'DURATION', 'BITRATE', 'IP_VERSION'] as const;
export const L7_DIMENSIONS = ['HTTP_METHOD', 'HTTP_VERSION', 'IP_VERSION', 'MITIGATION_PRODUCT'] as const;
export const DIMENSIONS: Record<LayerCode, readonly string[]> = { L3: L3_DIMENSIONS, L7: L7_DIMENSIONS };

const segment = (l: LayerCode) => (l === 'L3' ? 'layer3' : 'layer7');

/**
 * Layer 7 "attacks" in Radar covers every mitigated request (WAF, bot management, ...).
 * We pin mitigationProduct=DDOS so L7 numbers are DDoS-specific, except when the dimension
 * itself is the mitigation product (that breakdown is shown as context, labelled as such).
 */
const l7Filter = (layer: LayerCode, dimension?: string): RadarParams =>
  layer === 'L7' && dimension !== 'MITIGATION_PRODUCT' ? { mitigationProduct: 'DDOS' } : {};

export interface WindowParams {
  dateRange?: string;
  dateStart?: string;
  dateEnd?: string;
}

export class RadarClient {
  constructor(
    private transport: RadarTransport,
    public readonly stats: RequestStats,
  ) {}

  topAttacks(layer: LayerCode, p: WindowParams & { limit?: number; location?: string }) {
    return fetchValidated(
      this.transport,
      `attacks/${segment(layer)}/top/attacks`,
      {
        ...p,
        limit: p.limit ?? 50,
        normalization: 'PERCENTAGE',
        ...l7Filter(layer),
      },
      topResultSchema,
    );
  }

  topLocations(layer: LayerCode, dir: 'origin' | 'target', p: WindowParams & { limit?: number }) {
    return fetchValidated(
      this.transport,
      `attacks/${segment(layer)}/top/locations/${dir}`,
      {
        ...p,
        limit: p.limit ?? 20,
        ...l7Filter(layer),
      },
      topResultSchema,
    );
  }

  summary(
    layer: LayerCode,
    dimension: string,
    p: WindowParams & { location?: string; direction?: Direction },
  ) {
    // `direction` is only defined for Layer 3.
    const params: RadarParams = {
      ...p,
      ...l7Filter(layer, dimension),
      direction: layer === 'L3' ? p.direction : undefined,
    };
    return fetchValidated(
      this.transport,
      `attacks/${segment(layer)}/summary/${dimension}`,
      params,
      summaryResultSchema,
    );
  }

  async timeseries(
    layer: LayerCode,
    p: WindowParams & { aggInterval?: string; location?: string; direction?: Direction },
  ) {
    const params: RadarParams = {
      ...p,
      normalization: 'MIN0_MAX',
      ...l7Filter(layer),
      direction: layer === 'L3' ? p.direction : undefined,
    };
    const r = await fetchValidated(
      this.transport,
      `attacks/${segment(layer)}/timeseries`,
      params,
      timeseriesResultSchema,
    );
    return { ...r, series: { ...r.series, values: toPercentScale(r.series.values) } };
  }

  timeseriesGroups(layer: LayerCode, dimension: string, p: WindowParams & { aggInterval?: string }) {
    return fetchValidated(
      this.transport,
      `attacks/${segment(layer)}/timeseries_groups/${dimension}`,
      {
        ...p,
        normalization: 'PERCENTAGE',
        ...l7Filter(layer, dimension),
      },
      timeseriesGroupsResultSchema,
    );
  }
}

/**
 * Live Radar returns MIN0_MAX series as 0-1, the demo fixtures as 0-100. Charts, alerts and CSVs all
 * assume 0-100, so a series whose peak is at most 1 is scaled up (MIN0_MAX peaks at exactly 1 or 100).
 */
export function toPercentScale(values: number[]): number[] {
  return Math.max(0, ...values) <= 1 ? values.map((v) => Math.round(v * 1e6) / 1e4) : values;
}

/** A fresh client per sync/request so request statistics are scoped to that unit of work. */
export function createRadarClient(source: DataSource) {
  const stats = newStats();
  const t: RadarTransport =
    source === 'DEMO'
      ? new DemoRadarTransport()
      : new CloudflareRadarTransport(env.CLOUDFLARE_API_TOKEN, stats);
  return new RadarClient(t, stats);
}
