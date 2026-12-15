import { AlertTriangle, Inbox, LoaderCircle, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/** Placeholder while data loads. role=status so screen readers hear "Loading" instead of silence. */
export function LoadingBlock({ className, rows = 0, label = 'Loading' }: { className?: string; rows?: number; label?: string }) {
  if (!rows) return <Skeleton role="status" aria-label={label} className={cn('h-48 w-full', className)} />;
  return (
    <div role="status" aria-label={label} className={cn('space-y-2', className)}>
      {Array.from({ length: rows }, (_, i) => (
        // Slightly uneven widths read as a list rather than a solid block.
        <Skeleton key={i} className="h-6" style={{ width: `${100 - (i % 3) * 12}%` }} />
      ))}
    </div>
  );
}

/** Loader for the globe and map: covers the area until the visual has actually drawn. */
export function VizLoader({ label, className }: { label: string; className?: string }) {
  return (
    <div role="status" className={cn('absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background text-muted-foreground', className)}>
      <LoaderCircle className="size-5 animate-spin" aria-hidden />
      <span className="text-[11px]">{label}</span>
    </div>
  );
}

/** Page-shaped placeholder (stat row + panels) so content doesn't jump when it arrives. */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading page" className="space-y-3 p-3 lg:p-4">
      <Skeleton className="h-5 w-48" />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-[74px]" />
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}

export function EmptyState({ title, children, className }: { title: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-1.5 py-8 text-center', className)}>
      <Inbox className="size-5 text-muted-foreground" aria-hidden />
      <p className="text-sm text-foreground">{title}</p>
      {children && <div className="max-w-sm text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cn('flex flex-col items-center justify-center gap-2 py-8 text-center', className)}>
      <AlertTriangle className="size-5 text-threat" aria-hidden />
      <p className="max-w-md text-xs text-muted-foreground">{error instanceof Error ? error.message : 'Something went wrong'}</p>
      {onRetry && (
        <Button size="xs" variant="outline" onClick={onRetry}>
          <RefreshCw /> Retry
        </Button>
      )}
    </div>
  );
}

/** Renders loading / error / empty / content for a TanStack query result. */
export function QueryView<T>({
  query,
  empty,
  isEmpty,
  loading,
  children,
}: {
  query: { data: T | undefined; isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  empty?: ReactNode;
  isEmpty?: (d: T) => boolean;
  loading?: ReactNode;
  children: (d: T) => ReactNode;
}) {
  if (query.isPending) return <>{loading ?? <LoadingBlock />}</>;
  if (query.isError || query.data === undefined) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (isEmpty?.(query.data)) return <>{empty ?? <EmptyState title="No data for this selection" />}</>;
  return <>{children(query.data)}</>;
}

export function DataNote({ children }: { children: ReactNode }) {
  return <p className="text-[11px] leading-relaxed text-muted-foreground">{children}</p>;
}
