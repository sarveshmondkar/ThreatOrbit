import { useMemo } from 'react';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dateTime, shortTick } from '@/utils/format';
import { axisProps, C, tooltipStyle } from './theme';

export interface Series {
  key: string;
  label: string;
  color: string;
  points: { t: string; v: number }[];
}

/**
 * Overlays normalized series on a shared time axis. Every series is MIN0_MAX normalized by Cloudflare
 * within its own window (0-100), so overlays compare shape/timing, not magnitude.
 */
export function ActivityChart({ series, range, height = 220, area = true }: { series: Series[]; range: string; height?: number; area?: boolean }) {
  const data = useMemo(() => {
    const rows = new Map<string, Record<string, number | string>>();
    for (const s of series) for (const p of s.points) (rows.get(p.t) ?? rows.set(p.t, { t: p.t }).get(p.t)!)[s.key] = p.v;
    return [...rows.values()].sort((a, b) => String(a.t).localeCompare(String(b.t)));
  }, [series]);

  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.25} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="t" tickFormatter={(t) => shortTick(t, range)} minTickGap={40} {...axisProps} />
        <YAxis domain={[0, 100]} width={44} {...axisProps} />
        <Tooltip {...tooltipStyle} labelFormatter={(t) => dateTime(String(t))} formatter={(v) => [Number(v).toFixed(1), undefined]} />
        {series.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 11 }} />}
        {series.map((s) =>
          area ? (
            <Area key={s.key} dataKey={s.key} name={s.label} type="monotone" stroke={s.color} strokeWidth={1.5} fill={`url(#g-${s.key})`} dot={false} isAnimationActive={false} connectNulls />
          ) : (
            <Line key={s.key} dataKey={s.key} name={s.label} type="monotone" stroke={s.color} strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls />
          ),
        )}
      </ComposedChart>
    </ResponsiveContainer>
  );
}
