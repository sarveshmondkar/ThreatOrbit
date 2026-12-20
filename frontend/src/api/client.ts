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

// Admin rights come from an HttpOnly session cookie set by POST /auth/login: no script can read it.
// Older versions kept the raw token in localStorage; remove any left behind.
localStorage.removeItem('threatorbit:admin-token');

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
    credentials: 'include', // the session cookie, also when VITE_API_URL points at another origin
    headers: { 'Content-Type': 'application/json', ...init?.headers },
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
