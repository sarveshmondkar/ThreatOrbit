import { Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useAlertRules, useAlerts, useAnomalyConfig, useDeleteRule, useMarkAlert, useMarkAllRead, useSaveRule } from '@/api/hooks';
import { LayerBadge, SeverityBadge } from '@/components/shared/Badges';
import { CountryName } from '@/components/shared/CountryName';
import { Panel } from '@/components/shared/Panel';
import { Segmented } from '@/components/shared/Segmented';
import { EmptyState, LoadingBlock, QueryView } from '@/components/shared/States';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import type { AlertRule } from '@/types/api';
import { ago, dateTime } from '@/utils/format';

type Draft = Omit<AlertRule, 'id'> & { id?: string };
const EMPTY: Draft = { name: '', scope: 'GLOBAL', layer: null, countryCode: null, zThreshold: 3, cooldownMinutes: 60, enabled: true };
const input = 'h-7 w-full rounded-md border bg-background/40 px-2 text-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

function RuleEditor({ draft, setDraft }: { draft: Draft; setDraft: (d: Draft) => void }) {
  const save = useSaveRule();
  const minZ = useAnomalyConfig().data?.threshold ?? 1;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      { ...draft, countryCode: draft.scope === 'COUNTRY' && draft.countryCode ? draft.countryCode.toUpperCase() : null },
      {
        onSuccess: () => {
          toast.success(draft.id ? 'Rule updated' : 'Rule created');
          setDraft(EMPTY);
        },
      },
    );
  };
  return (
    <form onSubmit={submit} className="space-y-2.5 text-xs">
      <label className="block space-y-1">
        <span className="text-[11px] text-muted-foreground">Name</span>
        <input required maxLength={100} className={input} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className="text-[11px] text-muted-foreground">Scope</span>
          <select className={input} value={draft.scope} onChange={(e) => setDraft({ ...draft, scope: e.target.value as Draft['scope'] })}>
            <option value="GLOBAL">Global series</option>
            <option value="COUNTRY">Country series</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] text-muted-foreground">Layer</span>
          <select className={input} value={draft.layer ?? ''} onChange={(e) => setDraft({ ...draft, layer: (e.target.value || null) as Draft['layer'] })}>
            <option value="">Both</option>
            <option value="L3">Layer 3/4</option>
            <option value="L7">Layer 7</option>
          </select>
        </label>
      </div>
      {draft.scope === 'COUNTRY' && (
        <label className="block space-y-1">
          <span className="text-[11px] text-muted-foreground">Country (ISO code, blank = any watched country)</span>
          <input className={cn(input, 'font-mono uppercase')} maxLength={2} pattern="[A-Za-z]{2}" value={draft.countryCode ?? ''} onChange={(e) => setDraft({ ...draft, countryCode: e.target.value || null })} />
        </label>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className="text-[11px] text-muted-foreground">z-score threshold</span>
          <input type="number" min={minZ} max={20} step={0.1} title={`At least ${minZ}, the detection threshold`} className={cn(input, 'font-mono')} value={draft.zThreshold} onChange={(e) => setDraft({ ...draft, zThreshold: Number(e.target.value) })} />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] text-muted-foreground">Cooldown (minutes)</span>
          <input type="number" min={1} max={10080} className={cn(input, 'font-mono')} value={draft.cooldownMinutes} onChange={(e) => setDraft({ ...draft, cooldownMinutes: Number(e.target.value) })} />
        </label>
      </div>
      <label className="flex items-center gap-2">
        <Switch checked={draft.enabled} onCheckedChange={(c) => setDraft({ ...draft, enabled: Boolean(c) })} aria-label="Rule enabled" /> Enabled
      </label>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={save.isPending}>{draft.id ? 'Save changes' : 'Create rule'}</Button>
        {draft.id && <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(EMPTY)}>Cancel</Button>}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Severity is derived from how far the z-score exceeds the threshold (≥1.2× medium, ≥1.5× high, ≥2× critical). Duplicate alerts
        for the same rule and series are suppressed during the cooldown.
      </p>
    </form>
  );
}

