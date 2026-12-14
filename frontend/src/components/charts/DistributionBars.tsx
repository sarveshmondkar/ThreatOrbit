import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { prettyKey } from '@/utils/format';
import { axisProps, C, tooltipStyle } from './theme';

/** Horizontal percentage bars for one distribution (shares of a single total; safe to compare). */
export function DistributionBars({ items, color = C.l3, height }: { items: { key: string; value: number }[]; color?: string; height?: number }) {
  const data = items.map((i) => ({ ...i, label: prettyKey(i.key) }));
  return (
    <ResponsiveContainer width="100%" height={height ?? Math.max(120, data.length * 26 + 20)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={C.grid} horizontal={false} />
        <XAxis type="number" domain={[0, 'dataMax']} tickFormatter={(v) => `${v}%`} {...axisProps} />
        <YAxis type="category" dataKey="label" width={120} interval={0} {...axisProps} />
        <Tooltip {...tooltipStyle} cursor={{ fill: 'oklch(1 0 0 / 4%)' }} formatter={(v) => [`${Number(v).toFixed(2)}%`, 'share']} />
        <Bar dataKey="value" radius={[0, 2, 2, 0]} isAnimationActive={false} barSize={14}>
          {data.map((d, i) => (
            <Cell key={d.key} fill={color} fillOpacity={1 - Math.min(i * 0.08, 0.6)} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
