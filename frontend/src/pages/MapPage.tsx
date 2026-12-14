import { lazy, Suspense, useRef, useState } from 'react';
import { useConnections } from '@/api/hooks';
import { CountrySearch } from '@/components/shared/CountrySearch';
import { VizLegend } from '@/components/shared/Legend';
import { Panel } from '@/components/shared/Panel';
import { Segmented } from '@/components/shared/Segmented';
import { SelectedCountryCard } from '@/components/shared/SelectedCountryCard';
import { DataNote, EmptyState, ErrorState, LoadingBlock } from '@/components/shared/States';
import { VizControls } from '@/components/shared/VizControls';
import { Switch } from '@/components/ui/switch';
import type { Direction } from '@/components/map/ThreatMap';
import { useFullscreen } from '@/hooks/useFullscreen';
import { useFilters, useViz } from '@/stores/filters';
import { layerLabel } from '@/utils/format';

const ThreatMap = lazy(() => import('@/components/map/ThreatMap'));

export default function MapPage() {
  const { layer, country, setCountry } = useFilters();
  const viz = useViz();
  const conns = useConnections(layer, viz.arcLimit);
  const [direction, setDirection] = useState<Direction>('all');
  const [heat, setHeat] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const fs = useFullscreen(box);

  return (
    <div className="grid gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_300px] lg:p-4">
      <Panel
        title={`Threat map · ${layerLabel(layer)}`}
        subtitle="Scroll to zoom, drag to pan, click a marker to select"
        actions={<VizControls fullscreen={fs} rotate={false} />}
        bodyClassName="p-0"
      >
        <div className="flex flex-wrap items-center gap-3 border-b px-3 py-2 text-[11px] text-muted-foreground">
          <Segmented
            label="Direction for selected country"
            value={direction}
            onChange={setDirection}
            options={[
              { value: 'all', label: 'All' },
              { value: 'incoming', label: 'Incoming' },
              { value: 'outgoing', label: 'Outgoing' },
            ]}
          />
          <label className="flex items-center gap-1.5">
            Density <Switch checked={heat} onCheckedChange={(c) => setHeat(Boolean(c))} aria-label="Show density" />
          </label>
          {direction !== 'all' && !country && <span className="text-l7">Select a country to filter by direction</span>}
        </div>
        <div ref={box} className="relative aspect-[2/1] min-h-[320px] w-full bg-background">
          {conns.isError ? (
            <ErrorState error={conns.error} onRetry={() => conns.refetch()} />
          ) : conns.data && conns.data.length === 0 ? (
            <EmptyState title="No connections stored yet" className="h-full" />
          ) : (
            <Suspense fallback={<LoadingBlock className="h-full rounded-none" />}>
              {conns.data && (
                <ThreatMap links={conns.data} selected={country} onSelect={setCountry} direction={direction} heat={heat} paused={viz.paused} speed={viz.speed} />
              )}
            </Suspense>
          )}
        </div>
        <div className="border-t px-3 py-2">
          <VizLegend />
        </div>
      </Panel>
      <div className="flex flex-col gap-3">
        <Panel title="Find a country">
          <CountrySearch onSelect={setCountry} />
        </Panel>
        <Panel title="Selection" className="flex-1">
          <SelectedCountryCard code={country} links={conns.data ?? []} onClear={() => setCountry(null)} />
        </Panel>
        <DataNote>
          Density circles scale with the largest share touching a country (never a sum of shares). Selection and filters are
          shared with the 3D globe.
        </DataNote>
      </div>
    </div>
  );
}
