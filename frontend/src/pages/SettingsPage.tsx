import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useAuth, useMeta, useSession } from '@/api/hooks';
import { Panel } from '@/components/shared/Panel';
import { Segmented } from '@/components/shared/Segmented';
import { VizControls } from '@/components/shared/VizControls';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { RANGES, useFilters, useViz } from '@/stores/filters';
import type { LayerFilter } from '@/types/api';

const ADMIN_STATUS = {
  required: 'The server requires an admin token for changes (alert rules, marking alerts read, manual sync).',
  unset: 'Changes are disabled: the server has no ADMIN_TOKEN set.',
  'not-required': 'Development server without ADMIN_TOKEN: changes are allowed without a token.',
} as const;

function AdminTokenPanel() {
  const meta = useMeta();
  const session = useSession();
  const { login, logout } = useAuth();
  const [value, setValue] = useState('');
  const signedIn = meta.data?.adminToken === 'required' && session.data?.admin;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate(value.trim(), {
      onSuccess: () => {
        setValue('');
        toast.success('Signed in as admin for 7 days');
      },
    });
  };
  const signOut = () => logout.mutate(undefined, { onSuccess: () => toast('Signed out') });
  return (
    <Panel title="Admin access" subtitle="The token is checked once; this browser keeps only a sign-in cookie scripts can't read">
      <p className="mb-2 text-xs text-muted-foreground">{meta.data ? ADMIN_STATUS[meta.data.adminToken] : '—'}</p>
      {signedIn ? (
        <div className="flex items-center gap-2 text-xs">
          <span className="flex-1">Signed in as admin.</span>
          <Button size="xs" type="button" variant="outline" disabled={logout.isPending} onClick={signOut}>Sign out</Button>
        </div>
      ) : meta.data?.adminToken === 'required' ? (
        <form onSubmit={submit} className="flex items-center gap-2">
          <input
            type="password"
            autoComplete="off"
            aria-label="Admin token"
            placeholder="Paste the server ADMIN_TOKEN"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="h-7 flex-1 rounded-md border bg-background/40 px-2 font-mono text-xs"
          />
          <Button size="xs" type="submit" disabled={!value.trim() || login.isPending}>Sign in</Button>
        </form>
      ) : null}
    </Panel>
  );
}

export default function SettingsPage() {
  const meta = useMeta();
  const { layer, setLayer, range, setRange } = useFilters();
  const viz = useViz();
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-3 lg:p-4">
      <h1 className="text-base font-semibold">Settings</h1>
      <Panel title="Defaults" subtitle="Saved in this browser">
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between gap-3">
            <span>Default date range</span>
            <Segmented label="Default date range" value={range} options={RANGES} onChange={setRange} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>Default attack layer</span>
            <Segmented<LayerFilter> label="Default layer" value={layer} onChange={setLayer} options={[{ value: 'ALL', label: 'All' }, { value: 'L3', label: 'L3/4' }, { value: 'L7', label: 'L7' }]} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>Connections drawn on globe / map</span>
            <div className="flex w-56 items-center gap-2">
              <Slider min={10} max={100} step={10} value={[viz.arcLimit]} onValueChange={(v) => viz.setArcLimit(Array.isArray(v) ? v[0] : v)} aria-label="Connection limit" />
              <span className="w-6 font-mono">{viz.arcLimit}</span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>Animation</span>
            <VizControls />
          </div>
          <p className="text-[11px] text-muted-foreground">Animations are reduced automatically when your OS requests reduced motion.</p>
        </div>
      </Panel>
      <AdminTokenPanel />
      <Panel title="Data source">
        <dl className="grid grid-cols-[160px_1fr] gap-y-2 text-xs">
          <dt className="text-muted-foreground">Mode</dt>
          <dd className="font-mono">{meta.data?.mode ?? '—'}</dd>
          <dt className="text-muted-foreground">Sync interval</dt>
          <dd className="font-mono">{meta.data?.syncIntervalMinutes ?? '—'} min (server-side, SYNC_INTERVAL_MINUTES)</dd>
          <dt className="text-muted-foreground">Attribution</dt>
          <dd>
            {meta.data?.attribution.text} ·{' '}
            <a className="text-primary hover:underline" href={meta.data?.attribution.license} target="_blank" rel="noreferrer">license</a>
          </dd>
          <dt className="text-muted-foreground">API documentation</dt>
          <dd><a className="text-primary hover:underline" href="/api/docs" target="_blank" rel="noreferrer">/api/docs (Swagger UI)</a></dd>
        </dl>
        <ul className="mt-3 list-disc space-y-1 pl-4 text-[11px] text-muted-foreground">
          {meta.data?.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      </Panel>
    </div>
  );
}
