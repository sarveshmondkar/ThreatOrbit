import { useHealth } from '@/api/hooks';
import type { SocketStatus } from '@/hooks/useSocket';
import { cn } from '@/lib/utils';
import { ago } from '@/utils/format';

/** Shows upstream data freshness (last successful sync) and the live-update channel state. */
export function SyncIndicator({ socket }: { socket: SocketStatus }) {
  const { data } = useHealth();
  const stale = data?.freshness.stale ?? true;
  const tone = !data ? 'bg-muted-foreground' : stale ? 'bg-l7' : 'bg-ok';
  const label = !data ? 'Checking…' : stale ? 'Data stale' : 'Data fresh';
  return (
    <div
      className="hidden h-7 items-center gap-2 rounded-md border px-2 text-[11px] whitespace-nowrap xl:flex"
      title={`Last successful sync: ${data?.freshness.lastCheckedAt ?? 'never'}\nNext sync: ${data?.sync.nextAt ?? 'unknown'}\nLive channel: ${socket}`}
    >
      <span className={cn('size-1.5 rounded-full', tone)} aria-hidden />
      <span>{label}</span>
      <span className="font-mono text-muted-foreground">{ago(data?.freshness.lastCheckedAt)}</span>
      <span className={cn('ml-1 font-mono text-[10px]', socket === 'connected' ? 'text-ok' : 'text-l7')}>
        {socket === 'connected' ? 'LIVE' : socket === 'connecting' ? 'CONNECTING' : 'OFFLINE'}
      </span>
    </div>
  );
}
