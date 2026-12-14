import { Maximize2, Menu, Minimize2, Orbit, X } from 'lucide-react';
import { Suspense, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { useMeta } from '@/api/hooks';
import { CountrySearch } from '@/components/shared/CountrySearch';
import { Segmented } from '@/components/shared/Segmented';
import { LoadingBlock } from '@/components/shared/States';
import { useFullscreen } from '@/hooks/useFullscreen';
import { useLiveUpdates } from '@/hooks/useSocket';
import { cn } from '@/lib/utils';
import { RANGES, useFilters } from '@/stores/filters';
import type { LayerFilter } from '@/types/api';
import { DEMO_REASON } from '@/utils/format';
import { NAV } from './nav';
import { NotificationCenter } from './NotificationCenter';
import { SyncIndicator } from './SyncIndicator';

const LAYERS: { value: LayerFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'L3', label: 'L3/4' },
  { value: 'L7', label: 'L7' },
];

export function AppLayout() {
  const { status } = useLiveUpdates();
  const meta = useMeta();
  const { layer, setLayer, range, setRange, setCountry } = useFilters();
  const fs = useFullscreen();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex h-dvh overflow-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded focus:bg-primary focus:px-2 focus:py-1 focus:text-primary-foreground">
        Skip to content
      </a>

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-56 shrink-0 flex-col border-r bg-sidebar transition-transform lg:static lg:translate-x-0',
          menuOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-12 items-center gap-2 border-b px-4">
          <Orbit className="size-5 text-primary" aria-hidden />
          <span className="text-sm font-semibold tracking-tight">ThreatOrbit</span>
          <button type="button" className="ml-auto lg:hidden" aria-label="Close menu" onClick={() => setMenuOpen(false)}>
            <X className="size-4" />
          </button>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto p-2">
          <ul className="space-y-0.5">
            {NAV.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={to === '/'}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                      isActive && 'bg-sidebar-accent text-sidebar-foreground',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon className={cn('size-4', isActive ? 'text-primary' : 'text-muted-foreground')} aria-hidden />
                      {label}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="border-t p-3 text-[10px] leading-relaxed text-muted-foreground">
          {meta.data?.mode === 'DEMO' ? (
            <span className="text-l7">Demo mode · synthetic fixtures</span>
          ) : (
            <span>Live · Cloudflare Radar</span>
          )}
          <br />
          <a href={meta.data?.attribution.source ?? 'https://radar.cloudflare.com/'} target="_blank" rel="noreferrer" className="hover:text-foreground">
            Data © Cloudflare Radar
          </a>{' '}
          ·{' '}
          <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noreferrer" className="hover:text-foreground">
            CC BY-NC 4.0
          </a>
        </div>
      </aside>
      {menuOpen && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setMenuOpen(false)} aria-hidden />}

      <div className="flex min-w-0 flex-1 flex-col">
        {meta.data?.mode === 'DEMO' && (
          <div role="status" className="border-b border-l7/30 bg-l7/10 px-4 py-1.5 text-center text-[11px] text-l7">
            DEMO MODE — {DEMO_REASON[meta.data.token] ?? 'Cloudflare data is unavailable'}. All figures come from bundled
            synthetic fixtures and are not real-world threat intelligence. Live data returns automatically once the token works.
          </div>
        )}
        <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
          <button type="button" className="lg:hidden" aria-label="Open menu" onClick={() => setMenuOpen(true)}>
            <Menu className="size-4" />
          </button>
          <CountrySearch shortcut className="w-full max-w-64" placeholder="Search countries…" onSelect={(c) => {
            setCountry(c);
            navigate(`/countries/${c}`);
          }} />
          <div className="ml-auto flex items-center gap-2">
            <Segmented label="Date range" value={range} options={RANGES} onChange={setRange} className="hidden sm:inline-flex" />
            <Segmented label="Attack layer" value={layer} options={LAYERS} onChange={setLayer} />
            <SyncIndicator socket={status} />
            <NotificationCenter />
            <button
              type="button"
              onClick={fs.toggle}
              aria-label={fs.active ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="hidden size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground sm:inline-flex"
            >
              {fs.active ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </button>
          </div>
        </header>
        <main id="main" className="bg-grid min-h-0 flex-1 overflow-y-auto">
          <Suspense fallback={<div className="p-4"><LoadingBlock className="h-96" /></div>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
