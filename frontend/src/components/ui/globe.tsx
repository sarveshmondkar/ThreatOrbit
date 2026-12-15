// Aceternity UI Globe (https://ui.aceternity.com/components/globe), installed via the shadcn registry and
// extended for ThreatOrbit: per-arc stroke (intensity), country markers with hover/selection, country
// highlight, pause / speed / auto-rotate / zoom controls, memoized scene, and no Math.random in render paths.
import { useEffect, useMemo, useRef, useState } from "react";
import { Color, Fog, Group, PerspectiveCamera, Scene, Vector3 } from "three";
import ThreeGlobe from "three-globe";
import { Canvas, extend, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import countries from "@/data/globe.json";

declare module "@react-three/fiber" {
  interface ThreeElements {
    threeGlobe: ThreeElements["mesh"] & {
      new (): ThreeGlobe;
    };
  }
}

extend({ ThreeGlobe: ThreeGlobe });

const RING_PROPAGATION_SPEED = 3;
const aspect = 1.2;
const cameraZ = 300;

export type Position = {
  order: number;
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  arcAlt: number;
  color: string;
  /** ThreatOrbit: arc thickness, derived from the normalized source metric. */
  stroke?: number;
};

export type GlobeMarker = {
  code: string;
  lat: number;
  lng: number;
  color: string;
  /** relative 0..1 */
  size: number;
  ring?: boolean;
};

export type GlobeHover =
  | { kind: "marker"; marker: GlobeMarker; x: number; y: number }
  | { kind: "country"; code: string; name: string; x: number; y: number };

export type GlobeConfig = {
  pointSize?: number;
  globeColor?: string;
  showAtmosphere?: boolean;
  atmosphereColor?: string;
  atmosphereAltitude?: number;
  emissive?: string;
  emissiveIntensity?: number;
  shininess?: number;
  polygonColor?: string;
  highlightColor?: string;
  ambientLight?: string;
  directionalLeftLight?: string;
  directionalTopLight?: string;
  pointLight?: string;
  arcTime?: number;
  arcLength?: number;
  rings?: number;
  maxRings?: number;
  initialPosition?: {
    lat: number;
    lng: number;
  };
  autoRotate?: boolean;
  autoRotateSpeed?: number;
};

interface WorldProps {
  globeConfig: GlobeConfig;
  data: Position[];
  markers?: GlobeMarker[];
  highlight?: string | null;
  paused?: boolean;
  speed?: number;
  enableZoom?: boolean;
  onHover?: (h: GlobeHover | null) => void;
  onSelect?: (code: string) => void;
  /** Called once, on the first frame where the hex countries exist (building them blocks for ~1-2s). */
  onReady?: () => void;
}

type Ring = number[][];
type Feature = {
  properties: { ISO_A2: string; NAME: string };
  geometry: { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] };
};

const FEATURES = (countries as { features: Feature[] }).features;

/** Even-odd ray casting on [lng, lat] rings; holes handled by the odd/even rule. */
function inRing(lng: number, lat: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function countryAt(lat: number, lng: number): Feature | undefined {
  return FEATURES.find((f) => {
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    return polys.some((rings) => rings.reduce((acc, r) => (inRing(lng, lat, r) ? !acc : acc), false));
  });
}

const angularDistance = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180;
  const c = Math.sin(a.lat * r) * Math.sin(b.lat * r) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.cos((a.lng - b.lng) * r);
  return Math.acos(Math.min(1, Math.max(-1, c))) / r;
};

