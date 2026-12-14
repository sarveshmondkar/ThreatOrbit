import { Pause, Play, RotateCcw } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useTimeline } from '@/api/hooks';
import { DemoBadge } from '@/components/shared/Badges';
import { VizLegend } from '@/components/shared/Legend';
import { Panel } from '@/components/shared/Panel';
import { RankList } from '@/components/shared/RankList';
import { Segmented } from '@/components/shared/Segmented';
import { DataNote, EmptyState, ErrorState, LoadingBlock } from '@/components/shared/States';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import type { Link } from '@/features/viz';
import { useCountryLookup } from '@/hooks/useCountryLookup';
import { useFilters } from '@/stores/filters';
import type { Layer } from '@/types/api';
import { dateTime, layerLabel } from '@/utils/format';

const ThreatGlobe = lazy(() => import('@/components/globe/ThreatGlobe'));
const ThreatMap = lazy(() => import('@/components/map/ThreatMap'));

const SPEEDS = ['0.5', '1', '2', '4'] as const;
const toInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** Plays back stored snapshots in order. Each frame is a real stored observation; nothing is interpolated. */
export default function ReplayPage() {
  const { layer: globalLayer, country, setCountry } = useFilters();
  const [layer, setLayer] = useState<Layer>(globalLayer === 'L7' ? 'L7' : 'L3');
  const [from, setFrom] = useState(() => toInput(new Date(Date.now() - 7 * 86_400_000)));
  // Empty means "now", so frames stored while the page is open still show up.
  const [to, setTo] = useState('');
  const [view, setView] = useState<'globe' | 'map'>('map');
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>('1');
  const q = useTimeline(layer, from ? new Date(from).toISOString() : undefined, to ? new Date(to).toISOString() : undefined);
  const { get } = useCountryLookup();
  const frames = q.data?.data ?? [];
  const total = Number(q.data?.meta?.total ?? frames.length);
  const current = frames[Math.min(frame, frames.length - 1)];

  useEffect(() => setFrame(0), [layer, from, to]);
  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const t = setInterval(() => {
      setFrame((f) => {
        if (f >= frames.length - 1) {
          setPlaying(false);
          return f;
        }
        return f + 1;
      });
    }, 1500 / Number(speed));
    return () => clearInterval(t);
  }, [playing, speed, frames.length]);

  const links = useMemo<Link[]>(() => {
    if (!current) return [];
    return current.connections.flatMap((c) => {
      const o = get(c.origin);
      const t = get(c.target);
      return o && t ? [{ layer: current.layer, value: c.value, origin: o, target: t }] : [];
    });
  }, [current, get]);

  return (
    <div className="space-y-3 p-3 lg:p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-base font-semibold">Historical replay</h1>
        <Segmented label="Replay layer" value={layer} onChange={setLayer} options={[{ value: 'L3', label: 'Layer 3/4' }, { value: 'L7', label: 'Layer 7' }]} />
        <Segmented label="Replay view" value={view} onChange={setView} options={[{ value: 'map', label: '2D map' }, { value: 'globe', label: '3D globe' }]} />
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          From
          <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} className="h-7 rounded-md border bg-background/40 px-2 font-mono text-[11px] text-foreground [color-scheme:dark]" />
        </label>
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          To <span className="text-muted-foreground/70">(empty = now)</span>
          <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} className="h-7 rounded-md border bg-background/40 px-2 font-mono text-[11px] text-foreground [color-scheme:dark]" />
        </label>
        {current?.source === 'DEMO' && <DemoBadge />}
      </div>

      <Panel
        title={current ? `Frame ${frame + 1} / ${frames.length} · stored ${dateTime(current.fetchedAt)}` : 'Replay'}
        subtitle={
          current
            ? `${layerLabel(current.layer)} · upstream window ${dateTime(current.window.start)} – ${dateTime(current.window.end)}` +
              (total > frames.length ? ` · ${frames.length} of ${total} snapshots, evenly spaced across the range` : '')
            : 'Select a range with stored snapshots'
        }
        bodyClassName="p-0"
      >
        <div className="flex flex-wrap items-center gap-3 border-b px-3 py-2">
          <Button size="xs" variant="outline" disabled={frames.length < 2} onClick={() => {
            if (frame >= frames.length - 1) setFrame(0);
            setPlaying((p) => !p);
          }}>
            {playing ? <Pause /> : <Play />} {playing ? 'Pause' : 'Play'}
          </Button>
          <Button size="xs" variant="ghost" onClick={() => { setFrame(0); setPlaying(false); }} disabled={!frames.length}>
            <RotateCcw /> Restart
          </Button>
          <Segmented label="Playback speed" value={speed} onChange={setSpeed} options={SPEEDS.map((s) => ({ value: s, label: `${s}×` }))} />
          <Slider
            className="min-w-48 flex-1"
            min={0}
            max={Math.max(frames.length - 1, 0)}
            step={1}
            value={[Math.min(frame, Math.max(frames.length - 1, 0))]}
            onValueChange={(v) => { setPlaying(false); setFrame(Array.isArray(v) ? v[0] : v); }}
            disabled={frames.length < 2}
            aria-label="Timeline position"
          />
        </div>
        <div className="grid lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="relative aspect-[2/1] min-h-[320px] bg-background">
            {q.isPending ? (
              <LoadingBlock className="h-full rounded-none" />
            ) : q.isError ? (
              <ErrorState error={q.error} onRetry={() => q.refetch()} />
            ) : !frames.length ? (
              <EmptyState className="h-full" title="No snapshots stored in this range">Snapshots are recorded by the sync worker whenever upstream data changes.</EmptyState>
            ) : (
              <Suspense fallback={<LoadingBlock className="h-full rounded-none" />}>
                {view === 'globe' ? (
                  <ThreatGlobe links={links} selected={country} onSelect={setCountry} speed={Number(speed)} autoRotate={false} />
                ) : (
                  <ThreatMap links={links} selected={country} onSelect={setCountry} speed={Number(speed)} />
                )}
              </Suspense>
            )}
          </div>
          <div className="space-y-3 border-t p-3 lg:border-t-0 lg:border-l">
            <div>
              <p className="mb-1 text-[11px] text-muted-foreground">Top targets in this frame</p>
              {current ? <RankList items={current.topTargets} tone="threat" limit={6} /> : <EmptyState title="—" />}
            </div>
            <div>
              <p className="mb-1 text-[11px] text-muted-foreground">Top observed origins</p>
              {current ? <RankList items={current.topOrigins} tone={layer === 'L3' ? 'l3' : 'l7'} limit={6} /> : <EmptyState title="—" />}
            </div>
          </div>
        </div>
        <div className="border-t px-3 py-2">
          <VizLegend />
        </div>
      </Panel>
      <DataNote>
        Frames are the snapshots ThreatOrbit actually stored (only when Cloudflare's published data changed), each covering a
        rolling 24-hour upstream window. Playback steps through them in order; no intermediate frames are generated.
      </DataNote>
    </div>
  );
}
