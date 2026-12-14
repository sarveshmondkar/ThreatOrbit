import { z } from 'zod';

// Shapes verified against https://developers.cloudflare.com/api/resources/radar/subresources/attacks/
// Unknown extra fields are tolerated (loose) so upstream additions do not break ingestion.

export const metaSchema = z.looseObject({
  dateRange: z.array(z.object({ startTime: z.string(), endTime: z.string() })).min(1),
  lastUpdated: z.string().optional(),
  normalization: z.string().optional(),
  aggInterval: z.string().optional(),
});

const numeric = z
  .union([z.string(), z.number()])
  .transform((v) => Number(v))
  .pipe(z.number().finite());

export const topLocationItem = z.looseObject({
  originCountryAlpha2: z.string().length(2).optional(),
  originCountryName: z.string().optional(),
  targetCountryAlpha2: z.string().length(2).optional(),
  targetCountryName: z.string().optional(),
  rank: z.number().int().optional(),
  value: numeric,
});

export const topResultSchema = z.looseObject({ meta: metaSchema, top_0: z.array(topLocationItem) });

export const summaryResultSchema = z.looseObject({
  meta: metaSchema,
  summary_0: z.record(z.string(), numeric),
});

export const seriesSchema = z.object({ timestamps: z.array(z.string()), values: z.array(numeric) });

/** /timeseries returns { meta, <seriesName>: { timestamps, values } }; series key is serie_0 by default. */
export const timeseriesResultSchema = z.looseObject({ meta: metaSchema }).transform((r, ctx) => {
  const key = Object.keys(r).find((k) => k !== 'meta');
  const parsed = key ? seriesSchema.safeParse((r as Record<string, unknown>)[key]) : undefined;
  if (!parsed?.success) {
    ctx.addIssue({ code: 'custom', message: 'missing timeseries data' });
    return z.NEVER;
  }
  if (parsed.data.timestamps.length !== parsed.data.values.length) {
    ctx.addIssue({ code: 'custom', message: 'timestamps/values length mismatch' });
    return z.NEVER;
  }
  return { meta: r.meta, series: parsed.data };
});

/** /timeseries_groups/{dim}: serie_0 = { timestamps, <group>: values[] } */
export const timeseriesGroupsResultSchema = z.looseObject({
  meta: metaSchema,
  serie_0: z.looseObject({ timestamps: z.array(z.string()) }),
});

export const envelopeSchema = z.object({
  success: z.boolean(),
  result: z.unknown(),
  errors: z.array(z.object({ message: z.string() }).loose()).optional(),
});

export type RadarMeta = z.infer<typeof metaSchema>;
export type TopItem = z.infer<typeof topLocationItem>;
