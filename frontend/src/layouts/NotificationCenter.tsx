import { Bell } from 'lucide-react';
import { Link } from 'react-router';
import { useAlerts, useMarkAlert, useMarkAllRead } from '@/api/hooks';
import { SeverityBadge } from '@/components/shared/Badges';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { ago } from '@/utils/format';

export function NotificationCenter() {
  const q = useAlerts({ page: 1, pageSize: 8 });
  const unread = Number(q.data?.meta?.unread ?? 0);
  const mark = useMarkAlert();
  const markAll = useMarkAllRead();

  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Notifications, ${unread} unread`}
        className="relative inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Bell className="size-4" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-threat px-1 font-mono text-[9px] leading-4 text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 gap-0 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-xs font-medium">Notifications</span>
          <button type="button" className="text-[11px] text-primary hover:underline disabled:opacity-40" disabled={!unread || markAll.isPending} onClick={() => markAll.mutate(undefined)}>
            Mark all read
          </button>
        </div>
        <ul className="max-h-96 overflow-y-auto">
          {q.data?.data.length === 0 && <li className="px-3 py-6 text-center text-xs text-muted-foreground">No alerts yet</li>}
          {q.data?.data.map((a) => (
            <li key={a.id} className={cn('border-b px-3 py-2 last:border-0', !a.read && 'bg-accent/40')}>
              <div className="flex items-center gap-2">
                <SeverityBadge severity={a.severity} />
                <span className="flex-1 truncate text-xs">{a.title}</span>
                {!a.read && (
                  <button type="button" className="text-[10px] text-muted-foreground hover:text-foreground" onClick={() => mark.mutate({ id: a.id, read: true })}>
                    mark read
                  </button>
                )}
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{a.message}</p>
              <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">{ago(a.createdAt)}</p>
            </li>
          ))}
        </ul>
        <Link to="/alerts" className="block border-t px-3 py-2 text-center text-[11px] text-primary hover:underline">
          Open alert center
        </Link>
      </PopoverContent>
    </Popover>
  );
}
