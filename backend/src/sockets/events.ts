import { EVENTS_CHANNEL, redis } from '../lib/redis.js';

export type ServerEvent =
  | {
      type: 'sync:completed';
      payload: { syncId: string; changed: boolean; sourceChanged: boolean; source: string; status: string };
    }
  | { type: 'alert:new'; payload: { id: string; severity: string; title: string } };

/** Workers publish over Redis so the API process (possibly a different one) can broadcast via Socket.IO. */
export const publishEvent = (e: ServerEvent) => redis.publish(EVENTS_CHANNEL, JSON.stringify(e));
