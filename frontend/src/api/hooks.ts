import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  Alert,
  AlertRule,
  Anomaly,
  AnomalySeries,
  Comparison,
  Connection,
  Country,
  CountryIntel,
  Distribution,
  DistributionSeries,
  HealthStatus,
  Layer,
  LayerFilter,
  MetaInfo,
  Overview,
  Pairs,
  Rankings,
  Snapshot,
  Timeseries,
} from '@/types/api';
import { get, request, send } from './client';

const STALE = 60_000;

export const useMeta = () => useQuery({ queryKey: ['meta'], queryFn: () => get<MetaInfo>('/meta'), staleTime: Infinity });
export const useCountries = () =>
  useQuery({ queryKey: ['countries'], queryFn: () => get<Country[]>('/countries'), staleTime: Infinity });

export const useOverview = (layer: LayerFilter = 'ALL') =>
  useQuery({ queryKey: ['overview', layer], queryFn: () => get<Overview>('/attacks/overview', { layer }), staleTime: STALE });

export const useConnections = (layer: LayerFilter, limit = 50, country?: string | null) =>
  useQuery({
    queryKey: ['connections', layer, limit, country ?? null],
    queryFn: () => get<Connection[]>('/attacks/connections', { layer, limit, country }),
    staleTime: STALE,
    placeholderData: keepPreviousData,
  });

export const useTimeseries = (layer: Layer, range: string, location?: string, direction?: 'ORIGIN' | 'TARGET') =>
  useQuery({
    queryKey: ['timeseries', layer, range, location ?? null, direction ?? null],
    queryFn: () => get<Timeseries>('/analytics/timeseries', { layer, range, location, direction }),
    staleTime: 5 * STALE,
  });

export const useDistribution = (layer: Layer, dimension: string, range: string) =>
  useQuery({
    queryKey: ['distribution', layer, dimension, range],
    queryFn: () => get<Distribution>('/analytics/distribution', { layer, dimension, range }),
    staleTime: 5 * STALE,
  });

export const useDistributionSeries = (layer: Layer, dimension: string, range: string) =>
  useQuery({
    queryKey: ['distribution-series', layer, dimension, range],
    queryFn: () => get<DistributionSeries>('/analytics/distribution-series', { layer, dimension, range }),
    staleTime: 5 * STALE,
  });

export const useDimensions = () =>
  useQuery({ queryKey: ['dimensions'], queryFn: () => get<Record<Layer, string[]>>('/analytics/dimensions'), staleTime: Infinity });

export const useRankings = (layer: Layer, direction: 'origin' | 'target', range: string, limit = 20) =>
  useQuery({
    queryKey: ['rankings', layer, direction, range, limit],
    queryFn: () => get<Rankings>('/analytics/rankings', { layer, direction, range, limit }),
    staleTime: 5 * STALE,
  });

export const usePairs = (layer: Layer, range: string, limit = 25) =>
  useQuery({
    queryKey: ['pairs', layer, range, limit],
    queryFn: () => get<Pairs>('/analytics/pairs', { layer, range, limit }),
    staleTime: 5 * STALE,
  });

export const useComparison = (layer: Layer, range: string) =>
  useQuery({
    queryKey: ['comparison', layer, range],
    queryFn: () => get<Comparison>('/analytics/comparison', { layer, range }),
    staleTime: 5 * STALE,
    retry: false,
  });

export const useCountryIntel = (code: string | null, range: string) =>
  useQuery({
    queryKey: ['country', code, range],
    queryFn: () => get<CountryIntel>(`/countries/${code}/intelligence`, { range }),
    enabled: !!code,
    staleTime: 5 * STALE,
  });

export const useTimeline = (layer: Layer, from?: string, to?: string) =>
  useQuery({
    queryKey: ['timeline', layer, from ?? null, to ?? null],
    queryFn: () => request<Snapshot[]>('/snapshots/timeline', { query: { layer, from, to, limit: 300 } }),
    staleTime: STALE,
  });

export const useAnomalies = (params: { page: number; layer?: Layer; country?: string }) =>
  useQuery({
    queryKey: ['anomalies', params],
    queryFn: () => request<Anomaly[]>('/anomalies', { query: { ...params, pageSize: 20 } }),
    placeholderData: keepPreviousData,
  });

export const useAnomalyConfig = () =>
  useQuery({
    queryKey: ['anomaly-config'],
    queryFn: () => get<{ window: number; threshold: number; minPoints: number; method: string }>('/anomalies/config'),
    staleTime: Infinity,
  });
export const useSeriesKeys = () => useQuery({ queryKey: ['series-keys'], queryFn: () => get<string[]>('/anomalies/series-keys') });
export const useAnomalySeries = (key: string | null, window: number, threshold: number) =>
  useQuery({
    queryKey: ['anomaly-series', key, window, threshold],
    queryFn: () => get<AnomalySeries>('/anomalies/series', { key: key!, window, threshold }),
    enabled: !!key,
    placeholderData: keepPreviousData,
  });

export const useAlerts = (params: { page: number; read?: string; severity?: string; pageSize?: number }) =>
  useQuery({
    queryKey: ['alerts', params],
    queryFn: () => request<Alert[]>('/alerts', { query: { pageSize: 20, ...params } }),
    placeholderData: keepPreviousData,
  });

export const useAlertRules = () => useQuery({ queryKey: ['alert-rules'], queryFn: () => get<AlertRule[]>('/alert-rules') });

export const useHealth = () =>
  useQuery({ queryKey: ['health'], queryFn: () => get<HealthStatus>('/health/status'), refetchInterval: 30_000 });

function useInvalidating<V, R>(fn: (v: V) => Promise<R>, keys: string[][]) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => keys.forEach((k) => qc.invalidateQueries({ queryKey: k })) });
}

export const useMarkAlert = () =>
  useInvalidating((v: { id: string; read: boolean }) => send('PATCH', `/alerts/${v.id}`, { read: v.read }), [['alerts']]);
export const useMarkAllRead = () => useInvalidating(() => send('POST', '/alerts/read-all'), [['alerts']]);
export const useSaveRule = () =>
  useInvalidating(
    ({ id, ...body }: Partial<AlertRule> & { id?: string }) => (id ? send('PUT', `/alert-rules/${id}`, body) : send('POST', '/alert-rules', body)),
    [['alert-rules']],
  );
export const useDeleteRule = () => useInvalidating((id: string) => send('DELETE', `/alert-rules/${id}`), [['alert-rules']]);
export const useTriggerSync = () => useInvalidating(() => send('POST', '/health/sync'), [['health']]);

/** Whether this browser has admin rights (session cookie, or a development server without a token). */
export const useSession = () =>
  useQuery({ queryKey: ['session'], queryFn: () => get<{ admin: boolean }>('/auth/session') });
/** Sign in or out, then refetch everything: what the server shows (health details) depends on it. */
export function useAuth() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries();
  return {
    login: useMutation({ mutationFn: (token: string) => send('POST', '/auth/login', { token }), onSuccess: refresh }),
    logout: useMutation({ mutationFn: () => send('POST', '/auth/logout'), onSuccess: refresh }),
  };
}
