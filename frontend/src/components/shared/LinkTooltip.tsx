import { useCountryLookup } from '@/hooks/useCountryLookup';
import { pct } from '@/utils/format';
import { linksForCountry, type Link } from '@/features/viz';
import { LayerBadge } from './Badges';

/** Hover card for a country on the globe/map: observed connections in the current view. */
export function CountryTooltip({ code, links, x, y }: { code: string; links: Link[]; x: number; y: number }) {
  const { name } = useCountryLookup();
  const { incoming, outgoing } = linksForCountry(links, code);
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 w-64 rounded-md border bg-popover/95 p-2.5 text-xs shadow-lg backdrop-blur"
      style={{ left: Math.max(8, x + 14), top: Math.max(8, y + 14) }}
    >
      <div className="mb-1.5 flex items-center gap-1.5 font-medium">
        {name(code)} <span className="font-mono text-[10px] text-muted-foreground">{code}</span>
      </div>
      {!incoming.length && !outgoing.length && <p className="text-muted-foreground">No connections in the current view.</p>}
      {[
        ['Observed origins → here', incoming, 'origin'],
        ['Here → observed targets', outgoing, 'target'],
      ].map(([title, list, side]) =>
        (list as Link[]).length ? (
          <div key={title as string} className="mt-1">
            <p className="text-[10px] text-muted-foreground">{title as string}</p>
            {(list as Link[]).slice(0, 4).map((l) => {
              const other = side === 'origin' ? l.origin.code : l.target.code;
              return (
                <div key={`${l.layer}${l.origin.code}${l.target.code}`} className="flex items-center gap-1.5 py-0.5">
                  <LayerBadge layer={l.layer} />
                  <span className="flex-1 truncate">{name(other)}</span>
                  <span className="font-mono tabular">{pct(l.value, 2)}</span>
                </div>
              );
            })}
          </div>
        ) : null,
      )}
      <p className="mt-1.5 text-[10px] text-muted-foreground">Share of the layer's mitigated attacks · marker at approximate country center</p>
    </div>
  );
}
