import type { Envelope } from '@/types/api';

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const BASE = import.meta.env.VITE_API_URL ?? '';

/** The server's ADMIN_TOKEN, entered in Settings and kept in this browser only. Sent with every change. */
export const ADMIN_TOKEN_KEY = 'threatorbit:admin-token';

type Query = Record<string, string | number | boolean | undefined | null>;
const qs = (q?: Query) => {
  if (!q) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export async function request<T>(path: string, init?: RequestInit & { query?: Query }): Promise<Envelope<T>> {
  const res = await fetch(`${BASE}/api${path}${qs(init?.query)}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      // Sent on every request: writes need it, and the health page shows error details to admins.
      ...(localStorage.getItem(ADMIN_TOKEN_KEY)
        ? { Authorization: `Bearer ${localStorage.getItem(ADMIN_TOKEN_KEY)}` }
        : {}),
      ...init?.headers,
    },
  });
  const body = (await res.json().catch(() => null)) as Envelope<T> | null;
  if (!res.ok || !body?.success) {
    throw new ApiError(body?.error?.message ?? `Request failed (${res.status})`, res.status, body?.error?.details);
  }
  return body;
}

export const get = async <T>(path: string, query?: Query) => (await request<T>(path, { query })).data;
export const send = async <T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown) =>
  (await request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })).data;
