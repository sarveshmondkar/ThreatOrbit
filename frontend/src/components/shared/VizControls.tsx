import { Maximize2, Minimize2, Pause, Play, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { useViz } from '@/stores/filters';

/** Animation controls shared by globe, map and replay. Fullscreen targets the visualization container. */
export function VizControls({ fullscreen, rotate = true }: { fullscreen?: { active: boolean; toggle: () => void }; rotate?: boolean }) {
  const { speed, setSpeed, paused, togglePaused, autoRotate, setAutoRotate } = useViz();
  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px]">
      <Button size="xs" variant="outline" onClick={togglePaused} aria-pressed={paused}>
        {paused ? <Play /> : <Pause />} {paused ? 'Resume' : 'Pause'}
      </Button>
      <label className="flex items-center gap-2 text-muted-foreground">
        Speed
        <Slider className="w-24" min={0.25} max={3} step={0.25} value={[speed]} onValueChange={(v) => setSpeed(Array.isArray(v) ? v[0] : v)} aria-label="Animation speed" />
        <span className="w-8 font-mono text-foreground">{speed.toFixed(2)}×</span>
      </label>
      {rotate && (
        <label className="flex items-center gap-1.5 text-muted-foreground">
          <RotateCw className="size-3.5" aria-hidden />
          Auto-rotate
          <Switch checked={autoRotate} onCheckedChange={(c) => setAutoRotate(Boolean(c))} aria-label="Auto-rotate globe" />
        </label>
      )}
      {fullscreen && (
        <Button size="xs" variant="ghost" onClick={fullscreen.toggle} aria-label={fullscreen.active ? 'Exit fullscreen' : 'Fullscreen'}>
          {fullscreen.active ? <Minimize2 /> : <Maximize2 />}
        </Button>
      )}
    </div>
  );
}
