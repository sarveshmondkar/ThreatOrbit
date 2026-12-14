import { lazy, Suspense, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useCountryIntel, useOverview } from '@/api/hooks';
import { ActivityChart } from '@/components/charts/ActivityChart';
import { DistributionBars } from '@/components/charts/DistributionBars';
import { C } from '@/components/charts/theme';
import { DemoBadge, LayerBadge } from '@/components/shared/Badges';
import { CountryName } from '@/components/shared/CountryName';
import { CountrySearch } from '@/components/shared/CountrySearch';
import { CsvButton } from '@/components/shared/CsvButton';
import { Panel, Stat } from '@/components/shared/Panel';
import { RankList } from '@/components/shared/RankList';
import { DataNote, EmptyState, ErrorState, LoadingBlock } from '@/components/shared/States';
import type { Link } from '@/features/viz';
import { useCountryLookup } from '@/hooks/useCountryLookup';
import { useFilters } from '@/stores/filters';
import type { Pair, Settled, Timeseries } from '@/types/api';
import { ago, dateTime, pct } from '@/utils/format';

const ThreatMap = lazy(() => import('@/components/map/ThreatMap'));

function SeriesPanel({ title, subtitle, s, color, range }: { title: string; subtitle: string; s: Settled<Timeseries>; color: string; range: string }) {
  return (
    <Panel title={title} subtitle={subtitle}>
      {s.error ? (
        <ErrorState error={new Error(s.error)} />
      ) : s.data?.points.length ? (
        <ActivityChart series={[{ key: 'v', label: title, color, points: s.data.points }]} range={range} height={180} />
      ) : (
        <EmptyState title="No data for this country and range" />
      )}
    </Panel>
  );
}

function PairList({ items, side }: { items: Pair[]; side: 'origin' | 'target' }) {
  if (!items.length) return <EmptyState title="None observed in the top pairs" />;
  return (
    <ul className="divide-y">
      {items.slice(0, 12).map((p) => (
        <li key={`${p.layer}${p.origin}${p.target}`} className="flex items-center gap-2 py-1.5 text-xs">
          <LayerBadge layer={p.layer ?? null} />
          <span className="min-w-0 flex-1 truncate"><CountryName code={side === 'origin' ? p.origin : p.target} /></span>
          <span className="font-mono tabular">{pct(p.value, 2)}</span>
        </li>
      ))}
    </ul>
  );
}

function CountryPicker() {
  const navigate = useNavigate();
  const overview = useOverview('L3');
  const top = overview.data?.layers.L3?.topTargets ?? [];
  return (
    <div className="mx-auto max-w-xl space-y-3 p-6">
      <h1 className="text-base font-semibold">Country intelligence</h1>
      <CountrySearch onSelect={(c) => navigate(`/countries/${c}`)} placeholder="Search a country by name or ISO code…" />
      <Panel title="Most targeted right now (Layer 3/4)">
        {top.length ? <RankList items={top} tone="threat" /> : <EmptyState title="No snapshot yet" />}
      </Panel>
    </div>
  );
}

