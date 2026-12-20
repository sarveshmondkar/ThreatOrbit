import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { createRedis, EVENTS_CHANNEL } from '../lib/redis.js';
import type { ServerEvent } from './events.js';

/** A dashboard holds one connection; a few tabs per person, and a ceiling so memory stays bounded. */
export const MAX_SOCKETS_PER_IP = 20;
export const MAX_SOCKETS = 5000;

/**
 * The client's IP the way Express's `trust proxy: N` finds it: N hops in from the right of
 * X-Forwarded-For + the socket address, so a client can't pick its own by sending the header.
 */
export function clientIp(forwardedFor: string | string[] | undefined, address: string, trustedHops: number) {
  const header = Array.isArray(forwardedFor) ? forwardedFor.join(',') : (forwardedFor ?? '');
  const chain = [
    ...header
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    address,
  ];
  return chain[Math.max(0, chain.length - 1 - trustedHops)];
}

/** Relays worker events (Redis pub/sub) to every connected dashboard. Clients refetch on these signals. */
export function attachSockets(http: HttpServer) {
  const io = new Server(http, {
    cors: { origin: env.CORS_ORIGIN.split(',') },
    path: '/socket.io',
    maxHttpBufferSize: 10_000, // clients only listen; nothing large ever comes in
  });
  // shortcut: counts per API process; with several API replicas each allows its own MAX_SOCKETS_PER_IP.
  const perIp = new Map<string, number>();
  io.use((socket, next) => {
    const ip = clientIp(
      socket.handshake.headers['x-forwarded-for'],
      socket.handshake.address,
      env.TRUST_PROXY,
    );
    const n = perIp.get(ip) ?? 0;
    if (n >= MAX_SOCKETS_PER_IP || io.engine.clientsCount > MAX_SOCKETS)
      return next(new Error('Too many live connections'));
    perIp.set(ip, n + 1);
    socket.once('disconnect', () => {
      const left = (perIp.get(ip) ?? 1) - 1;
      if (left > 0) perIp.set(ip, left);
      else perIp.delete(ip);
    });
    next();
  });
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
