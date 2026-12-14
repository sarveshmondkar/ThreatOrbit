import { cn } from '@/lib/utils';

/** Compact radio-group style toggle (keyboard accessible via native buttons + aria-pressed). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: readonly (T | { value: T; label: string })[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn('inline-flex h-7 items-center rounded-md border bg-background/40 p-0.5', className)}>
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        const l = typeof o === 'string' ? o : o.label;
        return (
          <button
            key={v}
            type="button"
            aria-pressed={v === value}
            onClick={() => onChange(v)}
            className={cn(
              'h-full rounded-[5px] px-2 font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              v === value && 'bg-accent text-foreground',
            )}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}
