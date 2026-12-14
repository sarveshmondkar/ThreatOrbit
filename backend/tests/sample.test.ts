import { describe, expect, it } from 'vitest';
import { evenlySpaced } from '../src/utils/sample.js';

describe('evenlySpaced', () => {
  const items = Array.from({ length: 1000 }, (_, i) => i);

  it('keeps everything when under the limit', () => {
    expect(evenlySpaced([1, 2, 3], 5)).toEqual([1, 2, 3]);
  });

  it('spans the whole range, first and last included, without duplicates', () => {
    const out = evenlySpaced(items, 300);
    expect(out).toHaveLength(300);
    expect(out[0]).toBe(0);
    expect(out.at(-1)).toBe(999);
    expect(new Set(out).size).toBe(300);
  });

  it('returns the newest item for a limit of 1', () => {
    expect(evenlySpaced(items, 1)).toEqual([999]);
  });
});
