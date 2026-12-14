import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** The basic dense container used everywhere instead of rounded marketing cards. */
export function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn('flex min-w-0 flex-col rounded-md border bg-panel', className)}>
      {(title || actions) && (
        <header className="flex min-h-10 items-center justify-between gap-3 border-b px-3 py-2">
          <div className="min-w-0">
            {title && <h2 className="truncate text-[13px] font-medium text-foreground">{title}</h2>}
            {subtitle && <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={cn('min-h-0 flex-1 p-3', bodyClassName)}>{children}</div>
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'default' | 'l3' | 'l7' | 'threat' | 'ok';
}) {
  const tones = { default: 'text-foreground', l3: 'text-l3', l7: 'text-l7', threat: 'text-threat', ok: 'text-ok' };
  return (
    <div className="min-w-0 rounded-md border bg-panel px-3 py-2.5">
      <div className="truncate text-[11px] text-muted-foreground">{label}</div>
      <div className={cn('mt-1 truncate font-mono text-xl tabular', tones[tone])}>{value}</div>
      {hint && <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}
