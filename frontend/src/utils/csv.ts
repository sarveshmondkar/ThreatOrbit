const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  // Quote when needed and neutralise spreadsheet formula injection.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n');
}

export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

type Point = { t: string; v: number };

/** One row per timestamp, so an L3 point is never paired with an L7 point from another time. */
export function activityCsvRows(l3: Point[], l7: Point[]) {
  const rows = new Map<string, { time: string; l3_relative: number | ''; l7_relative: number | '' }>();
  const row = (t: string) => rows.get(t) ?? rows.set(t, { time: t, l3_relative: '', l7_relative: '' }).get(t)!;
  for (const p of l3) row(p.t).l3_relative = p.v;
  for (const p of l7) row(p.t).l7_relative = p.v;
  return [...rows.values()].sort((a, b) => a.time.localeCompare(b.time));
}
