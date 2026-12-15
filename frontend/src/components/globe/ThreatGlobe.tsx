import { useMemo, useState } from 'react';
import { World, type GlobeConfig, type GlobeHover, type GlobeMarker, type Position } from '@/components/ui/globe';
import { CountryTooltip } from '@/components/shared/LinkTooltip';
import { VizLoader } from '@/components/shared/States';
import { countryActivity, hasCoords, LAYER_HEX, relativeStrength, TARGET_HEX, type Link } from '@/features/viz';

const CONFIG: GlobeConfig = {
  pointSize: 1,
  globeColor: '#0f2238',
  showAtmosphere: true,
  atmosphereColor: '#3d8fb8',
  atmosphereAltitude: 0.12,
  emissive: '#0a1a2e',
  emissiveIntensity: 0.35,
  shininess: 0.6,
  polygonColor: 'rgba(175,205,240,0.62)',
  highlightColor: 'rgba(255,255,255,0.95)',
  ambientLight: '#7aa6d6',
  directionalLeftLight: '#ffffff',
  directionalTopLight: '#ffffff',
  pointLight: '#ffffff',
  arcTime: 2400,
  arcLength: 0.35,
  rings: 1,
  maxRings: 4,
};

/**
 * Aggregated origin→target activity on the Aceternity globe. Arc thickness = share relative to the
 * strongest pair of the same layer; dash animation runs origin → target. Not individual attacks.
 */
export default function ThreatGlobe({
  links,
  selected,
  onSelect,
  paused,
  speed,
  autoRotate,
}: {
  links: Link[];
  selected?: string | null;
  onSelect?: (code: string) => void;
  paused?: boolean;
  speed?: number;
  autoRotate?: boolean;
}) {
  const [hover, setHover] = useState<GlobeHover | null>(null);
  const [ready, setReady] = useState(false);

  const arcs = useMemo<Position[]>(() => {
    const strength = relativeStrength(links);
    return links
      .filter((l) => hasCoords(l) && l.origin.code !== l.target.code)
      .map((l, i) => {
        const s = strength(l);
        const dim = selected && l.origin.code !== selected && l.target.code !== selected;
        const dist = Math.hypot(l.origin.lat! - l.target.lat!, l.origin.lng! - l.target.lng!);
        return {
          order: (i % 7) * 0.13,
          startLat: l.origin.lat!,
          startLng: l.origin.lng!,
          endLat: l.target.lat!,
          endLng: l.target.lng!,
          arcAlt: Math.min(0.06 + dist / 500, 0.32),
          color: dim ? 'rgba(120,140,170,0.25)' : LAYER_HEX[l.layer],
          stroke: 0.12 + s * 0.85,
        };
      });
  }, [links, selected]);

  const markers = useMemo<GlobeMarker[]>(
    () =>
      countryActivity(links).map((c) => ({
        code: c.code,
        lat: c.lat,
        lng: c.lng,
        size: c.peak,
        color: c.code === selected ? '#ffffff' : c.isTarget ? TARGET_HEX : LAYER_HEX[c.layer],
        ring: c.isTarget && c.peak > 0.35,
      })),
    [links, selected],
  );

  const config = useMemo(() => ({ ...CONFIG, autoRotate, autoRotateSpeed: 0.6 }), [autoRotate]);

  return (
    <div className="relative h-full w-full" onPointerLeave={() => setHover(null)}>
      <World
        globeConfig={config}
        data={arcs}
        markers={markers}
        highlight={selected}
        paused={paused}
        speed={speed}
        onHover={setHover}
        onSelect={onSelect}
        onReady={() => setReady(true)}
      />
      {!ready && <VizLoader label="Drawing countries…" />}
      {hover && (
        <CountryTooltip code={hover.kind === 'marker' ? hover.marker.code : hover.code} links={links} x={hover.x} y={hover.y} />
      )}
    </div>
  );
}
