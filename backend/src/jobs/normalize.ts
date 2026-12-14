import type { TopItem } from '../integrations/cloudflare/schemas.js';

const ISO2 = /^[A-Z]{2}$/;
export const isCountryCode = (c: unknown): c is string => typeof c === 'string' && ISO2.test(c);

export interface ConnectionRow {
  originCode: string;
  targetCode: string;
  value: number;
}
export interface MetricRow {
  kind: 'TOP_ORIGIN' | 'TOP_TARGET' | 'DISTRIBUTION';
  dimension: string;
  key: string;
  value: number;
  rank: number | null;
}

/** Origin->target pairs. Items without a valid target (possible on L3 per the API reference) are dropped. */
export function toConnections(items: TopItem[]): ConnectionRow[] {
  const seen = new Set<string>();
  const rows: ConnectionRow[] = [];
  for (const i of items) {
    if (!isCountryCode(i.originCountryAlpha2) || !isCountryCode(i.targetCountryAlpha2)) continue;
    const k = i.originCountryAlpha2 + i.targetCountryAlpha2;
    if (seen.has(k) || !(i.value >= 0)) continue;
    seen.add(k);
    rows.push({ originCode: i.originCountryAlpha2, targetCode: i.targetCountryAlpha2, value: i.value });
  }
  return rows;
}

export function toLocationMetrics(items: TopItem[], dir: 'origin' | 'target'): MetricRow[] {
  return items.flatMap((i, idx) => {
    const code = dir === 'origin' ? i.originCountryAlpha2 : i.targetCountryAlpha2;
    if (!isCountryCode(code)) return [];
    return [
      {
        kind: dir === 'origin' ? 'TOP_ORIGIN' : 'TOP_TARGET',
        dimension: 'location',
        key: code,
        value: i.value,
        rank: i.rank ?? idx + 1,
      } as MetricRow,
    ];
  });
}

export const toDistribution = (dimension: string, summary: Record<string, number>): MetricRow[] =>
  Object.entries(summary)
    .sort((a, b) => b[1] - a[1])
    .map(([key, value], idx) => ({ kind: 'DISTRIBUTION', dimension, key, value, rank: idx + 1 }));

export const countryNamesFrom = (items: TopItem[]) => {
  const names = new Map<string, string>();
  for (const i of items) {
    if (isCountryCode(i.originCountryAlpha2))
      names.set(i.originCountryAlpha2, i.originCountryName ?? i.originCountryAlpha2);
    if (isCountryCode(i.targetCountryAlpha2))
      names.set(i.targetCountryAlpha2, i.targetCountryName ?? i.targetCountryAlpha2);
  }
  return names;
};
