import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env, hasToken } from '../../config/env.js';
import { getSource } from '../../integrations/cloudflare/source.js';
import { isAdmin } from '../../middlewares/admin.js';
import { prisma } from '../../lib/prisma.js';
import { cacheStats, redis, WORKER_HEARTBEAT_KEY } from '../../lib/redis.js';
import { asyncHandler, ok } from '../../utils/http.js';
import { enqueueManualSync, SYNC_SCHEDULER_ID, syncQueue } from '../../workers/sync.worker.js';
import { freshness } from '../attacks/attacks.service.js';

export const healthRouter = Router();

const timed = async <T>(fn: () => Promise<T>) => {
  const t = Date.now();
  try {
    await fn();
    return { ok: true, latencyMs: Date.now() - t };
  } catch (e) {
    return { ok: false, latencyMs: Date.now() - t, error: (e as Error).message };
  }
};

/** Liveness probe for container platforms. */
healthRouter.get('/live', (_req, res) => ok(res, { status: 'ok' }));

healthRouter.get(
  '/status',
  asyncHandler(async (req, res) => {
    // Raw error text (Cloudflare, database, Redis, sync failures) is for admins; everyone else sees only status.
    const admin = isAdmin(req);
    const detail = <T extends string | null | undefined>(s: T) =>
      admin ? s : s ? 'details hidden: needs the admin token' : s;
    const redactLog = <L extends { error: string | null } | null>(l: L) =>
      l ? { ...l, error: detail(l.error) } : l;
    const [database, redisCheck] = await Promise.all([
      timed(() => prisma.$queryRaw`SELECT 1`),
      timed(() => redis.ping()),
    ]);
    const [lastSync, lastSuccess, recentFailed, heartbeat, counts, scheduler, cache, fresh] =
      await Promise.all([
        prisma.synchronizationLog.findFirst({ orderBy: { startedAt: 'desc' } }),
        prisma.synchronizationLog.findFirst({ where: { status: 'SUCCESS' }, orderBy: { startedAt: 'desc' } }),
        prisma.synchronizationLog.findMany({
          where: { status: { in: ['FAILED', 'PARTIAL'] } },
          orderBy: { startedAt: 'desc' },
          take: 10,
        }),
        redis.get(WORKER_HEARTBEAT_KEY).catch(() => null),
        syncQueue.getJobCounts('active', 'waiting', 'delayed', 'failed', 'completed').catch(() => null),
        syncQueue.getJobScheduler(SYNC_SCHEDULER_ID).catch(() => null),
        cacheStats().catch(() => null),
        freshness(),
      ]);
    const source = await getSource();
    ok(res, {
      mode: source.source === 'DEMO' ? 'DEMO' : 'LIVE',
      cloudflare: {
        configured: hasToken,
        token: source.token,
        tokenDetail: detail(source.detail),
        tokenCheckedAt: source.checkedAt,
        reachable: lastSync ? lastSync.status !== 'FAILED' : null,
        avgLatencyMs: lastSync?.avgLatencyMs ?? null,
        lastRequestCount: lastSync?.requestCount ?? 0,
        lastFailedRequests: lastSync?.failedRequests ?? 0,
      },
      sync: {
        intervalMinutes: env.SYNC_INTERVAL_MINUTES,
        last: redactLog(lastSync),
        lastSuccessAt: lastSuccess?.finishedAt ?? null,
        nextAt: scheduler?.next ? new Date(scheduler.next) : null,
        recentFailures: recentFailed.map(redactLog),
      },
      freshness: fresh,
      worker: { enabled: env.RUN_WORKER, alive: heartbeat !== null, lastHeartbeat: heartbeat, queue: counts },
      database: { ...database, error: detail(database.error) },
      redis: { ...redisCheck, error: detail(redisCheck.error) },
      cache,
    });
  }),
);

healthRouter.post(
  '/sync',
  rateLimit({ windowMs: 60_000, limit: 2, standardHeaders: 'draft-8', legacyHeaders: false }),
  asyncHandler(async (_req, res) => {
    const job = await enqueueManualSync();
    res.status(202);
    ok(res, { queued: true, jobId: job.id });
  }),
);
