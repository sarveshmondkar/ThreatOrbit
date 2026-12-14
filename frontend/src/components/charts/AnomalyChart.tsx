import { CartesianGrid, ComposedChart, Line, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { AnomalySeries } from '@/types/api';
import { dateTime, shortTick } from '@/utils/format';
import { axisProps, C, tooltipStyle } from './theme';

/** Series with rolling mean and mean + k·σ threshold band; anomalous points marked in red. */
export function AnomalyChart({ data, height = 280 }: { data: AnomalySeries; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data.points} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="t" tickFormatter={(t) => shortTick(t, '7d')} minTickGap={40} {...axisProps} />
        <YAxis width={44} {...axisProps} />
        <YAxis yAxisId="z" hide />
        <Tooltip
          {...tooltipStyle}
          labelFormatter={(t) => dateTime(String(t))}
          formatter={(v, n) => [v == null ? '—' : Number(v).toFixed(2), n]}
        />
        <Line dataKey="v" name="activity" stroke={C.l3} strokeWidth={1.5} dot={false} isAnimationActive={false} />
        <Line dataKey="mean" name="rolling mean" stroke={C.axis} strokeDasharray="3 3" strokeWidth={1} dot={false} isAnimationActive={false} />
        <Line dataKey="upper" name={`mean + ${data.threshold}σ`} stroke={C.l7} strokeWidth={1} strokeOpacity={0.7} dot={false} isAnimationActive={false} />
        {/* z-score on a hidden axis so it appears in the tooltip without distorting the value scale */}
        <Line yAxisId="z" dataKey="z" name="z-score" stroke="transparent" dot={false} legendType="none" isAnimationActive={false} />
        {data.points
          .filter((p) => p.anomalous)
          .map((p) => (
            <ReferenceDot key={p.t} x={p.t} y={p.v} r={4} fill={C.threat} stroke="none" />
          ))}
      </ComposedChart>
    </ResponsiveContainer>
  );
}
