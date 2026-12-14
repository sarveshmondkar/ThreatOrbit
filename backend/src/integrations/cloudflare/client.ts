import axios, { AxiosError, type AxiosInstance } from 'axios';
import type { ZodType } from 'zod';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { envelopeSchema } from './schemas.js';

export class RadarError extends Error {
  constructor(
    message: string,
    public status?: number,
    public retryable = false,
  ) {
    super(message);
  }
}

export type RadarParams = Record<string, string | number | undefined>;

/** Raw transport: returns the `result` object of the Cloudflare envelope. */
export interface RadarTransport {
  get(path: string, params: RadarParams): Promise<unknown>;
}

export interface RequestStats {
  requests: number;
  failures: number;
  totalLatencyMs: number;
}
export const newStats = (): RequestStats => ({ requests: 0, failures: 0, totalLatencyMs: 0 });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Exponential backoff with jitter; honours Retry-After on 429. */
export function backoffDelay(attempt: number, retryAfterHeader?: string | null) {
  const retryAfter = Number(retryAfterHeader);
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(retryAfter * 1000, 60_000);
  return Math.min(500 * 2 ** attempt, 10_000) + Math.floor(Math.random() * 250);
}

export class CloudflareRadarTransport implements RadarTransport {
  private http: AxiosInstance;

  constructor(
    token: string,
    private stats: RequestStats = newStats(),
    private maxRetries = 3,
  ) {
    this.http = axios.create({
      baseURL: `${env.CLOUDFLARE_API_BASE}/radar`,
      timeout: env.CLOUDFLARE_TIMEOUT_MS,
      headers: { Authorization: `Bearer ${token}` },
    });
  }

  async get(path: string, params: RadarParams): Promise<unknown> {
    const clean = Object.fromEntries(
      Object.entries({ ...params, format: 'JSON' }).filter(([, v]) => v !== undefined),
    );
    for (let attempt = 0; ; attempt++) {
      const started = Date.now();
      this.stats.requests++;
      let res;
      try {
        res = await this.http.get(path, { params: clean });
      } catch (err) {
        this.stats.totalLatencyMs += Date.now() - started;
        const ax = err as AxiosError<{ errors?: { message: string }[] }>;
        const status = ax.response?.status;
        const retryable = !ax.response || status === 429 || (status !== undefined && status >= 500);
        if (retryable && attempt < this.maxRetries) {
          const delay = backoffDelay(attempt, ax.response?.headers?.['retry-after'] as string | undefined);
          logger.warn({ path, status, attempt, delay }, 'radar request failed, retrying');
          await sleep(delay);
          continue;
        }
        this.stats.failures++;
        const msg = ax.response?.data?.errors?.map((e) => e.message).join('; ') || (err as Error).message;
        throw new RadarError(`${path}: ${msg}`, status, retryable);
      }
      this.stats.totalLatencyMs += Date.now() - started;
      // Cloudflare answered: a refusal or an unexpected body will not change on retry.
      const env = envelopeSchema.safeParse(res.data);
      if (!env.success || !env.data.success) {
        this.stats.failures++;
        const msg = env.success
          ? env.data.errors?.map((e) => e.message).join('; ') || 'request refused'
          : 'unexpected response format';
        throw new RadarError(`${path}: ${msg}`, res.status);
      }
      return env.data.result;
    }
  }
}

export async function fetchValidated<T extends ZodType>(
  transport: RadarTransport,
  path: string,
  params: RadarParams,
  schema: T,
) {
  const raw = await transport.get(path, params);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new RadarError(`${path}: unexpected response shape (${parsed.error.message})`);
  return parsed.data as import('zod').infer<T>;
}
