import { seedReferenceData } from '../src/jobs/seed.js';
import { prisma } from '../src/lib/prisma.js';
import { redis } from '../src/lib/redis.js';

console.log('seeded', await seedReferenceData());
await prisma.$disconnect();
redis.disconnect();
