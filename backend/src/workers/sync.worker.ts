import { Queue, Worker } from 'bullmq';
import { env } from '../config/env.js';
import { runSync } from '../jobs/sync.job.js';
import { logger } from '../lib/logger.js';
import { createRedis, redis, WORKER_HEARTBEAT_KEY } from '../lib/redis.js';

export const SYNC_QUEUE = 'radar-sync';
export const SYNC_SCHEDULER_ID = 'radar-sync-every-n-minutes';

export const syncQueue = new Queue(SYNC_QUEUE, { connection: createRedis() });

/**
 * One scheduler id => at most one repeatable job regardless of how many API/worker processes start,
 * and concurrency 1 => syncs never overlap. Upstream data is fetched once per interval for all users.
 */
export async function startSyncWorker() {
  await syncQueue.upsertJobScheduler(
    SYNC_SCHEDULER_ID,
    { every: env.SYNC_INTERVAL_MINUTES * 60_000 },
    {
      name: 'sync',
      opts: {
        removeOnComplete: 100,
        removeOnFail: 200,
        attempts: 2,
        backoff: { type: 'exponential', delay: 30_000 },
      },
    },
  );
  const worker = new Worker(SYNC_QUEUE, async () => (await runSync()).id, {
    connection: createRedis(),
    concurrency: 1,
  });
  worker.on('failed', (job, err) => logger.error({ jobId: job?.id, err: err.message }, 'sync job failed'));

  const beat = () =>
    redis.set(WORKER_HEARTBEAT_KEY, new Date().toISOString(), 'EX', 90).catch(() => undefined);
  void beat();
  const timer = setInterval(beat, 30_000);
  logger.info({ everyMinutes: env.SYNC_INTERVAL_MINUTES }, 'sync worker started');

  return async () => {
    clearInterval(timer);
    await worker.close();
    await redis.del(WORKER_HEARTBEAT_KEY).catch(() => undefined);
  };
}

/** Manual trigger, deduplicated by jobId so repeated clicks don't stack syncs. */
export const enqueueManualSync = () =>
  syncQueue.add(
    'sync',
    {},
    { jobId: `manual-${Math.floor(Date.now() / 60_000)}`, removeOnComplete: true, removeOnFail: 50 },
  );
