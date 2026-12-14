import { createServer } from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { checkSource } from './integrations/cloudflare/source.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { redis } from './lib/redis.js';
import { seedReferenceData } from './jobs/seed.js';
import { attachSockets } from './sockets/index.js';
import { startSyncWorker, syncQueue } from './workers/sync.worker.js';

logger.info(await seedReferenceData(), 'reference data ready');
const { state } = await checkSource();
const http = createServer(createApp());
const closeSockets = attachSockets(http);
const stopWorker = env.RUN_WORKER ? await startSyncWorker() : null;

http.listen(env.PORT, () =>
  logger.info({ port: env.PORT, data: state.source, token: state.token }, 'ThreatOrbit API listening'),
);

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  const force = setTimeout(() => process.exit(1), 15_000).unref();
  http.close();
  await closeSockets();
  await stopWorker?.();
  await syncQueue.close();
  await prisma.$disconnect();
  redis.disconnect();
  clearTimeout(force);
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
