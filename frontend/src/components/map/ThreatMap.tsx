import { useMemo, useState } from 'react';
import WorldMap, { type MapArc, type MapHover, type MapMarker } from '@/components/ui/world-map';
import { CountryTooltip } from '@/components/shared/LinkTooltip';
import { countryActivity, hasCoords, LAYER_HEX, relativeStrength, TARGET_HEX, type Link } from '@/features/viz';
import { useCountryLookup } from '@/hooks/useCountryLookup';
import { pct } from '@/utils/format';

export type Direction = 'all' | 'incoming' | 'outgoing';

/** 2D counterpart of the globe on the Aceternity World Map: arcs, density, markers, hover, selection. */
export default function ThreatMap({
  links,
  selected,
  onSelect,
  direction = 'all',
  heat = true,
  paused,
  speed,
}: {
  links: Link[];
  selected?: string | null;
  onSelect?: (code: string) => void;
  direction?: Direction;
  heat?: boolean;
  paused?: boolean;
  speed?: number;
}) {
  const [hover, setHover] = useState<MapHover | null>(null);
  const { name } = useCountryLookup();

  const visible = useMemo(() => {
    if (!selected || direction === 'all') return links;
    return links.filter((l) => (direction === 'incoming' ? l.target.code === selected : l.origin.code === selected));
  }, [links, selected, direction]);

  const arcs = useMemo<(MapArc & { link: Link })[]>(() => {
    const strength = relativeStrength(visible);
    return visible
      .filter((l) => hasCoords(l) && l.origin.code !== l.target.code)
      .map((l) => {
        const touches = !selected || l.origin.code === selected || l.target.code === selected;
        return {
          id: `${l.layer}-${l.origin.code}-${l.target.code}`,
          start: { lat: l.origin.lat!, lng: l.origin.lng! },
          end: { lat: l.target.lat!, lng: l.target.lng! },
          color: LAYER_HEX[l.layer],
          width: 0.15 + strength(l) * 0.65,
          opacity: touches ? 1 : 0.15,
          link: l,
        };
      });
  }, [visible, selected]);

  const markers = useMemo<MapMarker[]>(
    () =>
      countryActivity(visible).map((c) => ({
        code: c.code,
        lat: c.lat,
        lng: c.lng,
        intensity: c.peak,
        color: c.isTarget ? TARGET_HEX : LAYER_HEX[c.layer],
        pulse: c.isTarget && c.peak > 0.5,
      })),
    [visible],
  );

  const hoveredArc = hover?.kind === 'arc' ? arcs.find((a) => a.id === hover.id) : undefined;

  return (
    <WorldMap arcs={arcs} markers={markers} selected={selected} heat={heat} paused={paused} speed={speed} onHover={setHover} onSelect={onSelect}>
      {hover?.kind === 'marker' && <CountryTooltip code={hover.code} links={links} x={hover.x} y={hover.y} />}
      {hoveredArc && hover && (
        <div role="tooltip" className="pointer-events-none absolute z-20 rounded-md border bg-popover/95 px-2.5 py-1.5 text-xs shadow-lg" style={{ left: hover.x + 12, top: hover.y + 12 }}>
          <div>
            {name(hoveredArc.link.origin.code)} → {name(hoveredArc.link.target.code)}
          </div>
          <div className="font-mono text-[11px] text-muted-foreground">
            {hoveredArc.link.layer === 'L3' ? 'Layer 3/4' : 'Layer 7'} · {pct(hoveredArc.link.value, 2)} of mitigated attacks
          </div>
        </div>
      )}
    </WorldMap>
  );
}
