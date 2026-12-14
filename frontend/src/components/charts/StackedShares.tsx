import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DistributionSeries } from '@/types/api';
import { dateTime, prettyKey, shortTick } from '@/utils/format';
import { axisProps, C, tooltipStyle } from './theme';

/** Share of each group over time. Groups at one timestamp sum to ~100% (same denominator). */
export function StackedShares({ data, range, height = 240 }: { data: DistributionSeries; range: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data.points} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="t" tickFormatter={(t) => shortTick(t, range)} minTickGap={40} {...axisProps} />
        <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} width={44} {...axisProps} />
        <Tooltip {...tooltipStyle} labelFormatter={(t) => dateTime(String(t))} formatter={(v, n) => [`${Number(v).toFixed(1)}%`, prettyKey(String(n))]} />
        <Legend iconType="square" wrapperStyle={{ fontSize: 10 }} formatter={(v) => prettyKey(String(v))} />
        {data.keys.map((k, i) => (
          <Area key={k} dataKey={k} stackId="1" type="monotone" stroke={C.palette[i % C.palette.length]} fill={C.palette[i % C.palette.length]} fillOpacity={0.35} strokeWidth={1} isAnimationActive={false} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}