export default function AlertsPage() {
  const [read, setRead] = useState<'all' | 'false' | 'true'>('all');
  const [severity, setSeverity] = useState<string>('all');
  const [page, setPage] = useState(1);
  const alerts = useAlerts({ page, read: read === 'all' ? undefined : read, severity: severity === 'all' ? undefined : severity });
  const rules = useAlertRules();
  const mark = useMarkAlert();
  const markAll = useMarkAllRead();
  const save = useSaveRule();
  const del = useDeleteRule();
  const [draft, setDraft] = useState<Draft>(EMPTY);

  return (
    <div className="grid gap-3 p-3 lg:p-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Panel
        title="Alert history"
        subtitle={`${alerts.data?.meta?.unread ?? 0} unread`}
        actions={<Button size="xs" variant="outline" disabled={markAll.isPending} onClick={() => markAll.mutate(undefined)}>Mark all read</Button>}
        bodyClassName="p-0"
      >
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <Segmented label="Read state" value={read} onChange={(v) => { setRead(v); setPage(1); }} options={[{ value: 'all', label: 'All' }, { value: 'false', label: 'Unread' }, { value: 'true', label: 'Read' }]} />
          <Segmented label="Severity" value={severity} onChange={(v) => { setSeverity(v); setPage(1); }} options={['all', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']} />
        </div>
        <QueryView query={alerts} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No alerts match" />} loading={<LoadingBlock rows={8} className="p-3" />}>
          {(d) => (
            <>
              <ul className="divide-y">
                {d.data.map((a) => (
                  <li key={a.id} className={cn('flex gap-3 px-3 py-2.5', !a.read && 'bg-accent/30')}>
                    <div className="pt-0.5"><SeverityBadge severity={a.severity} /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-medium">{a.title}</span>
                        {a.layer && <LayerBadge layer={a.layer} />}
                        {a.countryCode && <CountryName code={a.countryCode} />}
                        <span className="font-mono text-[10px] text-muted-foreground">{a.type}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">{a.message}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">{dateTime(a.createdAt)} · {ago(a.createdAt)}</p>
                    </div>
                    <Button size="xs" variant="ghost" onClick={() => mark.mutate({ id: a.id, read: !a.read })}>
                      {a.read ? 'Mark unread' : 'Mark read'}
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="flex items-center justify-end gap-2 border-t px-3 py-2 text-[11px]">
                <span className="text-muted-foreground">Page {d.meta?.page} of {Math.max(d.meta?.totalPages ?? 1, 1)}</span>
                <Button size="xs" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</Button>
                <Button size="xs" variant="outline" disabled={page >= (d.meta?.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </>
          )}
        </QueryView>
      </Panel>

      <div className="space-y-3">
        <Panel title="Alert rules" bodyClassName="p-0">
          <QueryView query={rules} isEmpty={(d) => d.length === 0} empty={<EmptyState title="No rules" />} loading={<LoadingBlock rows={3} className="p-3" />}>
            {(d) => (
              <ul className="divide-y">
                {d.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-xs">
                    <Switch checked={r.enabled} onCheckedChange={(c) => save.mutate({ ...r, enabled: Boolean(c) })} aria-label={`Enable ${r.name}`} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{r.name}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {r.scope}{r.scope === 'COUNTRY' ? `:${r.countryCode ?? 'any'}` : ''} · {r.layer ?? 'L3+L7'} · z≥{r.zThreshold} · cooldown {r.cooldownMinutes}m
                      </p>
                    </div>
                    <button type="button" aria-label={`Edit ${r.name}`} className="text-muted-foreground hover:text-foreground" onClick={() => setDraft(r)}>
                      <Pencil className="size-3.5" />
                    </button>
                    <button type="button" aria-label={`Delete ${r.name}`} className="text-muted-foreground hover:text-threat" onClick={() => { if (confirm(`Delete rule "${r.name}"?`)) del.mutate(r.id); }}>
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </QueryView>
        </Panel>
        <Panel title={draft.id ? 'Edit rule' : 'New rule'}>
          <RuleEditor draft={draft} setDraft={setDraft} />
        </Panel>
      </div>
    </div>
  );
}
