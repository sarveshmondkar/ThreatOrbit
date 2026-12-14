// Aceternity UI World Map (https://ui.aceternity.com/components/world-map), installed via the shadcn registry
// and extended for ThreatOrbit: projection through dotted-map's own grid (so markers align with dots),
// directional animated arcs with per-arc width/colour, density (heat) circles, interactive markers,
// hover callbacks, selection highlight, zoom & pan, pause/speed, and a memoized dotted map.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { motion } from "motion/react";
import DottedMap from "dotted-map";

export interface MapArc {
  id: string;
  start: { lat: number; lng: number };
  end: { lat: number; lng: number };
  color: string;
  width: number;
  opacity?: number;
}
export interface MapMarker {
  code: string;
  lat: number;
  lng: number;
  color: string;
  /** 0..1 relative intensity; drives the density circle */
  intensity: number;
  pulse?: boolean;
}
export type MapHover = { kind: "marker"; code: string; x: number; y: number } | { kind: "arc"; id: string; x: number; y: number };

interface MapProps {
  arcs?: MapArc[];
  markers?: MapMarker[];
  selected?: string | null;
  heat?: boolean;
  paused?: boolean;
  speed?: number;
  onHover?: (h: MapHover | null) => void;
  onSelect?: (code: string) => void;
  children?: ReactNode;
}

const MAP = new DottedMap({ height: 100, grid: "diagonal" });
const W = MAP.image.width;
const H = MAP.image.height;
const MAP_URL = `data:image/svg+xml;utf8,${encodeURIComponent(
  MAP.getSVG({ radius: 0.22, color: "#FFFFFF2E", shape: "circle", backgroundColor: "transparent" }),
)}`;

const project = (lat: number, lng: number) => {
  const p = MAP.getPin({ lat, lng });
  return p ? { x: p.x, y: p.y } : { x: ((lng + 180) / 360) * W, y: ((90 - lat) / 180) * H };
};

const curve = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const midX = (a.x + b.x) / 2;
  const lift = Math.min(Math.hypot(b.x - a.x, b.y - a.y) * 0.35, H * 0.35);
  return `M ${a.x} ${a.y} Q ${midX} ${Math.min(a.y, b.y) - lift} ${b.x} ${b.y}`;
};

export default function WorldMap({ arcs = [], markers = [], selected, heat = true, paused, speed = 1, onHover, onSelect, children }: MapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  const projected = useMemo(() => markers.map((m) => ({ ...m, ...project(m.lat, m.lng) })), [markers]);
  const paths = useMemo(() => arcs.map((a) => ({ ...a, d: curve(project(a.start.lat, a.start.lng), project(a.end.lat, a.end.lng)) })), [arcs]);

  const rel = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const zoomBy = (f: number, cx?: number, cy?: number) =>
    setView((v) => {
      const r = box.current?.getBoundingClientRect();
      const px = cx ?? (r ? r.width / 2 : 0);
      const py = cy ?? (r ? r.height / 2 : 0);
      const k = Math.min(8, Math.max(1, v.k * f));
      if (k === 1) return { k: 1, x: 0, y: 0 };
      return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
    });

  // Non-passive wheel listener so zooming the map does not also scroll the page.
  const zoomRef = useRef(zoomBy);
  zoomRef.current = zoomBy;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const on = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomRef.current(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, []);

  const duration = 2.4 / Math.max(speed, 0.1);

  return (
    <div
      ref={box}
      className="relative h-full w-full touch-none overflow-hidden select-none"
      onPointerDown={(e: RPointerEvent) => {
        if ((e.target as Element).closest("[data-interactive]")) return;
        drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d && view.k > 1) setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
      }}
      onPointerUp={() => (drag.current = null)}
    >
      <div className="absolute inset-0" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, transformOrigin: "0 0" }}>
          {/* One SVG holds the dotted map and the overlay so both scale together ("meet" = never cropped). */}
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full" role="img" aria-label="World map of observed attack connections">
            <image href={MAP_URL} width={W} height={H} aria-hidden />
            <defs>
              <radialGradient id="heat">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.4" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
              </radialGradient>
            </defs>

            {heat &&
              projected.map((m) => (
                <circle key={`h-${m.code}`} cx={m.x} cy={m.y} r={1 + Math.sqrt(m.intensity) * 7} fill="url(#heat)" style={{ color: m.color }} pointerEvents="none" />
              ))}

            {paths.map((p, i) => (
              <g key={p.id} data-interactive>
                <path d={p.d} fill="none" stroke={p.color} strokeOpacity={(p.opacity ?? 1) * 0.18} strokeWidth={p.width} />
                {paused ? (
                  <path d={p.d} fill="none" stroke={p.color} strokeOpacity={p.opacity ?? 1} strokeWidth={p.width} />
                ) : (
                  <motion.path
                    d={p.d}
                    fill="none"
                    stroke={p.color}
                    strokeOpacity={p.opacity ?? 1}
                    strokeWidth={p.width}
                    strokeLinecap="round"
                    initial={{ pathLength: 0, pathOffset: 0 }}
                    animate={{ pathLength: [0, 0.35, 0], pathOffset: [0, 0.65, 1] }}
                    transition={{ duration, delay: (i % 12) * 0.2, repeat: Infinity, ease: "linear" }}
                  />
                )}
                {/* wide invisible hit area for hover */}
                <path
                  d={p.d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={3}
                  style={{ cursor: "pointer" }}
                  onPointerMove={(e) => onHover?.({ kind: "arc", id: p.id, ...rel(e) })}
                  onPointerLeave={() => onHover?.(null)}
                />
              </g>
            ))}

            {projected.map((m) => {
              const isSel = m.code === selected;
              return (
                <g
                  key={m.code}
                  data-interactive
                  tabIndex={0}
                  role="button"
                  aria-label={`Country ${m.code}`}
                  style={{ cursor: "pointer", outline: "none" }}
                  onPointerMove={(e) => onHover?.({ kind: "marker", code: m.code, ...rel(e) })}
                  onPointerLeave={() => onHover?.(null)}
                  onClick={() => onSelect?.(m.code)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect?.(m.code)}
                >
                  <circle cx={m.x} cy={m.y} r={isSel ? 1.6 : 0.6 + m.intensity * 0.8} fill={m.color} stroke={isSel ? "#fff" : "none"} strokeWidth={0.4} />
                  {m.pulse && !paused && (
                    <circle cx={m.x} cy={m.y} r="1" fill={m.color} opacity="0.5">
                      <animate attributeName="r" from="1" to="4" dur={`${1.5 / speed}s`} begin="0s" repeatCount="indefinite" />
                      <animate attributeName="opacity" from="0.5" to="0" dur={`${1.5 / speed}s`} begin="0s" repeatCount="indefinite" />
                    </circle>
                  )}
                </g>
              );
            })}
          </svg>
      </div>

      <div className="absolute right-2 bottom-2 flex flex-col overflow-hidden rounded-md border bg-background/80 text-xs backdrop-blur">
        <button type="button" aria-label="Zoom in" className="h-7 w-7 hover:bg-accent" onClick={() => zoomBy(1.4)}>+</button>
        <button type="button" aria-label="Zoom out" className="h-7 w-7 border-t hover:bg-accent" onClick={() => zoomBy(1 / 1.4)}>−</button>
        <button type="button" aria-label="Reset zoom" className="h-7 w-7 border-t font-mono text-[10px] hover:bg-accent" onClick={() => setView({ k: 1, x: 0, y: 0 })}>1:1</button>
      </div>
      {children}
    </div>
  );
}
