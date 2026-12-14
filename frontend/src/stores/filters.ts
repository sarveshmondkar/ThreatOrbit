import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { LayerFilter } from '@/types/api';

export const RANGES = ['1d', '7d', '28d', '12w', '52w'] as const;
export type Range = (typeof RANGES)[number];

interface FilterState {
  layer: LayerFilter;
  range: Range;
  /** Selected country, shared by globe, map, and country intelligence. */
  country: string | null;
  setLayer: (l: LayerFilter) => void;
  setRange: (r: Range) => void;
  setCountry: (c: string | null) => void;
}

export const useFilters = create<FilterState>()(
  persist(
    (set) => ({
      layer: 'ALL',
      range: '7d',
      country: null,
      setLayer: (layer) => set({ layer }),
      setRange: (range) => set({ range }),
      setCountry: (country) => set({ country }),
    }),
    { name: 'threatorbit-filters', partialize: (s) => ({ layer: s.layer, range: s.range }) },
  ),
);

interface VizState {
  speed: number;
  paused: boolean;
  autoRotate: boolean;
  arcLimit: number;
  setSpeed: (n: number) => void;
  togglePaused: () => void;
  setAutoRotate: (b: boolean) => void;
  setArcLimit: (n: number) => void;
}

/** Visualization preferences (persisted; also edited on the Settings page). */
export const useViz = create<VizState>()(
  persist(
    (set) => ({
      speed: 1,
      paused: false,
      autoRotate: true,
      arcLimit: 40,
      setSpeed: (speed) => set({ speed }),
      togglePaused: () => set((s) => ({ paused: !s.paused })),
      setAutoRotate: (autoRotate) => set({ autoRotate }),
      setArcLimit: (arcLimit) => set({ arcLimit }),
    }),
    { name: 'threatorbit-viz' },
  ),
);
