import { lazy, Suspense, useRef } from 'react';
import { useConnections } from '@/api/hooks';
import { CountrySearch } from '@/components/shared/CountrySearch';
import { VizLegend } from '@/components/shared/Legend';
import { Panel } from '@/components/shared/Panel';
import { SelectedCountryCard } from '@/components/shared/SelectedCountryCard';
import { DataNote, EmptyState, ErrorState, LoadingBlock } from '@/components/shared/States';
import { VizControls } from '@/components/shared/VizControls';
import { Slider } from '@/components/ui/slider';
import { useFullscreen } from '@/hooks/useFullscreen';
import { useFilters, useViz } from '@/stores/filters';
import { layerLabel } from '@/utils/format';

const ThreatGlobe = lazy(() => import('@/components/globe/ThreatGlobe'));

export default function GlobePage() {
  const { layer, country, setCountry } = useFilters();
  const viz = useViz();
  const conns = useConnections(layer, viz.arcLimit);
  const box = useRef<HTMLDivElement>(null);
  const fs = useFullscreen(box);

  return (
    <div className="grid h-full gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_300px] lg:p-4">
      <Panel
        title={`Threat globe · ${layerLabel(layer)}`}
        subtitle="Drag to rotate, scroll to zoom, click a country to select"
        actions={<VizControls fullscreen={fs} />}
        bodyClassName="p-0 flex flex-col"
      >
        <div ref={box} className="relative min-h-[420px] flex-1 bg-background">
          {conns.isError ? (
            <ErrorState error={conns.error} onRetry={() => conns.refetch()} />
          ) : conns.data && conns.data.length === 0 ? (
            <EmptyState title="No connections stored yet" className="h-full" />
          ) : (
            <Suspense fallback={<LoadingBlock className="h-full rounded-none" />}>
              {conns.data && (
                <ThreatGlobe links={conns.data} selected={country} onSelect={setCountry} paused={viz.paused} speed={viz.speed} autoRotate={viz.autoRotate} />
              )}
            </Suspense>
          )}
          {fs.active && (
            <div className="absolute top-3 left-3 rounded-md border bg-background/80 p-2 backdrop-blur">
              <VizControls fullscreen={fs} />
            </div>
          )}
        </div>
        <div className="border-t px-3 py-2">
          <VizLegend />
        </div>
      </Panel>

      <div className="flex flex-col gap-3">
        <Panel title="Find a country">
          <CountrySearch onSelect={setCountry} />
          <label className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
            Connections
            <Slider className="flex-1" min={10} max={100} step={10} value={[viz.arcLimit]} onValueChange={(v) => viz.setArcLimit(Array.isArray(v) ? v[0] : v)} aria-label="Number of connections" />
            <span className="w-6 font-mono text-foreground">{viz.arcLimit}</span>
          </label>
        </Panel>
        <Panel title="Selection" className="flex-1">
          <SelectedCountryCard code={country} links={conns.data ?? []} onClear={() => setCountry(null)} />
        </Panel>
        <DataNote>
          Arcs represent aggregated origin→target shares published by Cloudflare Radar for the snapshot window, scaled
          relative to the strongest pair of the same layer. They are not individual attacks. Markers sit at approximate
          country centers. Origin is where Cloudflare observed traffic, not attacker nationality.
        </DataNote>
      </div>
    </div>
  );
}
