import { COUNTRIES } from '../constants/countries.js';
import { prisma } from '../lib/prisma.js';

const DEFAULT_RULES = [
  {
    name: 'Global Layer 3/4 spike',
    scope: 'GLOBAL' as const,
    layer: 'L3' as const,
    zThreshold: 3,
    cooldownMinutes: 120,
  },
  {
    name: 'Global Layer 7 spike',
    scope: 'GLOBAL' as const,
    layer: 'L7' as const,
    zThreshold: 3,
    cooldownMinutes: 120,
  },
  // COUNTRY scope with no countryCode = any watched country (top targets + countries with their own rules).
  {
    name: 'Watched country spike',
    scope: 'COUNTRY' as const,
    layer: null,
    zThreshold: 3.5,
    cooldownMinutes: 180,
  },
];

/** Idempotent: inserts missing countries and default rules; never overwrites user-edited rules. */
export async function seedReferenceData() {
  const countries = await prisma.country.createMany({ data: COUNTRIES, skipDuplicates: true });
  let rules = 0;
  if ((await prisma.alertRule.count()) === 0)
    rules = (await prisma.alertRule.createMany({ data: DEFAULT_RULES })).count;
  return { countries: countries.count, rules };
}
