/** Picks at most `limit` items spread evenly from first to last, so a long range is thinned rather than cut off. */
export function evenlySpaced<T>(items: T[], limit: number): T[] {
  if (items.length <= limit) return items;
  if (limit === 1) return [items[items.length - 1]];
  return Array.from({ length: limit }, (_, i) => items[Math.round((i * (items.length - 1)) / (limit - 1))]);
}
