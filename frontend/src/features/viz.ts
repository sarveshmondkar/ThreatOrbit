import type { Layer } from '@/types/api';

export const LAYER_HEX: Record<Layer, string> = { L3: '#4fc3e8', L7: '#f2b544' };
export const TARGET_HEX = '#f0605a';

/** Minimal connection shape shared by live data, country views and replay frames. */
export interface Link {
  layer: Layer;
  origin: { code: string; lat: number | null; lng: number | null };
  target: { code: string; lat: number | null; lng: number | null };
  value: number;
}

export interface CountryActivity {
  code: string;
  lat: number;
  lng: number;
  /** Largest single connection share touching this country (shares are never summed across pairs). */
  peak: number;
  isTarget: boolean;
  isOrigin: boolean;
  layer: Layer;
}

export const hasCoords = (l: Link) => l.origin.lat != null && l.origin.lng != null && l.target.lat != null && l.target.lng != null;

/** Per-country activity for markers, normalized within each layer's own list (layers are not comparable). */
export function countryActivity(links: Link[]): CountryActivity[] {
  const maxByLayer: Record<string, number> = {};
  for (const l of links) maxByLayer[l.layer] = Math.max(maxByLayer[l.layer] ?? 0, l.value);
  const map = new Map<string, CountryActivity>();
  for (const l of links) {
    if (!hasCoords(l)) continue;
    const rel = l.value / (maxByLayer[l.layer] || 1);
    for (const [end, role] of [
      [l.origin, 'origin'],
      [l.target, 'target'],
    ] as const) {
      const cur = map.get(end.code) ?? { code: end.code, lat: end.lat!, lng: end.lng!, peak: 0, isTarget: false, isOrigin: false, layer: l.layer };
      cur.peak = Math.max(cur.peak, rel);
      if (role === 'target') cur.isTarget = true;
      else cur.isOrigin = true;
      map.set(end.code, cur);
    }
  }
  return [...map.values()];
}

export const relativeStrength = (links: Link[]) => {
  const maxByLayer: Record<string, number> = {};
  for (const l of links) maxByLayer[l.layer] = Math.max(maxByLayer[l.layer] ?? 0, l.value);
  return (l: Link) => l.value / (maxByLayer[l.layer] || 1);
};

export function linksForCountry(links: Link[], code: string) {
  return {
    incoming: links.filter((l) => l.target.code === code && l.origin.code !== code).sort((a, b) => b.value - a.value),
    outgoing: links.filter((l) => l.origin.code === code && l.target.code !== code).sort((a, b) => b.value - a.value),
  };
}
