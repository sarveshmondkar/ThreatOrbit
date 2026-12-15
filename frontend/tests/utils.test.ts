import { describe, expect, it } from 'vitest';
import { countryActivity, linksForCountry, relativeStrength, type Link } from '../src/features/viz';
import { toCsv } from '../src/utils/csv';
import { pct, prettyKey, shortTick } from '../src/utils/format';

const at = (code: string, lat = 1, lng = 1) => ({ code, lat, lng });
const links: Link[] = [
  { layer: 'L3', origin: at('US'), target: at('DE'), value: 10 },
  { layer: 'L3', origin: at('CN'), target: at('DE'), value: 5 },
  { layer: 'L7', origin: at('US'), target: at('BR'), value: 2 },
];

describe('viz helpers', () => {
  it('normalizes strength within each layer, never across layers', () => {
    const s = relativeStrength(links);
    expect(s(links[0])).toBe(1);
    expect(s(links[1])).toBe(0.5);
    expect(s(links[2])).toBe(1); // strongest L7 pair
  });

  it('uses the peak share per country, not a sum', () => {
    const de = countryActivity(links).find((c) => c.code === 'DE')!;
    expect(de.peak).toBe(1);
    expect(de.isTarget).toBe(true);
    expect(de.isOrigin).toBe(false);
  });

  it('skips links without coordinates', () => {
    expect(countryActivity([{ ...links[0], origin: { code: 'XX', lat: null, lng: null } }])).toEqual([]);
  });

  it('splits incoming and outgoing for a country', () => {
    const { incoming, outgoing } = linksForCountry(links, 'US');
    expect(incoming).toHaveLength(0);
    expect(outgoing.map((l) => l.target.code)).toEqual(['DE', 'BR']);
  });
});

describe('csv', () => {
  it('quotes and neutralises formula injection', () => {
    expect(toCsv([{ a: 'x,y', b: '=SUM(A1)', c: 'say "hi"' }])).toBe('a,b,c\n"x,y",\'=SUM(A1),"say ""hi"""');
  });
  it('handles empty input', () => expect(toCsv([])).toBe(''));
});

describe('format', () => {
  it('formats percentages and missing values', () => {
    expect(pct(12.345)).toBe('12.3%');
    expect(pct(null)).toBe('—');
  });
  it('prettifies Radar bucket keys', () => {
    expect(prettyKey('_10_MINS_TO_20_MINS')).toBe('10 mins to 20 mins');
    expect(prettyKey('TCP')).toBe('TCP');
  });
  it('gives two hourly ticks on the same day different 7d labels', () => {
    expect(shortTick('2026-12-08T03:00:00Z', '7d')).not.toBe(shortTick('2026-12-08T15:00:00Z', '7d'));
  });
});
