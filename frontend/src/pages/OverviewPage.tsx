import { lazy, Suspense, useMemo } from 'react';
import { Link } from 'react-router';
import { useAlerts, useAnomalies, useConnections, useHealth, useOverview, useTimeseries } from '@/api/hooks';
import { ActivityChart } from '@/components/charts/ActivityChart';
import { DistributionBars } from '@/components/charts/DistributionBars';
import { C } from '@/components/charts/theme';
import { LayerBadge, SeverityBadge } from '@/components/shared/Badges';
import { CountryName } from '@/components/shared/CountryName';
import { VizLegend } from '@/components/shared/Legend';
import { Panel, Stat } from '@/components/shared/Panel';
import { RankList } from '@/components/shared/RankList';
import { DataNote, EmptyState, LoadingBlock, QueryView, VizLoader } from '@/components/shared/States';
import { useCountryLookup } from '@/hooks/useCountryLookup';
import { useFilters, useViz } from '@/stores/filters';
import type { Layer, Snapshot } from '@/types/api';
import { ago, dateTime, layerLabel, pct } from '@/utils/format';

const ThreatGlobe = lazy(() => import('@/components/globe/ThreatGlobe'));

function topOf(s?: Snapshot, kind: 'topTargets' | 'topOrigins' = 'topTargets') {
  return s?.[kind][0];
}

