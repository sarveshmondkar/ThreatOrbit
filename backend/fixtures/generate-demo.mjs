// Generates the static DEMO fixtures in fixtures/demo. Run once: node fixtures/generate-demo.mjs
// These are synthetic samples shaped like Cloudflare Radar responses. They are NOT real-world data.
import { writeFileSync, mkdirSync } from 'node:fs';
let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const out = (name, obj) => writeFileSync(new URL(`./demo/${name}.json`, import.meta.url), JSON.stringify(obj, null, 1));
mkdirSync(new URL('./demo', import.meta.url), { recursive: true });

const names = { US: 'United States', CN: 'China', DE: 'Germany', BR: 'Brazil', IN: 'India', ID: 'Indonesia', RU: 'Russia',
  VN: 'Vietnam', NL: 'Netherlands', SG: 'Singapore', GB: 'United Kingdom', FR: 'France', JP: 'Japan', KR: 'South Korea',
  HK: 'Hong Kong', TW: 'Taiwan', AU: 'Australia', CA: 'Canada', UA: 'Ukraine', TR: 'Turkey', AR: 'Argentina', ZA: 'South Africa',
  MX: 'Mexico', IL: 'Israel', PL: 'Poland', CO: 'Colombia', TH: 'Thailand', EG: 'Egypt', IR: 'Iran', KE: 'Kenya' };
const codes = Object.keys(names);
const meta = (norm) => ({ dateRange: [{ startTime: '2026-01-01T00:00:00Z', endTime: '2026-01-02T00:00:00Z' }],
  lastUpdated: '2026-01-02T00:00:00Z', normalization: norm, confidenceInfo: null, units: [{ name: '*', value: 'percent' }] });
const pct = (weights) => { const s = weights.reduce((a, b) => a + b, 0); return [...weights].sort((a, b) => b - a).map((w) => ((w / s) * 100).toFixed(4)); };
const pickWeights = (n, skew) => Array.from({ length: n }, (_, i) => (1 / (i + 1) ** skew) * (0.6 + rnd() * 0.8));

for (const layer of ['layer3', 'layer7']) {
  const variants = [];
  for (let v = 0; v < 6; v++) {
    const pairs = [];
    const used = new Set();
    while (pairs.length < 40) {
      const o = codes[Math.floor(rnd() ** 1.6 * codes.length)];
      const t = codes[Math.floor(rnd() ** 1.4 * codes.length)];
      if (o === t || used.has(o + t)) continue;
      used.add(o + t);
      pairs.push([o, t]);
    }
    const vals = pct(pickWeights(pairs.length, 0.9));
    variants.push(pairs.map(([o, t], i) => ({ originCountryAlpha2: o, originCountryName: names[o], targetCountryAlpha2: t, targetCountryName: names[t], value: vals[i] })));
  }
  out(`${layer}.top.attacks`, { meta: meta('PERCENTAGE'), variants });
  for (const dir of ['origin', 'target']) {
    const order = [...codes].sort(() => rnd() - 0.5);
    const vals = pct(pickWeights(order.length, 1.1));
    const k = dir === 'origin' ? 'origin' : 'target';
    out(`${layer}.top.locations.${dir}`, { meta: meta('PERCENTAGE'), top_0: order.map((c, i) => ({
      rank: i + 1, [`${k}CountryAlpha2`]: c, [`${k}CountryName`]: names[c], value: vals[i] })) });
  }
  // 7 days hourly, MIN0_MAX normalized, with a daily cycle and two injected spikes for anomaly demos.
  const n = 168;
  const raw = Array.from({ length: n }, (_, i) => 40 + 15 * Math.sin((i / 24) * 2 * Math.PI) + rnd() * 10 + (i === 150 || i === n - 2 ? 70 : 0));
  const max = Math.max(...raw);
  out(`${layer}.timeseries`, { meta: { ...meta('MIN0_MAX'), aggInterval: 'ONE_HOUR' }, serie_0: {
    timestamps: raw.map((_, i) => new Date(Date.UTC(2026, 0, 1) + i * 3600_000).toISOString()),
    values: raw.map((x) => ((x / max) * 100).toFixed(4)) } });
}
const dims = {
  'layer3.summary.PROTOCOL': { UDP: 62, TCP: 33, ICMP: 3, GRE: 2 },
  'layer3.summary.VECTOR': { 'SYN Flood': 30, 'DNS Flood': 18, 'UDP Flood': 16, 'ACK Flood': 9, 'Mirai': 8, 'RST Flood': 6, 'SSDP': 5, other: 8 },
  'layer3.summary.DURATION': { UNDER_10_MINS: 70, _10_MINS_TO_20_MINS: 12, _20_MINS_TO_40_MINS: 8, _40_MINS_TO_1_HOUR: 4, _1_HOUR_TO_3_HOURS: 4, OVER_3_HOURS: 2 },
  'layer3.summary.BITRATE': { UNDER_500_MBPS: 80, _500_MBPS_TO_1_GBPS: 9, _1_GBPS_TO_10_GBPS: 7, _10_GBPS_TO_100_GBPS: 3, OVER_100_GBPS: 1 },
  'layer3.summary.IP_VERSION': { IPv4: 97, IPv6: 3 },
  'layer7.summary.HTTP_METHOD': { GET: 72, POST: 22, HEAD: 3, PUT: 2, other: 1 },
  'layer7.summary.MITIGATION_PRODUCT': { DDOS: 38, WAF: 33, 'BOT_MANAGEMENT': 14, ACCESS_RULES: 9, IP_REPUTATION: 6 },
  'layer7.summary.HTTP_VERSION': { 'HTTP/2': 52, 'HTTP/1.x': 41, 'HTTP/3': 7 },
  'layer7.summary.IP_VERSION': { IPv4: 88, IPv6: 12 },
};
for (const [name, v] of Object.entries(dims)) {
  const s = Object.values(v).reduce((a, b) => a + b, 0);
  out(name, { meta: meta('PERCENTAGE'), summary_0: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ((x / s) * 100).toFixed(4)])) });
}
console.log('demo fixtures written');
