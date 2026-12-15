import 'dotenv/config';
import { z } from 'zod';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(4000),
    /** Reverse proxies in front of the backend, so rate limits see the real client IP (nginx = 1, Caddy + nginx = 2). */
    TRUST_PROXY: z.coerce.number().int().min(0).default(1),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    LOG_LEVEL: z.string().default('info'),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().default('redis://localhost:6379'),
    CLOUDFLARE_API_TOKEN: z.string().optional().default(''),
    /** Required on every write request (alert rules, read state, manual sync). Unset: writes are open in dev, refused in production. */
    ADMIN_TOKEN: z.string().optional().default(''),
    CLOUDFLARE_API_BASE: z.string().url().default('https://api.cloudflare.com/client/v4'),
    CLOUDFLARE_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
    RUN_WORKER: z
      .string()
      .default('true')
      .transform((v) => v === 'true'),
    SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(1).default(5),
    ANOMALY_COUNTRY_COUNT: z.coerce.number().int().min(0).max(20).default(5),
    ANOMALY_WINDOW: z.coerce.number().int().min(4).default(24),
    ANOMALY_Z_THRESHOLD: z.coerce.number().positive().default(3),
    ANOMALY_MIN_POINTS: z.coerce.number().int().min(3).default(12),
    /** Stored snapshots and sync logs older than this are deleted after each sync. */
    RETENTION_DAYS: z.coerce.number().int().min(1).default(30),
  })
  // A short admin token can be guessed; refuse to start a production server with one.
  .refine((e) => e.NODE_ENV !== 'production' || e.ADMIN_TOKEN === '' || e.ADMIN_TOKEN.length >= 32, {
    path: ['ADMIN_TOKEN'],
    message: 'ADMIN_TOKEN must be at least 32 characters in production (openssl rand -hex 32)',
  });

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration', z.treeifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
/** Whether a token is configured; whether it works is decided at runtime (integrations/cloudflare/source.ts). */
export const hasToken = env.CLOUDFLARE_API_TOKEN.trim() !== '';
