export type Layer = 'L3' | 'L7';
export type LayerFilter = Layer | 'ALL';
export type Source = 'CLOUDFLARE' | 'DEMO';

export interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: PageMeta & Record<string, unknown>;
  error?: { message: string; details?: unknown };
}
export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Country {
  code: string;
  name: string;
  lat: number | null;
  lng: number | null;
  region: string | null;
}

export type TokenStatus = 'missing' | 'valid' | 'rejected' | 'unreachable' | 'unchecked';

export interface MetaInfo {
  mode: 'LIVE' | 'DEMO';
  token: TokenStatus;
  adminToken: 'required' | 'unset' | 'not-required';
  syncIntervalMinutes: number;
  attribution: { text: string; source: string; license: string };
  notes: string[];
}

export interface RankItem {
  code: string;
  value: number;
  rank: number | null;
}
export interface Snapshot {
  id: string;
  layer: Layer;
  source: Source;
  window: { start: string; end: string };
  upstreamUpdatedAt: string | null;
  fetchedAt: string;
  normalization: string;
  topOrigins: RankItem[];
  topTargets: RankItem[];
  connections: { origin: string; target: string; value: number }[];
  distributions: Record<string, { key: string; value: number }[]>;
}

export interface Freshness {
  lastCheckedAt: string | null;
  lastSyncStatus: string | null;
  stale: boolean;
}

export interface Overview {
  layers: Partial<Record<Layer, Snapshot>>;
  recentAnomalies: number;
  freshness: Freshness;
}

export interface Connection {
  layer: Layer;
  source: Source;
  value: number;
  normalization: string;
  origin: Country;
  target: Country;
}

export interface SeriesPoint {
  t: string;
  v: number;
}
export interface Timeseries {
  layer: Layer;
  range: string;
  normalization: string;
  aggInterval: string;
  lastUpdated: string | null;
  points: SeriesPoint[];
}
export interface Distribution {
  layer: Layer;
  dimension: string;
  range: string;
  unit: string;
  items: { key: string; value: number }[];
}
export interface DistributionSeries {
  layer: Layer;
  dimension: string;
  keys: string[];
  points: ({ t: string } & Record<string, number | string>)[];
}
export interface Rankings {
  layer: Layer;
  direction: 'origin' | 'target';
  items: { code: string; name: string; value: number; rank: number }[];
}
export interface Pair {
  origin: string;
  originName: string;
  target: string;
  targetName: string;
  value: number;
  layer?: Layer;
}
export interface Pairs {
  layer: Layer;
  items: Pair[];
}
export interface Comparison {
  layer: Layer;
  range: string;
  period: string;
  normalization: string;
  previousMean: number;
  currentMean: number;
  changePct: number | null;
}

export interface Settled<T> {
  data: T | null;
  error: string | null;
}
export interface CountryIntel {
  country: Country;
  range: string;
  incomingL3: Settled<Timeseries>;
  outgoingL3: Settled<Timeseries>;
  l7Location: Settled<Timeseries>;
  protocolsIncoming: Settled<Distribution>;
  topOrigins: Pair[];
  topDestinations: Pair[];
  domestic: Pair[];
  anomalies: Anomaly[];
  recentConnections: { layer: Layer; observedAt: string; origin: string; target: string; value: number }[];
}

export interface Anomaly {
  id: string;
  seriesKey: string;
  layer: Layer;
  countryCode: string | null;
  timestamp: string;
  value: number;
  baselineMean: number;
  baselineStd: number;
  zScore: number;
  threshold: number;
  window: number;
  normalization: string;
  source: Source;
  detectedAt: string;
}
export interface AnomalySeries {
  seriesKey: string;
  source: Source;
  normalization: string;
  aggInterval: string;
  fetchedAt: string;
  window: number;
  threshold: number;
  points: { t: string; v: number; mean: number | null; upper: number | null; z: number | null; anomalous: boolean }[];
}

export type Severity = 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export interface Alert {
  id: string;
  type: 'ANOMALY' | 'SYSTEM';
  severity: Severity;
  title: string;
  message: string;
  countryCode: string | null;
  layer: Layer | null;
  read: boolean;
  createdAt: string;
}
export interface AlertRule {
  id: string;
  name: string;
  scope: 'GLOBAL' | 'COUNTRY';
  layer: Layer | null;
  countryCode: string | null;
  zThreshold: number;
  cooldownMinutes: number;
  enabled: boolean;
}

export interface SyncLog {
  id: string;
  status: 'RUNNING' | 'SUCCESS' | 'PARTIAL' | 'FAILED';
  source: Source;
  startedAt: string;
  finishedAt: string | null;
  requestCount: number;
  failedRequests: number;
  avgLatencyMs: number | null;
  snapshotsCreated: number;
  seriesCreated: number;
  anomaliesFound: number;
  error: string | null;
}
export interface Check {
  ok: boolean;
  latencyMs: number;
  error?: string;
}
export interface HealthStatus {
  mode: 'LIVE' | 'DEMO';
  cloudflare: { configured: boolean; token: TokenStatus; tokenDetail: string | null; tokenCheckedAt: string | null; reachable: boolean | null; avgLatencyMs: number | null; lastRequestCount: number; lastFailedRequests: number };
  sync: { intervalMinutes: number; last: SyncLog | null; lastSuccessAt: string | null; nextAt: string | null; recentFailures: SyncLog[] };
  freshness: Freshness;
  worker: { enabled: boolean; alive: boolean; lastHeartbeat: string | null; queue: Record<string, number> | null };
  database: Check;
  redis: Check;
  cache: { hits: number; misses: number; hitRatio: number | null } | null;
}
