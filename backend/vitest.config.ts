import { defineConfig } from 'vitest/config';
// Integration tests share Postgres/Redis and load modules lazily; 5s is too tight when files run in parallel.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 20_000 } });