export default function CountryPage() {
  const { code } = useParams();
  const cc = code?.toUpperCase() ?? null;
  const { range, setCountry } = useFilters();
  const intel = useCountryIntel(cc, range);
  const { get } = useCountryLookup();
  const navigate = useNavigate();

  useEffect(() => {
    if (cc) setCountry(cc);
  }, [cc, setCountry]);

  const links = useMemo<Link[]>(() => {
    const d = intel.data;
    if (!d) return [];
    const toLink = (p: Pair): Link | null => {
      const o = get(p.origin);
      const t = get(p.target);
      if (!o || !t || !p.layer) return null;
      return { layer: p.layer, value: p.value, origin: o, target: t };
    };
    return [...d.topOrigins, ...d.topDestinations].map(toLink).filter((l): l is Link => l !== null);
  }, [intel.data, get]);

  if (!cc) return <CountryPicker />;
  if (intel.isPending) return <div className="p-4"><LoadingBlock className="h-96" /></div>;
  if (intel.isError) return <div className="p-4"><ErrorState error={intel.error} onRetry={() => intel.refetch()} /></div>;
  const d = intel.data;
  const isDemo = d.anomalies.some((a) => a.source === 'DEMO');

  return (
    <div className="space-y-3 p-3 lg:p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-base font-semibold">{d.country.name}</h1>
          <p className="font-mono text-[11px] text-muted-foreground">
            {d.country.code} · {d.country.region ?? 'region n/a'} · approx. center {d.country.lat?.toFixed(2)}, {d.country.lng?.toFixed(2)} · range {range}
          </p>
        </div>
        {isDemo && <DemoBadge />}
        <CountrySearch className="ml-auto w-56" onSelect={(c) => navigate(`/countries/${c}`)} />
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat tone="threat" label="Top observed origin (incoming)" value={d.topOrigins[0] ? get(d.topOrigins[0].origin)?.name ?? d.topOrigins[0].origin : '—'} hint={d.topOrigins[0] ? `${pct(d.topOrigins[0].value, 2)} · ${d.topOrigins[0].layer}` : 'not in top pairs'} />
        <Stat tone="l3" label="Top destination (outgoing)" value={d.topDestinations[0] ? get(d.topDestinations[0].target)?.name ?? d.topDestinations[0].target : '—'} hint={d.topDestinations[0] ? `${pct(d.topDestinations[0].value, 2)} · ${d.topDestinations[0].layer}` : 'not in top pairs'} />
        <Stat label="Domestic pairs" value={d.domestic.length ? pct(Math.max(...d.domestic.map((p) => p.value)), 2) : '—'} hint="largest same-country pair share" />
        <Stat tone={d.anomalies.length ? 'threat' : 'default'} label="Stored anomalies" value={d.anomalies.length} hint={d.anomalies[0] ? `latest ${ago(d.anomalies[0].timestamp)}` : 'country is watched when it is a top target'} />
      </div>

      <div className="grid gap-3 xl:grid-cols-3">
        <SeriesPanel title="Incoming Layer 3/4 activity" subtitle="Attacks targeting this country (direction=TARGET), min-max normalized" s={d.incomingL3} color={C.threat} range={range} />
        <SeriesPanel title="Outgoing Layer 3/4 activity" subtitle="Attacks observed from this country (direction=ORIGIN)" s={d.outgoingL3} color={C.l3} range={range} />
        <SeriesPanel title="Layer 7 DDoS activity" subtitle="Radar location filter; Layer 7 has no direction parameter" s={d.l7Location} color={C.l7} range={range} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-4">
        <Panel title="Top observed origins → here" actions={<CsvButton filename={`${cc}-origins.csv`} rows={() => d.topOrigins.map((p) => ({ ...p }))} />}>
          <PairList items={d.topOrigins} side="origin" />
        </Panel>
        <Panel title="Here → top destinations" actions={<CsvButton filename={`${cc}-destinations.csv`} rows={() => d.topDestinations.map((p) => ({ ...p }))} />}>
          <PairList items={d.topDestinations} side="target" />
        </Panel>
        <Panel title="Incoming protocol mix" subtitle="Layer 3/4, share of attacks targeting this country">
          {d.protocolsIncoming.data?.items.length ? <DistributionBars items={d.protocolsIncoming.data.items} color={C.threat} /> : <EmptyState title={d.protocolsIncoming.error ?? 'No protocol data'} />}
        </Panel>
        <Panel title="Detected anomalies" bodyClassName="p-0">
          {d.anomalies.length ? (
            <ul className="max-h-72 divide-y overflow-y-auto">
              {d.anomalies.map((a) => (
                <li key={a.id} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                  <LayerBadge layer={a.layer} />
                  <span className="flex-1 font-mono text-[11px]">{dateTime(a.timestamp)}</span>
                  <span className="font-mono text-threat">z {a.zScore.toFixed(1)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No anomalies stored for this country" />
          )}
        </Panel>
      </div>

      <Panel title="Related geographical connections" subtitle="Top pairs involving this country (range above)" bodyClassName="p-0">
        <div className="aspect-[2.4/1] w-full">
          <Suspense fallback={<LoadingBlock className="h-full" />}>
            {links.length ? <ThreatMap links={links} selected={cc} onSelect={(c) => navigate(`/countries/${c}`)} /> : <EmptyState title="No geolocated pairs" className="h-full" />}
          </Suspense>
        </div>
      </Panel>
      <DataNote>
        "Origin" is the location where Cloudflare observed attack traffic. It does not establish attacker identity, control or
        nationality (botnets, proxies and spoofing are common). Shares are of the layer's global mitigated attacks.
      </DataNote>
    </div>
  );
}
