import { useMemo } from 'react';
import { useCountries } from '@/api/hooks';
import type { Country } from '@/types/api';

export function useCountryLookup() {
  const { data } = useCountries();
  return useMemo(() => {
    const map = new Map<string, Country>((data ?? []).map((c) => [c.code, c]));
    return {
      list: data ?? [],
      get: (code: string) => map.get(code),
      name: (code: string) => map.get(code)?.name ?? code,
    };
  }, [data]);
}
