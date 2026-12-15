import { lazy, Suspense, useMemo, useState } from 'react';
import { useComparison, useDimensions, useDistribution, useDistributionSeries, usePairs, useRankings, useTimeseries } from '@/api/hooks';
import { ActivityChart } from '@/components/charts/ActivityChart';
import { DistributionBars } from '@/components/charts/DistributionBars';
import { StackedShares } from '@/components/charts/StackedShares';
import { C } from '@/components/charts/theme';
import { CountryName } from '@/components/shared/CountryName';
import { CsvButton } from '@/components/shared/CsvButton';
import { Panel, Stat } from '@/components/shared/Panel';
import { RankList } from '@/components/shared/RankList';
import { Segmented } from '@/components/shared/Segmented';
import { DataNote, LoadingBlock, QueryView, VizLoader } from '@/components/shared/States';
import { LAYER_HEX, TARGET_HEX } from '@/features/viz';
import { useCountryLookup } from '@/hooks/useCountryLookup';
import { useFilters } from '@/stores/filters';
import type { Layer } from '@/types/api';
import { layerLabel, num, pct, prettyKey } from '@/utils/format';

const WorldMap = lazy(() => import('@/components/ui/world-map'));

function ComparisonStat({ layer, range }: { layer: Layer; range: string }) {
  const q = useComparison(layer, range);
  const change = q.data?.changePct;
  return (
    <Stat
      loading={q.isPending}
      tone={change == null ? 'default' : change > 0 ? 'threat' : 'ok'}
      label={`${layerLabel(layer)} · last ${q.data?.period ?? range} vs previous ${q.data?.period ?? range}`}
      value={q.isError ? 'n/a' : change == null ? '—' : `${change > 0 ? '+' : ''}${change.toFixed(1)}%`}
      hint={q.isError ? (q.error as Error).message : q.data ? `mean relative activity ${num(q.data.previousMean)} → ${num(q.data.currentMean)}` : ''}
    />
  );
}

