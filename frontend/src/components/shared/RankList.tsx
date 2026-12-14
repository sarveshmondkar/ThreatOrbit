import { cn } from '@/lib/utils';
import { pct } from '@/utils/format';
import { CountryName } from './CountryName';

/** Ranked share bars; widths are relative to the list maximum. Values are shares, never counts. */
export function RankList({
  items,
  tone = 'l3',
  limit = 10,
}: {
  items: { code: string; value: number }[];
  tone?: 'l3' | 'l7' | 'threat';
  limit?: number;
}) {
  const max = Math.max(...items.map((i) => i.value), 0.0001);
  const bar = { l3: 'bg-l3/25', l7: 'bg-l7/25', threat: 'bg-threat/25' }[tone];
  return (
    <ol className="space-y-1">
      {items.slice(0, limit).map((i, idx) => (
        <li key={i.code} className="relative flex h-7 items-center gap-2 overflow-hidden rounded-sm px-2 text-xs">
          <span className={cn('absolute inset-y-0 left-0', bar)} style={{ width: `${(i.value / max) * 100}%` }} aria-hidden />
          <span className="relative w-4 font-mono text-[10px] text-muted-foreground">{idx + 1}</span>
          <span className="relative min-w-0 flex-1">
            <CountryName code={i.code} />
          </span>
          <span className="relative font-mono tabular">{pct(i.value)}</span>
        </li>
      ))}
    </ol>
  );
}
