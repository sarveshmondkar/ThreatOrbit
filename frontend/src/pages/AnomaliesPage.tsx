import { useEffect, useState } from 'react';
import { useAnomalies, useAnomalyConfig, useAnomalySeries, useSeriesKeys } from '@/api/hooks';
import { AnomalyChart } from '@/components/charts/AnomalyChart';
import { DemoBadge, LayerBadge } from '@/components/shared/Badges';
import { CountryName } from '@/components/shared/CountryName';
import { CsvButton } from '@/components/shared/CsvButton';
import { Panel } from '@/components/shared/Panel';
import { DataNote, EmptyState, LoadingBlock, QueryView } from '@/components/shared/States';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { useCountryLookup } from '@/hooks/useCountryLookup';
import { dateTime, num } from '@/utils/format';

const seriesLabel = (k: string, name: (c: string) => string) => {
  const [layer, scope, cc] = k.split(':');
  const l = layer === 'L3' ? 'Layer 3/4' : 'Layer 7';
  return scope === 'global' ? `${l} · global` : `${l} · ${scope} · ${name(cc)}`;
};

export default function AnomaliesPage() {
  const cfg = useAnomalyConfig();
  const keys = useSeriesKeys();
  const { name } = useCountryLookup();
  const [key, setKey] = useState<string | null>(null);
  const [window, setWindow] = useState(24);
  const [threshold, setThreshold] = useState(3);
  const [page, setPage] = useState(1);
  const series = useAnomalySeries(key, window, threshold);
  const list = useAnomalies({ page });

  useEffect(() => {
    if (!key && keys.data?.length) setKey(keys.data.includes('L3:global') ? 'L3:global' : keys.data[0]);
  }, [key, keys.data]);
  useEffect(() => {
    if (cfg.data) {
      setWindow(cfg.data.window);
      setThreshold(cfg.data.threshold);
    }
  }, [cfg.data]);

  const items = (keys.data ?? []).map((k) => ({ value: k, label: seriesLabel(k, name) }));

  return (
    <div className="space-y-3 p-3 lg:p-4">
      <h1 className="text-base font-semibold">Anomaly detection</h1>
      <Panel
        title="Rolling z-score explorer"
        subtitle="Each point is compared with the mean and standard deviation of the preceding window (the point itself excluded)."
        actions={series.data?.source === 'DEMO' ? <DemoBadge /> : null}
      >
        <div className="mb-3 flex flex-wrap items-center gap-4 text-[11px] whitespace-nowrap text-muted-foreground">
          <Select items={items} value={key} onValueChange={(v) => setKey(v as string)}>
            <SelectTrigger size="sm" className="w-72" aria-label="Series">
              <SelectValue placeholder="Select series" />
            </SelectTrigger>
            <SelectContent>
              {items.map((i) => (
                <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <label className="flex items-center gap-2">
            Window
            <Slider className="w-28" min={6} max={72} step={1} value={[window]} onValueChange={(v) => setWindow(Array.isArray(v) ? v[0] : v)} aria-label="Baseline window in points" />
            <span className="w-14 font-mono text-foreground">{window} pts</span>
          </label>
          <label className="flex items-center gap-2">
            Threshold
            <Slider className="w-28" min={1.5} max={6} step={0.25} value={[threshold]} onValueChange={(v) => setThreshold(Array.isArray(v) ? v[0] : v)} aria-label="Z-score threshold" />
            <span className="w-10 font-mono text-foreground">{threshold}σ</span>
          </label>
          {cfg.data && (
            <Button size="xs" variant="ghost" onClick={() => { setWindow(cfg.data.window); setThreshold(cfg.data.threshold); }}>
              Reset to server defaults
            </Button>
          )}
        </div>
        {!key && keys.isSuccess ? (
          <EmptyState title="No stored series yet">The worker stores series after its first synchronization.</EmptyState>
        ) : (
          <QueryView query={series} loading={<LoadingBlock className="h-72" />}>
            {(d) => (
              <>
                <AnomalyChart data={d} />
                <DataNote>
                  {d.points.filter((p) => p.anomalous).length} points exceed {d.threshold}σ in this preview · {d.normalization}-normalized ·
                  {' '}{d.aggInterval} · fetched {dateTime(d.fetchedAt)}. Preview settings do not change stored detections (server defaults:
                  window {cfg.data?.window}, threshold {cfg.data?.threshold}σ, min {cfg.data?.minPoints} baseline points; flat baselines use a
                  standard-deviation floor).
                </DataNote>
              </>
            )}
          </QueryView>
        )}
      </Panel>

      <Panel
        title="Stored anomalies"
        actions={<CsvButton filename="anomalies.csv" rows={() => (list.data?.data ?? []).map(({ id, seriesKey, layer, countryCode, timestamp, value, baselineMean, baselineStd, zScore, threshold: th, source }) => ({ id, seriesKey, layer, countryCode, timestamp, value, baselineMean, baselineStd, zScore, threshold: th, source }))} />}
        bodyClassName="p-0"
      >
        <QueryView query={list} isEmpty={(d) => d.data.length === 0} empty={<EmptyState title="No anomalies stored" />} loading={<LoadingBlock rows={8} className="p-3" />}>
          {(d) => (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-left text-[11px] text-muted-foreground">
                    <tr className="border-b">
                      <th className="px-3 py-2 font-normal">Data point time</th>
                      <th className="px-3 py-2 font-normal">Layer</th>
                      <th className="px-3 py-2 font-normal">Scope</th>
                      <th className="px-3 py-2 text-right font-normal">Value</th>
                      <th className="px-3 py-2 text-right font-normal">Baseline μ ± σ</th>
                      <th className="px-3 py-2 text-right font-normal">z-score</th>
                      <th className="px-3 py-2 font-normal">Detected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {d.data.map((a) => (
                      <tr key={a.id} className="hover:bg-accent/40">
                        <td className="px-3 py-1.5 font-mono">{dateTime(a.timestamp)}</td>
                        <td className="px-3 py-1.5"><LayerBadge layer={a.layer} /></td>
                        <td className="px-3 py-1.5">{a.countryCode ? <CountryName code={a.countryCode} /> : 'Global'}</td>
                        <td className="px-3 py-1.5 text-right font-mono">{num(a.value)}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-muted-foreground">{num(a.baselineMean)} ± {num(a.baselineStd)}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-threat">{a.zScore.toFixed(2)}</td>
                        <td className="px-3 py-1.5 font-mono text-muted-foreground">{dateTime(a.detectedAt)}{a.source === 'DEMO' ? ' · demo' : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-end gap-2 border-t px-3 py-2 text-[11px]">
                <span className="text-muted-foreground">Page {d.meta?.page} of {Math.max(d.meta?.totalPages ?? 1, 1)}</span>
                <Button size="xs" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</Button>
                <Button size="xs" variant="outline" disabled={page >= (d.meta?.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </>
          )}
        </QueryView>
      </Panel>
    </div>
  );
}
