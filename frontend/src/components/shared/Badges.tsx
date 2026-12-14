import { cn } from '@/lib/utils';
import type { Severity } from '@/types/api';

export function LayerBadge({ layer }: { layer: string | null }) {
  if (!layer) return <span className="font-mono text-[10px] text-muted-foreground">L3+L7</span>;
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center rounded px-1.5 font-mono text-[10px]',
        layer === 'L3' ? 'bg-l3/10 text-l3' : 'bg-l7/10 text-l7',
      )}
    >
      {layer === 'L3' ? 'L3/4' : 'L7'}
    </span>
  );
}

const sevTone: Record<Severity, string> = {
  INFO: 'bg-muted text-muted-foreground',
  LOW: 'bg-l3/10 text-l3',
  MEDIUM: 'bg-l7/10 text-l7',
  HIGH: 'bg-threat/15 text-threat',
  CRITICAL: 'bg-threat text-white',
};
export function SeverityBadge({ severity }: { severity: Severity }) {
  return <span className={cn('inline-flex h-5 items-center rounded px-1.5 font-mono text-[10px]', sevTone[severity])}>{severity}</span>;
}

export function DemoBadge() {
  return (
    <span className="inline-flex h-5 items-center rounded bg-l7/15 px-1.5 font-mono text-[10px] font-medium text-l7" title="Synthetic sample data, not real-world intelligence">
      DEMO DATA
    </span>
  );
}
