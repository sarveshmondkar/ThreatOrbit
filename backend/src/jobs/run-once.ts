import { runSync } from './sync.job.js';
import { prisma } from '../lib/prisma.js';
import { redis } from '../lib/redis.js';

const r = await runSync();
console.log(JSON.stringify(r, null, 2));
await prisma.$disconnect();
redis.disconnect();
