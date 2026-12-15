import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { toast } from 'sonner';

export type SocketStatus = 'connecting' | 'connected' | 'disconnected';

/**
 * One socket per app. The server only emits when data changed; we turn events into query
 * invalidations so every view refetches from the REST API (single source of truth).
 * socket.io-client reconnects automatically with backoff.
 */
export function useLiveUpdates() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const [lastEventAt, setLastEventAt] = useState<Date | null>(null);

  useEffect(() => {
    const socket = io(import.meta.env.VITE_API_URL ?? '', {
      path: '/socket.io',
      reconnectionDelay: 1000,
      reconnectionDelayMax: 15000,
    });
    const touch = () => setLastEventAt(new Date());
    socket.on('connect', () => setStatus('connected'));
    socket.on('disconnect', () => setStatus('disconnected'));
    socket.io.on('reconnect_attempt', () => setStatus('connecting'));

    socket.on('sync:completed', (p: { changed: boolean; sourceChanged?: boolean; status?: string }) => {
      touch();
      qc.invalidateQueries({ queryKey: ['health'] });
      // The token started or stopped working: the banner, health and analytics all change.
      if (p.sourceChanged) {
        qc.invalidateQueries();
        toast(p.status === 'FAILED' ? 'Cloudflare token stopped working: no new data' : 'Cloudflare token works again: data is updating');
      } else if (p.changed) {
        for (const k of ['overview', 'connections', 'timeline', 'anomalies', 'series-keys', 'anomaly-series']) {
          qc.invalidateQueries({ queryKey: [k] });
        }
      }
    });
    socket.on('alert:new', (a: { title: string; severity: string }) => {
      touch();
      qc.invalidateQueries({ queryKey: ['alerts'] });
      toast(a.title, { description: `Severity: ${a.severity}` });
    });
    return () => {
      socket.disconnect();
    };
  }, [qc]);

  return { status, lastEventAt };
}