export function Globe({ globeConfig, data, markers = [], highlight, paused, speed = 1, onHover, onSelect, onReady }: WorldProps) {
  const globeRef = useRef<ThreeGlobe | null>(null);
  const readyRef = useRef(false);
  // three-globe tags each object it creates; the first hex polygon means the countries are drawn.
  useFrame(() => {
    if (readyRef.current || !globeRef.current) return;
    let found = false;
    globeRef.current.traverse((o) => {
      if ((o as { __globeObjType?: string }).__globeObjType === "hexPolygon") found = true;
    });
    if (found) {
      readyRef.current = true;
      onReady?.();
    }
  });
  const groupRef = useRef<Group>(null);
  const [isInitialized, setIsInitialized] = useState(false);

  const defaultProps = {
    pointSize: 1,
    atmosphereColor: "#ffffff",
    showAtmosphere: true,
    atmosphereAltitude: 0.1,
    polygonColor: "rgba(255,255,255,0.7)",
    highlightColor: "#ffffff",
    globeColor: "#1d072e",
    emissive: "#000000",
    emissiveIntensity: 0.1,
    shininess: 0.9,
    arcTime: 2000,
    arcLength: 0.9,
    rings: 1,
    maxRings: 3,
    ...globeConfig,
  };

  // Initialize globe only once
  useEffect(() => {
    if (!globeRef.current && groupRef.current) {
      globeRef.current = new ThreeGlobe();
      groupRef.current.add(globeRef.current);
      globeRef.current
        .hexPolygonsData(FEATURES)
        .hexPolygonResolution(3)
        .hexPolygonMargin(0.7);
      setIsInitialized(true);
    }
  }, []);

  // Build material when globe is initialized or when relevant props change
  useEffect(() => {
    if (!globeRef.current || !isInitialized) return;

    const globeMaterial = globeRef.current.globeMaterial() as unknown as {
      color: Color;
      emissive: Color;
      emissiveIntensity: number;
      shininess: number;
    };
    globeMaterial.color = new Color(globeConfig.globeColor);
    globeMaterial.emissive = new Color(globeConfig.emissive);
    globeMaterial.emissiveIntensity = globeConfig.emissiveIntensity || 0.1;
    globeMaterial.shininess = globeConfig.shininess || 0.9;
  }, [isInitialized, globeConfig.globeColor, globeConfig.emissive, globeConfig.emissiveIntensity, globeConfig.shininess]);

  // Atmosphere + country highlight
  useEffect(() => {
    if (!globeRef.current || !isInitialized) return;
    globeRef.current
      .showAtmosphere(defaultProps.showAtmosphere)
      .atmosphereColor(defaultProps.atmosphereColor)
      .atmosphereAltitude(defaultProps.atmosphereAltitude)
      .hexPolygonColor((f) =>
        (f as Feature).properties.ISO_A2 === highlight ? defaultProps.highlightColor : defaultProps.polygonColor,
      );
  }, [
    isInitialized,
    highlight,
    defaultProps.showAtmosphere,
    defaultProps.atmosphereColor,
    defaultProps.atmosphereAltitude,
    defaultProps.polygonColor,
    defaultProps.highlightColor,
  ]);

  // Arcs
  const animateTime = paused ? 0 : defaultProps.arcTime / Math.max(speed, 0.1);
  useEffect(() => {
    if (!globeRef.current || !isInitialized) return;
    globeRef.current
      .arcsData(data)
      .arcStartLat((d) => (d as Position).startLat)
      .arcStartLng((d) => (d as Position).startLng)
      .arcEndLat((d) => (d as Position).endLat)
      .arcEndLng((d) => (d as Position).endLng)
      .arcColor((d: object) => (d as Position).color)
      .arcAltitude((d) => (d as Position).arcAlt)
      .arcStroke((d) => (d as Position).stroke ?? 0.3)
      .arcDashLength(defaultProps.arcLength)
      .arcDashInitialGap((d) => (d as Position).order)
      .arcDashGap(0.6)
      .arcDashAnimateTime(() => animateTime);
  }, [isInitialized, data, defaultProps.arcLength, animateTime]);

  // Country markers (not merged, so each one can be hovered / clicked)
  useEffect(() => {
    if (!globeRef.current || !isInitialized) return;
    globeRef.current
      .pointsData(markers)
      .pointColor((m) => (m as GlobeMarker).color)
      .pointsMerge(false)
      .pointAltitude((m) => 0.002 + (m as GlobeMarker).size * 0.012)
      .pointRadius((m) => 0.5 + (m as GlobeMarker).size * 1.6 * defaultProps.pointSize);
  }, [isInitialized, markers, defaultProps.pointSize]);

  // Rings pulse on markers flagged `ring` (targets); stopped while paused.
  useEffect(() => {
    if (!globeRef.current || !isInitialized) return;
    const rings = paused ? [] : markers.filter((m) => m.ring);
    globeRef.current
      .ringsData(rings)
      .ringColor((m: object) => (m as GlobeMarker).color)
      .ringMaxRadius(defaultProps.maxRings)
      .ringPropagationSpeed(RING_PROPAGATION_SPEED * speed)
      .ringRepeatPeriod((defaultProps.arcTime * defaultProps.arcLength) / defaultProps.rings / Math.max(speed, 0.1));
  }, [isInitialized, markers, paused, speed, defaultProps.maxRings, defaultProps.arcTime, defaultProps.arcLength, defaultProps.rings]);

  // Picking uses one invisible sphere instead of raycasting every hex/arc mesh (the atmosphere would
  // otherwise swallow all hits). The hit point is converted to lat/lng, then matched to the nearest
  // marker (within 3 degrees) or to the country polygon containing it.
  const resolve = (e: ThreeEvent<PointerEvent | MouseEvent>): GlobeHover | null => {
    if (!globeRef.current) return null;
    const { lat, lng } = globeRef.current.toGeoCoords(e.point);
    const x = e.nativeEvent.offsetX;
    const y = e.nativeEvent.offsetY;
    let best: GlobeMarker | null = null;
    let bestD = 3;
    for (const m of markers) {
      const d = angularDistance({ lat, lng }, m);
      if (d < bestD) [best, bestD] = [m, d];
    }
    if (best) return { kind: "marker", marker: best, x, y };
    const f = countryAt(lat, lng);
    return f ? { kind: "country", code: f.properties.ISO_A2, name: f.properties.NAME, x, y } : null;
  };

  return (
    <>
      <group ref={groupRef} />
      <mesh
        onPointerMove={(e) => {
          e.stopPropagation();
          onHover?.(resolve(e));
        }}
        onPointerOut={() => onHover?.(null)}
        onClick={(e) => {
          e.stopPropagation();
          const h = resolve(e);
          if (h) onSelect?.(h.kind === "marker" ? h.marker.code : h.code);
        }}
      >
        <sphereGeometry args={[100, 48, 48]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  );
}

export function WebGLRendererConfig() {
  const { gl, size } = useThree();

  useEffect(() => {
    gl.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    gl.setSize(size.width, size.height);
    gl.setClearColor(0xffaaff, 0);
  }, [gl, size.width, size.height]);

  return null;
}

export function World(props: WorldProps) {
  const { globeConfig, enableZoom = true } = props;
  const scene = useMemo(() => {
    const s = new Scene();
    s.fog = new Fog(0xffffff, 400, 2000);
    return s;
  }, []);
  const camera = useMemo(() => {
    const c = new PerspectiveCamera(50, aspect, 1, 1800);
    c.position.set(0, 0, cameraZ);
    return c;
  }, []);
  return (
    <Canvas scene={scene} camera={camera}>
      <WebGLRendererConfig />
      <ambientLight color={globeConfig.ambientLight} intensity={0.6} />
      <directionalLight color={globeConfig.directionalLeftLight} position={new Vector3(-400, 100, 400)} />
      <directionalLight color={globeConfig.directionalTopLight} position={new Vector3(-200, 500, 200)} />
      <pointLight color={globeConfig.pointLight} position={new Vector3(-200, 500, 200)} intensity={0.8} />
      <Globe {...props} />
      <OrbitControls
        enablePan={false}
        enableZoom={enableZoom}
        minDistance={cameraZ * 0.6}
        maxDistance={cameraZ * 1.5}
        autoRotateSpeed={globeConfig.autoRotateSpeed ?? 1}
        autoRotate={globeConfig.autoRotate ?? true}
        minPolarAngle={Math.PI / 3.5}
        maxPolarAngle={Math.PI - Math.PI / 3}
      />
    </Canvas>
  );
}
