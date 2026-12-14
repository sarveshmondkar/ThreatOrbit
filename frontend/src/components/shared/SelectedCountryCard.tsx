import { X } from 'lucide-react';
import { Link } from 'react-router';
import { linksForCountry, type Link as VizLink } from '@/features/viz';
import { useCountryLookup } from '@/hooks/useCountryLookup';
import { pct } from '@/utils/format';
import { LayerBadge } from './Badges';
import { EmptyState } from './States';

/** Origin/destination breakdown for the selected country within the currently displayed links. */
export function SelectedCountryCard({ code, links, onClear }: { code: string | null; links: VizLink[]; onClear: () => void }) {
  const { name, get } = useCountryLookup();
  if (!code) return <EmptyState title="No country selected">Click a marker or country, or use search.</EmptyState>;
  const c = get(code);
  const { incoming, outgoing } = linksForCountry(links, code);
  const row = (l: VizLink, other: string) => (
    <li key={`${l.layer}${l.origin.code}${l.target.code}`} className="flex items-center gap-1.5 py-1 text-xs">
      <LayerBadge layer={l.layer} />
      <span className="flex-1 truncate">{name(other)}</span>
      <span className="font-mono tabular">{pct(l.value, 2)}</span>
    </li>
  );
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{name(code)}</p>
          <p className="font-mono text-[10px] text-muted-foreground">
            {code} · approx. center {c?.lat?.toFixed(1)}, {c?.lng?.toFixed(1)}
          </p>
        </div>
        <button type="button" onClick={onClear} aria-label="Clear selection" className="text-muted-foreground hover:text-foreground">
          <X className="size-4" />
        </button>
      </div>
      <div>
        <p className="text-[11px] text-muted-foreground">Incoming — observed origins</p>
        {incoming.length ? <ul>{incoming.slice(0, 8).map((l) => row(l, l.origin.code))}</ul> : <p className="py-1 text-xs text-muted-foreground">none in view</p>}
      </div>
      <div>
        <p className="text-[11px] text-muted-foreground">Outgoing — observed targets</p>
        {outgoing.length ? <ul>{outgoing.slice(0, 8).map((l) => row(l, l.target.code))}</ul> : <p className="py-1 text-xs text-muted-foreground">none in view</p>}
      </div>
      <Link to={`/countries/${code}`} className="block text-[11px] text-primary hover:underline">
        Open country intelligence →
      </Link>
    </div>
  );
}
