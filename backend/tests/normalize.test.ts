import { describe, expect, it } from 'vitest';
import { toConnections, toDistribution, toLocationMetrics } from '../src/jobs/normalize.js';
import {
  summaryResultSchema,
  timeseriesResultSchema,
  topResultSchema,
} from '../src/integrations/cloudflare/schemas.js';

const meta = {
  dateRange: [{ startTime: '2026-01-01T00:00:00Z', endTime: '2026-01-02T00:00:00Z' }],
  normalization: 'PERCENTAGE',
};

describe('response validation', () => {
  it('coerces string values and keeps unknown fields', () => {
    const r = topResultSchema.parse({
      meta,
      top_0: [{ originCountryAlpha2: 'US', value: '12.5', extra: 1 }],
    });
    expect(r.top_0[0].value).toBe(12.5);
  });
  it('rejects non-numeric values', () => {
    expect(topResultSchema.safeParse({ meta, top_0: [{ value: 'abc' }] }).success).toBe(false);
  });
  it('parses timeseries with any series key and checks lengths', () => {
    const ok = timeseriesResultSchema.parse({
      meta,
      serie_0: { timestamps: ['2026-01-01T00:00:00Z'], values: ['3'] },
    });
    expect(ok.series.values).toEqual([3]);
    const named = timeseriesResultSchema.parse({ meta, main: { timestamps: ['a'], values: ['1'] } });
    expect(named.series.values).toEqual([1]);
    expect(
      timeseriesResultSchema.safeParse({ meta, serie_0: { timestamps: ['a', 'b'], values: ['1'] } }).success,
    ).toBe(false);
  });
  it('parses summaries', () => {
    expect(summaryResultSchema.parse({ meta, summary_0: { UDP: '60', TCP: '40' } }).summary_0.UDP).toBe(60);
  });
});

describe('normalization', () => {
  it('drops pairs without a valid target and duplicate pairs', () => {
    const rows = toConnections([
      { originCountryAlpha2: 'US', targetCountryAlpha2: 'DE', value: 5 },
      { originCountryAlpha2: 'US', targetCountryAlpha2: 'DE', value: 4 },
      { originCountryAlpha2: 'CN', value: 3 },
      { originCountryAlpha2: 'XX1', targetCountryAlpha2: 'DE', value: 1 },
    ]);
    expect(rows).toEqual([{ originCode: 'US', targetCode: 'DE', value: 5 }]);
  });
  it('ranks locations, falling back to list order', () => {
    const m = toLocationMetrics(
      [
        { targetCountryAlpha2: 'US', value: 9 },
        { targetCountryAlpha2: 'BR', value: 3, rank: 2 },
      ],
      'target',
    );
    expect(m.map((x) => [x.key, x.rank, x.kind])).toEqual([
      ['US', 1, 'TOP_TARGET'],
      ['BR', 2, 'TOP_TARGET'],
    ]);
  });
  it('sorts distributions descending', () => {
    expect(toDistribution('PROTOCOL', { TCP: 30, UDP: 70 }).map((d) => d.key)).toEqual(['UDP', 'TCP']);
  });
});
