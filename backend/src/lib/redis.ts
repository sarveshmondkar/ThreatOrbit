import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import { logger } from './logger.js';

/** BullMQ requires maxRetriesPerRequest: null (retry forever) on its connections. */
export const createRedis = (maxRetriesPerRequest: number | null = null) => {
  const client = new Redis(env.REDIS_URL, { maxRetriesPerRequest });
  client.on('error', (err) => logger.warn({ err: err.message }, 'redis error'));
  return client;
};

// Cache, budget and status calls must fail fast when Redis is down, not wait forever like BullMQ's.
export const redis = createRedis(2);

const STATS_KEY = 'threatorbit:cache:stats';

/** Read-through cache shared by every connected user, with hit/miss counters for the health page. */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const hit = await redis.get(key).catch(() => null);
  if (hit !== null) {
    void redis.hincrby(STATS_KEY, 'hits', 1).catch(() => undefined);
    return JSON.parse(hit) as T;
  }
  void redis.hincrby(STATS_KEY, 'misses', 1).catch(() => undefined);
  const value = await load();
  await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds).catch(() => undefined);
  return value;
}

export async function cacheStats() {
  const s = await redis.hgetall(STATS_KEY);
  const hits = Number(s.hits ?? 0);
  const misses = Number(s.misses ?? 0);
  return { hits, misses, hitRatio: hits + misses === 0 ? null : hits / (hits + misses) };
}

export const EVENTS_CHANNEL = 'threatorbit:events';
export const WORKER_HEARTBEAT_KEY = 'threatorbit:worker:heartbeat';
