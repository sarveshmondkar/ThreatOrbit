import { LAYER_HEX, TARGET_HEX } from '@/features/viz';

export function VizLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
      <span className="flex items-center gap-1"><i className="h-0.5 w-3" style={{ background: LAYER_HEX.L3 }} />L3/4 arc</span>
      <span className="flex items-center gap-1"><i className="h-0.5 w-3" style={{ background: LAYER_HEX.L7 }} />L7 arc</span>
      <span className="flex items-center gap-1"><i className="size-1.5 rounded-full" style={{ background: TARGET_HEX }} />observed target</span>
      <span>Arcs = aggregated shares over the snapshot window, not individual attacks · positions approximate</span>
    </div>
  );
}