export default function AnalyticsPage() {
  const { layer: globalLayer, range } = useFilters();
  const [layer, setLayer] = useState<Layer>(globalLayer === 'L7' ? 'L7' : 'L3');
  const dims = useDimensions();
  const [dimByLayer, setDim] = useState<Record<Layer, string>>({ L3: 'PROTOCOL', L7: 'HTTP_METHOD' });
  const dimension = dimByLayer[layer];

  const l3 = useTimeseries('L3', range);
  const l7 = useTimeseries('L7', range);
  const dist = useDistribution(layer, dimension, range);
  const distSeries = useDistributionSeries(layer, dimension, range);
  const origins = useRankings(layer, 'origin', range, 20);
  const targets = useRankings(layer, 'target', range, 20);
  const pairs = usePairs(layer, range, 30);
  const { get } = useCountryLookup();

  const geo = useMemo(() => {
    const items = targets.data?.items ?? [];
    const max = Math.max(...items.map((i) => i.value), 0.0001);
    return items.flatMap((i) => {
      const c = get(i.code);
      return c?.lat != null && c.lng != null ? [{ code: i.code, lat: c.lat, lng: c.lng, intensity: i.value / max, color: TARGET_HEX }] : [];
    });
  }, [targets.data, get]);

  const trend = [
    l3.data && { key: 'L3', label: 'Layer 3/4', color: C.l3, points: l3.data.points },
    l7.data && { key: 'L7', label: 'Layer 7 (DDoS)', color: C.l7, points: l7.data.points },
  ].filter(Boolean) as { key: string; label: string; color: string; points: { t: string; v: number }[] }[];

  return (
    <div className="space-y-3 p-3 lg:p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-base font-semibold">Attack analytics</h1>
        <Segmented label="Analytics layer" value={layer} onChange={setLayer} options={[{ value: 'L3', label: 'Layer 3/4' }, { value: 'L7', label: 'Layer 7' }]} />
        <span className="text-[11px] text-muted-foreground">Range {range} · change it in the top bar</span>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <ComparisonStat layer="L3" range={range} />
        <ComparisonStat layer="L7" range={range} />
      </div>

      <Panel
        title="Historical activity · Layer 3/4 vs Layer 7"
        subtitle="Each series is min-max normalized by Cloudflare within its own window: compare timing and shape, not volume."
        actions={
          <CsvButton
            filename={`activity-${range}.csv`}
            rows={() => (l3.data?.points ?? []).map((p, i) => ({ time: p.t, l3_relative: p.v, l7_relative: l7.data?.points[i]?.v ?? '' }))}
          />
        }
      >
        {l3.isPending || l7.isPending ? <LoadingBlock className="h-[260px]" /> : <ActivityChart series={trend} range={range} height={260} area={false} />}
      </Panel>

      <div className="grid gap-3 xl:grid-cols-2">
        <Panel
          title={`${layerLabel(layer)} distribution`}
          subtitle="Share of attacks per category over the whole range"
          actions={
            <>
              <Segmented label="Dimension" value={dimension} onChange={(d) => setDim((s) => ({ ...s, [layer]: d }))} options={(dims.data?.[layer] ?? [dimension]).map((d) => ({ value: d, label: prettyKey(d) }))} />
              <CsvButton filename={`${layer}-${dimension}-${range}.csv`} rows={() => (dist.data?.items ?? []).map((i) => ({ category: i.key, share_pct: i.value }))} />
            </>
          }
        >
          <QueryView query={dist} isEmpty={(d) => d.items.length === 0} loading={<LoadingBlock rows={6} />}>
            {(d) => <DistributionBars items={d.items} color={layer === 'L3' ? C.l3 : C.l7} />}
          </QueryView>
          {layer === 'L7' && dimension === 'MITIGATION_PRODUCT' && (
            <DataNote>This breakdown spans all Layer 7 mitigations (not only DDoS) to show the DDoS share in context.</DataNote>
          )}
          {layer === 'L3' && dimension === 'DURATION' && <DataNote>Attack duration buckets as classified by Cloudflare.</DataNote>}
        </Panel>
        <Panel title={`${prettyKey(dimension)} over time`} subtitle="Groups at each timestamp share one denominator">
          <QueryView query={distSeries} isEmpty={(d) => d.points.length === 0} loading={<LoadingBlock className="h-[240px]" />}>
            {(d) => <StackedShares data={d} range={range} />}
          </QueryView>
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
        <Panel title="Top target countries" actions={<CsvButton filename={`${layer}-targets-${range}.csv`} rows={() => targets.data?.items ?? []} />}>
          <QueryView query={targets} loading={<LoadingBlock rows={10} />}>
            {(d) => <RankList items={d.items} tone="threat" limit={15} />}
          </QueryView>
        </Panel>
        <Panel title="Top observed origin countries" actions={<CsvButton filename={`${layer}-origins-${range}.csv`} rows={() => origins.data?.items ?? []} />}>
          <QueryView query={origins} loading={<LoadingBlock rows={10} />}>
            {(d) => <RankList items={d.items} tone={layer === 'L3' ? 'l3' : 'l7'} limit={15} />}
          </QueryView>
        </Panel>
        <Panel title="Geographical distribution of targets" subtitle="Density ∝ share among the top 20 targets" bodyClassName="p-0">
          <div className="relative aspect-[2/1] w-full">
            <Suspense fallback={<VizLoader label="Loading map…" />}>
              <WorldMap markers={geo} heat paused />
            </Suspense>
          </div>
        </Panel>
      </div>

      <Panel
        title="Origin → target relationships"
        subtitle={`${layerLabel(layer)} top pairs as a share of all mitigated attacks in the range`}
        actions={<CsvButton filename={`${layer}-pairs-${range}.csv`} rows={() => pairs.data?.items ?? []} />}
        bodyClassName="p-0"
      >
        <QueryView query={pairs} loading={<LoadingBlock rows={8} className="p-3" />}>
          {(d) => (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-left text-[11px] text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-3 py-2 font-normal">#</th>
                    <th className="px-3 py-2 font-normal">Observed origin</th>
                    <th className="px-3 py-2 font-normal">Target</th>
                    <th className="px-3 py-2 font-normal">Relation</th>
                    <th className="px-3 py-2 text-right font-normal">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {d.items.map((p, i) => (
                    <tr key={`${p.origin}${p.target}`} className="hover:bg-accent/40">
                      <td className="px-3 py-1.5 font-mono text-muted-foreground">{i + 1}</td>
                      <td className="px-3 py-1.5"><CountryName code={p.origin} /></td>
                      <td className="px-3 py-1.5"><CountryName code={p.target} /></td>
                      <td className="px-3 py-1.5 text-muted-foreground">{p.origin === p.target ? 'domestic' : `${get(p.origin)?.region ?? '?'} → ${get(p.target)?.region ?? '?'}`}</td>
                      <td className="px-3 py-1.5 text-right font-mono tabular">
                        <span className="mr-2 inline-block h-1.5 rounded-full align-middle" style={{ width: `${Math.max(2, (p.value / d.items[0].value) * 80)}px`, background: LAYER_HEX[layer] }} />
                        {pct(p.value, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </QueryView>
      </Panel>
    </div>
  );
}
