export interface DetectorOptions {
  /** Trailing points used as the baseline for each evaluated point. */
  window: number;
  /** z-score at or above which a point is anomalous. Only increases are flagged. */
  threshold: number;
  /** Minimum baseline points before any point is evaluated (insufficient history -> no verdict). */
  minPoints: number;
  /** Floor for the standard deviation, as a fraction of the baseline mean, to avoid div-by-zero blowups. */
  minRelativeStd?: number;
}

export interface Evaluation {
  index: number;
  value: number;
  mean: number;
  std: number;
  zScore: number;
}

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const stddev = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length);
};

/**
 * Rolling z-score: each point is compared against the moving average and rolling standard deviation of
 * the `window` points that precede it (the point itself is excluded so a spike cannot mask itself).
 *
 * Zero variance: if the baseline is perfectly flat we use a std floor (minRelativeStd * mean, or an
 * absolute 1e-6 when the mean is 0). A flat-zero baseline followed by a non-zero point is therefore a
 * large but finite score rather than Infinity/NaN.
 */
export function rollingZScores(values: number[], o: DetectorOptions): Evaluation[] {
  const out: Evaluation[] = [];
  const minRel = o.minRelativeStd ?? 0.05;
  for (let i = 0; i < values.length; i++) {
    const base = values.slice(Math.max(0, i - o.window), i);
    if (base.length < o.minPoints) continue;
    const m = mean(base);
    const s = Math.max(stddev(base), Math.abs(m) * minRel, 1e-6);
    out.push({ index: i, value: values[i], mean: m, std: s, zScore: (values[i] - m) / s });
  }
  return out;
}

export const detectSpikes = (values: number[], o: DetectorOptions) =>
  rollingZScores(values, o).filter((e) => Number.isFinite(e.zScore) && e.zScore >= o.threshold);

/** Severity is our own classification of how far past the rule threshold a z-score is. */
export function severityFor(z: number, threshold: number): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
  if (z >= threshold * 2) return 'CRITICAL';
  if (z >= threshold * 1.5) return 'HIGH';
  if (z >= threshold * 1.2) return 'MEDIUM';
  return 'LOW';
}
