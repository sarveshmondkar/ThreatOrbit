import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCountryLookup } from '@/hooks/useCountryLookup';
import { cn } from '@/lib/utils';

/** Accessible combobox for picking a country (used by global search, globe, map, intel page). */
export function CountrySearch({
  onSelect,
  placeholder = 'Search country…',
  className,
  shortcut,
}: {
  onSelect: (code: string) => void;
  placeholder?: string;
  className?: string;
  shortcut?: boolean;
}) {
  const { list } = useCountryLookup();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!shortcut) return;
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [shortcut]);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return list.filter((c) => c.code.toLowerCase() === s || c.name.toLowerCase().includes(s)).slice(0, 8);
  }, [q, list]);

  const pick = (code: string) => {
    onSelect(code);
    setQ('');
    setOpen(false);
    input.current?.blur();
  };

  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        ref={input}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="country-search-list"
        aria-label="Search country"
        value={q}
        placeholder={placeholder}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, results.length - 1));
          else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
          else if (e.key === 'Enter' && results[active]) pick(results[active].code);
          else if (e.key === 'Escape') setOpen(false);
        }}
        className="h-7 w-full rounded-md border bg-background/40 pr-10 pl-7 text-xs placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      />
      {shortcut && (
        <kbd className="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 rounded border px-1 font-mono text-[10px] text-muted-foreground">
          Ctrl K
        </kbd>
      )}
      {open && results.length > 0 && (
        <ul id="country-search-list" role="listbox" className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border bg-popover py-1 shadow-lg">
          {results.map((c, i) => (
            <li
              key={c.code}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(c.code);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn('flex cursor-pointer items-center gap-2 px-2 py-1.5 text-xs', i === active && 'bg-accent')}
            >
              <span className="flex-1 truncate">{c.name}</span>
              <span className="font-mono text-[10px] text-muted-foreground">{c.code}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
