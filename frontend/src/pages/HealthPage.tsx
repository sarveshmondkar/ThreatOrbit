import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { useHealth, useTriggerSync } from '@/api/hooks';
import { Panel, Stat } from '@/components/shared/Panel';
import { ErrorState, LoadingBlock } from '@/components/shared/States';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ago, dateTime, DEMO_REASON } from '@/utils/format';

const Dot = ({ ok }: { ok: boolean | null }) => (
  <span className={cn('inline-block size-2 rounded-full', ok === null ? 'bg-muted-foreground' : ok ? 'bg-ok' : 'bg-threat')} aria-label={ok === null ? 'unknown' : ok ? 'healthy' : 'unhealthy'} />
);

export default function HealthPage() {
  const h = useHealth();
  const sync = useTriggerSync();
  if (h.isPending) return <div className="p-4"><LoadingBlock className="h-96" /></div>;
  if (h.isError) return <div className="p-4"><ErrorState error={h.error} onRetry={() => h.refetch()} /></div>;
  const d = h.data;
  const statusTone = d.sync.last?.status === 'SUCCESS' ? 'ok' : d.sync.last?.status === 'FAILED' ? 'threat' : 'l7';

  return (
    <div className="space-y-3 p-3 lg:p-4">
      <div className="flex items-center gap-3">
        <h1 className="text-base font-semibold">System health</h1>
        <span className="font-mono text-[11px] text-muted-foreground">mode {d.mode}</span>
        <Button
          size="xs"
          variant="outline"
          className="ml-auto"
          disabled={sync.isPending}
          onClick={() => sync.mutate(undefined, { onSuccess: () => toast.success('Synchronization queued') })}
        >
          <RefreshCw /> Sync now
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 xl:grid-cols-6">
        <Stat tone={d.mode === 'DEMO' ? (d.cloudflare.configured ? 'threat' : 'l7') : d.cloudflare.reachable === false ? 'threat' : 'ok'} label="Cloudflare Radar API" value={d.mode === 'DEMO' ? { missing: 'Demo mode', rejected: 'Token rejected', unreachable: 'Unreachable' }[d.cloudflare.token as string] ?? 'Demo mode' : d.cloudflare.reachable === false ? 'Failing' : 'Connected'} hint={d.mode === 'DEMO' ? `showing demo data · ${DEMO_REASON[d.cloudflare.token] ?? ''}` : `${d.cloudflare.lastRequestCount} requests, ${d.cloudflare.lastFailedRequests} failed (last sync)`} />
        <Stat label="API latency (avg)" value={d.cloudflare.avgLatencyMs != null ? `${d.cloudflare.avgLatencyMs} ms` : '—'} hint="last sync, incl. retries" />
        <Stat tone={statusTone} label="Last sync" value={d.sync.last?.status ?? '—'} hint={ago(d.sync.last?.startedAt)} />
        <Stat label="Next scheduled sync" value={d.sync.nextAt ? ago(d.sync.nextAt) : '—'} hint={`every ${d.sync.intervalMinutes} min`} />
        <Stat tone={d.freshness.stale ? 'l7' : 'ok'} label="Data freshness" value={d.freshness.stale ? 'Stale' : 'Fresh'} hint={`last success ${ago(d.sync.lastSuccessAt)}`} />
        <Stat label="Cache hit ratio" value={d.cache?.hitRatio != null ? `${(d.cache.hitRatio * 100).toFixed(1)}%` : '—'} hint={d.cache ? `${d.cache.hits} hits / ${d.cache.misses} misses` : 'unavailable'} />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="Dependencies">
          <ul className="space-y-2 text-xs">
            <li className="flex items-center gap-2"><Dot ok={d.database.ok} /> PostgreSQL <span className="ml-auto font-mono text-muted-foreground">{d.database.latencyMs} ms</span></li>
            <li className="flex items-center gap-2"><Dot ok={d.redis.ok} /> Redis <span className="ml-auto font-mono text-muted-foreground">{d.redis.latencyMs} ms</span></li>
            <li className="flex items-center gap-2"><Dot ok={d.worker.enabled ? d.worker.alive : null} /> Background worker <span className="ml-auto font-mono text-muted-foreground">{d.worker.enabled ? (d.worker.alive ? `heartbeat ${ago(d.worker.lastHeartbeat)}` : 'no heartbeat') : 'disabled in this process'}</span></li>
            <li className="flex items-center gap-2"><Dot ok={d.cloudflare.configured ? d.cloudflare.token === 'valid' : null} /> Cloudflare Radar <span className="ml-auto font-mono text-muted-foreground" title={d.cloudflare.tokenDetail ?? undefined}>{d.cloudflare.configured ? `token ${d.cloudflare.token} · checked ${ago(d.cloudflare.tokenCheckedAt)}` : 'no token · demo fixtures'}</span></li>
          </ul>
          {(d.database.error || d.redis.error) && <p className="mt-2 text-[11px] text-threat">{d.database.error ?? d.redis.error}</p>}
        </Panel>
        <Panel title="Job queue">
          {d.worker.queue ? (
            <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
              {Object.entries(d.worker.queue).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground capitalize">{k}</dt>
                  <dd className={cn('text-right font-mono', k === 'failed' && v > 0 && 'text-threat')}>{v}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-xs text-muted-foreground">Queue unavailable</p>
          )}
        </Panel>
        <Panel title="Last synchronization">
          {d.sync.last ? (
            <dl className="grid grid-cols-2 gap-y-1.5 text-xs">
              <dt className="text-muted-foreground">Started</dt><dd className="text-right font-mono">{dateTime(d.sync.last.startedAt)}</dd>
              <dt className="text-muted-foreground">Duration</dt><dd className="text-right font-mono">{d.sync.last.finishedAt ? `${((+new Date(d.sync.last.finishedAt) - +new Date(d.sync.last.startedAt)) / 1000).toFixed(1)} s` : 'running'}</dd>
              <dt className="text-muted-foreground">Snapshots stored</dt><dd className="text-right font-mono">{d.sync.last.snapshotsCreated}</dd>
              <dt className="text-muted-foreground">Series stored</dt><dd className="text-right font-mono">{d.sync.last.seriesCreated}</dd>
              <dt className="text-muted-foreground">Anomalies found</dt><dd className="text-right font-mono">{d.sync.last.anomaliesFound}</dd>
              <dt className="text-muted-foreground">Source</dt><dd className="text-right font-mono">{d.sync.last.source}</dd>
            </dl>
          ) : (
            <p className="text-xs text-muted-foreground">No synchronization has run yet.</p>
          )}
        </Panel>
      </div>

      <Panel title="Failed / partial synchronizations" subtitle="Most recent 10" bodyClassName="p-0">
        {d.sync.recentFailures.length ? (
          <ul className="divide-y">
            {d.sync.recentFailures.map((s) => (
              <li key={s.id} className="px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className={cn('font-mono', s.status === 'FAILED' ? 'text-threat' : 'text-l7')}>{s.status}</span>
                  <span className="font-mono text-muted-foreground">{dateTime(s.startedAt)}</span>
                  <span className="ml-auto font-mono text-muted-foreground">{s.failedRequests}/{s.requestCount} requests failed</span>
                </div>
                {s.error && <pre className="mt-1 overflow-x-auto font-mono text-[10px] whitespace-pre-wrap text-muted-foreground">{s.error}</pre>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 py-4 text-xs text-muted-foreground">No failed synchronizations recorded.</p>
        )}
      </Panel>
    </div>
  );
}