export default function OverviewPage() {
  const { layer, range, country, setCountry } = useFilters();
  const viz = useViz();
  const overview = useOverview(layer);
  const conns = useConnections(layer, viz.arcLimit);
  const l3 = useTimeseries('L3', range);
  const l7 = useTimeseries('L7', range);
  const anomalies = useAnomalies({ page: 1 });
  const alerts = useAlerts({ page: 1, pageSize: 6 });
  const health = useHealth();
  const { name } = useCountryLookup();

  const layers = overview.data?.layers ?? {};
  const shown = (Object.keys(layers) as Layer[]).filter((l) => layer === 'ALL' || l === layer);
  const series = useMemo(
    () =>
      [
        layer !== 'L7' && l3.data && { key: 'L3', label: 'Layer 3/4', color: C.l3, points: l3.data.points },
        layer !== 'L3' && l7.data && { key: 'L7', label: 'Layer 7 (DDoS)', color: C.l7, points: l7.data.points },
      ].filter(Boolean) as { key: string; label: string; color: string; points: { t: string; v: number }[] }[],
    [layer, l3.data, l7.data],
  );

  return (
    <div className="space-y-3 p-3 lg:p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h1 className="text-base font-semibold">Global DDoS overview</h1>
        <span className="text-[11px] text-muted-foreground">
          {shown.map((l) => `${layerLabel(l)} window ${dateTime(layers[l]?.window.start)} – ${dateTime(layers[l]?.window.end)}`).join(' · ')}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">
        {(['L3', 'L7'] as const).map((l) => {
          const s = layers[l];
          const t = topOf(s);
          const o = topOf(s, 'topOrigins');
          return [
            <Stat
              key={`${l}t`}
              tone={l === 'L3' ? 'l3' : 'l7'}
              label={`${layerLabel(l)} · top target`}
              loading={overview.isPending}
              value={t ? name(t.code) : '—'}
              hint={t ? `${pct(t.value)} of ${l} attacks` : 'no snapshot yet'}
            />,
            <Stat
              key={`${l}o`}
              tone={l === 'L3' ? 'l3' : 'l7'}
              label={`${layerLabel(l)} · top observed origin`}
              loading={overview.isPending}
              value={o ? name(o.code) : '—'}
              hint={o ? `${pct(o.value)} of ${l} attacks` : '—'}
            />,
          ];
        })}
        <Stat label="Anomalies (24h)" loading={overview.isPending} tone={overview.data?.recentAnomalies ? 'threat' : 'default'} value={overview.data?.recentAnomalies ?? '—'} hint="rolling z-score detections" />
        <Stat
          label="Data freshness"
          loading={overview.isPending}
          tone={overview.data?.freshness.stale ? 'l7' : 'ok'}
          value={overview.data ? (overview.data.freshness.stale ? 'Stale' : 'Fresh') : '—'}
          hint={`checked ${ago(overview.data?.freshness.lastCheckedAt)}`}
        />
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel
          title="Threat globe"
          subtitle="Top origin → target pairs from the latest snapshot"
          actions={<Link to="/globe" className="text-[11px] text-primary hover:underline">Open full view</Link>}
          bodyClassName="p-0"
        >
          <div className="relative h-[460px]">
            <QueryView
              query={conns}
              isEmpty={(d) => d.length === 0}
              empty={<EmptyState title="No snapshot yet" className="h-full">The first synchronization has not completed.</EmptyState>}
              loading={<VizLoader label="Loading connections…" />}
            >
              {(d) => (
                <Suspense fallback={<VizLoader label="Loading globe…" />}>
                  <ThreatGlobe links={d} selected={country} onSelect={setCountry} paused={viz.paused} speed={viz.speed} autoRotate={viz.autoRotate} />
                </Suspense>
              )}
            </QueryView>
          </div>
          <div className="border-t px-3 py-2">
            <VizLegend />
          </div>
        </Panel>

        <Panel title="Most active connections" subtitle="Share of the layer's mitigated attacks in the window" bodyClassName="p-0">
          <QueryView query={conns} isEmpty={(d) => d.length === 0} empty={<EmptyState title="No snapshot yet">The first synchronization has not completed.</EmptyState>} loading={<LoadingBlock rows={10} className="p-3" />}>
            {(d) => (
              <ol className="max-h-[500px] divide-y overflow-y-auto">
                {d.slice(0, 20).map((c) => (
                  <li key={`${c.layer}${c.origin.code}${c.target.code}`} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                    <LayerBadge layer={c.layer} />
                    <span className="min-w-0 flex-1 truncate">
                      <CountryName code={c.origin.code} /> <span className="text-muted-foreground">→</span> <CountryName code={c.target.code} />
                    </span>
                    <span className="font-mono tabular">{pct(c.value, 2)}</span>
                  </li>
                ))}
              </ol>
            )}
          </QueryView>
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
        <Panel title="Attack activity trend" subtitle={`Min-max normalized per layer (0–100), ${range}. Compare shape, not magnitude.`} className="xl:col-span-2">
          {l3.isPending || l7.isPending ? <LoadingBlock className="h-[220px]" /> : series.length ? <ActivityChart series={series} range={range} /> : <EmptyState title="Series unavailable" />}
        </Panel>
        <Panel title="Protocol distribution" subtitle="Layer 3/4, share of attacks (latest snapshot)">
          {overview.isPending ? (
            <LoadingBlock rows={4} />
          ) : layers.L3?.distributions.PROTOCOL ? (
            <DistributionBars items={layers.L3.distributions.PROTOCOL} />
          ) : (
            <EmptyState title="No protocol data" />
          )}
        </Panel>
        <Panel title="Most targeted countries" subtitle={layer === 'L7' ? 'Layer 7' : 'Layer 3/4'}>
          {overview.isPending ? <LoadingBlock rows={8} /> : <RankList items={(layer === 'L7' ? layers.L7 : layers.L3)?.topTargets ?? []} tone="threat" />}
        </Panel>
        <Panel title="Top observed origins" subtitle="Where traffic was observed from — not attacker identity">
          {overview.isPending ? (
            <LoadingBlock rows={8} />
          ) : (
            <RankList items={(layer === 'L7' ? layers.L7 : layers.L3)?.topOrigins ?? []} tone={layer === 'L7' ? 'l7' : 'l3'} />
          )}
        </Panel>
        <Panel title="Detected anomalies" actions={<Link to="/anomalies" className="text-[11px] text-primary hover:underline">All</Link>} bodyClassName="p-0">
          <QueryView query={anomalies} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No anomalies detected" />} loading={<LoadingBlock rows={6} className="p-3" />}>
            {(d) => (
              <ul className="divide-y">
                {d.data.slice(0, 7).map((a) => (
                  <li key={a.id} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                    <LayerBadge layer={a.layer} />
                    <span className="flex-1 truncate">{a.countryCode ? <CountryName code={a.countryCode} /> : 'Global'}</span>
                    <span className="font-mono text-threat tabular">z {a.zScore.toFixed(1)}</span>
                    <span className="w-20 text-right font-mono text-[10px] text-muted-foreground">{ago(a.timestamp)}</span>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </Panel>
        <Panel title="Recent alerts" actions={<Link to="/alerts" className="text-[11px] text-primary hover:underline">Alert center</Link>} bodyClassName="p-0">
          <QueryView query={alerts} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No alerts" />} loading={<LoadingBlock rows={5} className="p-3" />}>
            {(d) => (
              <ul className="divide-y">
                {d.data.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                    <SeverityBadge severity={a.severity} />
                    <span className="flex-1 truncate">{a.title}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">{ago(a.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </Panel>
        <Panel title="Synchronization" className="xl:col-span-2" actions={<Link to="/health" className="text-[11px] text-primary hover:underline">System health</Link>}>
          {health.data ? (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
              <dt className="text-muted-foreground">Mode</dt>
              <dd className="font-mono">{health.data.mode}</dd>
              <dt className="text-muted-foreground">Last sync</dt>
              <dd className="font-mono">{health.data.sync.last?.status ?? '—'} · {ago(health.data.sync.last?.startedAt)}</dd>
              <dt className="text-muted-foreground">Next sync</dt>
              <dd className="font-mono">{ago(health.data.sync.nextAt)}</dd>
              <dt className="text-muted-foreground">Upstream updated</dt>
              <dd className="font-mono">{dateTime(layers.L3?.upstreamUpdatedAt)}</dd>
              <dt className="text-muted-foreground">Snapshot stored</dt>
              <dd className="font-mono">{dateTime(layers.L3?.fetchedAt)}</dd>
            </dl>
          ) : (
            <LoadingBlock rows={4} />
          )}
          <div className="mt-3">
            <DataNote>Snapshots are stored only when upstream content changes; the trend series is refreshed each sync.</DataNote>
          </div>
        </Panel>
      </div>
    </div>
  );
}
