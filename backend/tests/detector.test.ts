import { describe, expect, it } from 'vitest';
import { detectSpikes, rollingZScores, severityFor } from '../src/modules/anomalies/detector.js';

const opts = { window: 10, threshold: 3, minPoints: 5 };

describe('rolling z-score detector', () => {
  it('flags a clear spike and nothing else', () => {
    const values = [10, 11, 9, 10, 12, 10, 11, 9, 10, 11, 60, 10];
    const spikes = detectSpikes(values, opts);
    expect(spikes.map((s) => s.index)).toEqual([10]);
    expect(spikes[0].mean).toBeCloseTo(10.3, 1);
  });

  it('returns no verdict when history is insufficient', () => {
    expect(rollingZScores([1, 2, 3, 100], opts)).toEqual([]);
  });

  it('handles zero variance without Infinity/NaN', () => {
    const flat = [0, 0, 0, 0, 0, 0, 5];
    const evals = rollingZScores(flat, opts);
    expect(evals.every((e) => Number.isFinite(e.zScore))).toBe(true);
    expect(detectSpikes(flat, opts)).toHaveLength(1);
    // A flat non-zero baseline with no change is not anomalous.
    expect(detectSpikes([5, 5, 5, 5, 5, 5, 5], opts)).toHaveLength(0);
  });

  it('does not flag drops', () => {
    expect(detectSpikes([50, 52, 49, 51, 50, 50, 0], opts)).toHaveLength(0);
  });

  it('excludes the evaluated point from its own baseline', () => {
    const e = rollingZScores([1, 1, 1, 1, 1, 100], { ...opts, minPoints: 5 });
    expect(e[0].mean).toBe(1);
  });

  it('maps z-scores to severities relative to threshold', () => {
    expect(severityFor(3, 3)).toBe('LOW');
    expect(severityFor(3.7, 3)).toBe('MEDIUM');
    expect(severityFor(4.6, 3)).toBe('HIGH');
    expect(severityFor(6, 3)).toBe('CRITICAL');
  });
});
