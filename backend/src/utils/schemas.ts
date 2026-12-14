import { z } from 'zod';

export const layerSchema = z.enum(['L3', 'L7']);
export const layerOrAll = z.enum(['L3', 'L7', 'ALL']).default('ALL');
export const countryCode = z
  .string()
  .transform((s) => s.toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{2}$/, 'Expected ISO 3166-1 alpha-2 code'));

/** Radar accepts <n>d up to 364d and <n>w up to 52w. */
export const dateRangeSchema = z
  .string()
  .regex(/^(\d{1,3}d|\d{1,2}w)$/, 'Use e.g. 1d, 7d, 28d, 12w')
  .refine(
    (v) =>
      v.endsWith('d')
        ? +v.slice(0, -1) >= 1 && +v.slice(0, -1) <= 364
        : +v.slice(0, -1) >= 1 && +v.slice(0, -1) <= 52,
    'Out of supported range',
  )
  .default('7d');

export const isoDate = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
