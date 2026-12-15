export const pct = (v: number | null | undefined, digits = 1) => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(digits)}%`);
export const num = (v: number | null | undefined, digits = 1) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(digits));

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
export function ago(iso: string | Date | null | undefined) {
  if (!iso) return 'never';
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const abs = Math.abs(s);
  if (abs < 60) return rtf.format(s, 'second');
  if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  return rtf.format(Math.round(s / 86400), 'day');
}

export const dateTime = (iso: string | Date | null | undefined) =>
  iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

export const shortTick = (iso: string, range: string) => {
  const d = new Date(iso);
  if (range === '1d') return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  // 7d data is hourly, so several ticks land on one day: the hour keeps their labels apart.
  if (range === '7d') return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export const layerLabel = (l: string) => (l === 'L3' ? 'Layer 3/4' : l === 'L7' ? 'Layer 7' : 'All layers');

/** Radar dimension keys like _10_MINS_TO_20_MINS -> "10 mins to 20 mins". */
export const prettyKey = (k: string) =>
  /^[A-Z0-9_]+$/.test(k) && k.includes('_') ? k.replace(/^_/, '').replace(/_/g, ' ').toLowerCase() : k;

/** Why no new Cloudflare data is arriving, for the banner and the health page. */
export const TOKEN_PROBLEM: Record<string, string> = {
  missing: 'no Cloudflare API token is configured',
  rejected: 'Cloudflare rejected the API token (it needs Account › Radar › Read)',
  unreachable: 'the Cloudflare Radar API is unreachable right now',
};
