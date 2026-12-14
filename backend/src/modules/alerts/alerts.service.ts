import type { Alert, AlertSeverity, Anomaly, Layer, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { publishEvent } from '../../sockets/events.js';
import { severityFor } from '../anomalies/detector.js';

/**
 * Creates an alert unless one with the same dedupe key exists inside the cooldown window.
 * Returns null when suppressed.
 */
export async function raiseAlert(
  data: Omit<Prisma.AlertUncheckedCreateInput, 'id' | 'createdAt' | 'read'>,
  cooldownMinutes: number,
): Promise<Alert | null> {
  const since = new Date(Date.now() - cooldownMinutes * 60_000);
  const recent = await prisma.alert.findFirst({
    where: { dedupeKey: data.dedupeKey, createdAt: { gte: since } },
  });
  if (recent) return null;
  const alert = await prisma.alert.create({ data });
  await publishEvent({
    type: 'alert:new',
    payload: { id: alert.id, severity: alert.severity, title: alert.title },
  });
  return alert;
}

const ruleMatches = (
  rule: { scope: string; layer: Layer | null; countryCode: string | null },
  a: Pick<Anomaly, 'layer' | 'countryCode'>,
) =>
  (rule.layer === null || rule.layer === a.layer) &&
  (rule.scope === 'GLOBAL'
    ? a.countryCode === null
    : a.countryCode !== null && (rule.countryCode === null || rule.countryCode === a.countryCode));

export async function alertOnAnomalies(anomalies: Anomaly[]) {
  if (!anomalies.length) return [];
  const rules = await prisma.alertRule.findMany({ where: { enabled: true } });
  const created: Alert[] = [];
  for (const a of anomalies) {
    for (const rule of rules) {
      if (!ruleMatches(rule, a) || a.zScore < rule.zThreshold) continue;
      const where = a.countryCode ? `${a.countryCode} (${a.seriesKey.split(':')[1]})` : 'global';
      const alert = await raiseAlert(
        {
          type: 'ANOMALY',
          severity: severityFor(a.zScore, rule.zThreshold) as AlertSeverity,
          title: `${a.layer === 'L3' ? 'Layer 3/4' : 'Layer 7'} activity spike: ${where}`,
          message:
            `Relative activity ${a.value.toFixed(1)} vs rolling baseline ${a.baselineMean.toFixed(1)} ` +
            `(z = ${a.zScore.toFixed(2)}, threshold ${rule.zThreshold}) at ${a.timestamp.toISOString()}. ` +
            `Values are ${a.normalization}-normalized Cloudflare Radar data` +
            (a.source === 'DEMO' ? ' (DEMO fixtures).' : '.'),
          dedupeKey: `rule:${rule.id}:${a.seriesKey}`,
          ruleId: rule.id,
          anomalyId: a.id,
          countryCode: a.countryCode,
          layer: a.layer,
        },
        rule.cooldownMinutes,
      );
      if (alert) created.push(alert);
    }
  }
  return created;
}
