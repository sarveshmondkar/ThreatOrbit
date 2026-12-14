export const C = {
  l3: 'var(--l3)',
  l7: 'var(--l7)',
  threat: 'var(--threat)',
  ok: 'var(--ok)',
  grid: 'oklch(1 0 0 / 6%)',
  axis: 'oklch(0.68 0.02 250)',
  palette: ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'oklch(0.72 0.08 250)', 'oklch(0.6 0.05 250)', 'oklch(0.5 0.03 250)'],
};

export const axisProps = {
  stroke: C.axis,
  fontSize: 10,
  tickLine: false,
  axisLine: false,
  fontFamily: 'Geist Mono Variable, monospace',
} as const;

export const tooltipStyle = {
  contentStyle: {
    background: 'var(--popover)',
    border: '1px solid var(--border)',
    borderRadius: 6,
    fontSize: 11,
    padding: '6px 8px',
  },
  labelStyle: { color: 'var(--muted-foreground)', marginBottom: 2 },
  itemStyle: { padding: 0 },
} as const;
