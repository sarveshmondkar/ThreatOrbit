import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { createRedis, EVENTS_CHANNEL } from '../lib/redis.js';
import type { ServerEvent } from './events.js';

/** Relays worker events (Redis pub/sub) to every connected dashboard. Clients refetch on these signals. */
export function attachSockets(http: HttpServer) {
  const io = new Server(http, { cors: { origin: env.CORS_ORIGIN.split(',') }, path: '/socket.io' });
  const sub = createRedis();
  void sub.subscribe(EVENTS_CHANNEL);
  sub.on('message', (_ch, raw) => {
    try {
      const e = JSON.parse(raw) as ServerEvent;
      io.emit(e.type, e.payload);
    } catch (err) {
      logger.warn({ err }, 'bad event payload');
    }
  });
  io.on('connection', (s) => logger.debug({ id: s.id }, 'socket connected'));
  return async () => {
    io.close();
    sub.disconnect();
  };
}
