import { Link } from 'react-router';
import { useCountryLookup } from '@/hooks/useCountryLookup';

export function CountryName({ code, link = true }: { code: string; link?: boolean }) {
  const { name } = useCountryLookup();
  const inner = (
    <>
      <span className="truncate">{name(code)}</span>
      <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">{code}</span>
    </>
  );
  return link ? (
    <Link to={`/countries/${code}`} className="inline-flex min-w-0 items-center hover:text-primary focus-visible:underline focus-visible:outline-none">
      {inner}
    </Link>
  ) : (
    <span className="inline-flex min-w-0 items-center">{inner}</span>
  );
}
