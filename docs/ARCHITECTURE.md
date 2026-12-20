# ThreatOrbit architecture

## Overview

```
Cloudflare Radar API (token on server only)
        │  every SYNC_INTERVAL_MINUTES (BullMQ job scheduler, concurrency 1)
        ▼
Sync worker (src/jobs/sync.job.ts)
  ├─ Zod validation of each response (src/integrations/cloudflare/schemas.ts)
  ├─ normalization (src/jobs/normalize.ts)
  ├─ geographic mapping (src/constants/countries.ts → Country table)
  ├─ PostgreSQL: snapshots, connections, metrics, series (content-hash dedup)
  ├─ anomaly detection (src/modules/anomalies/detector.ts)
  ├─ alert rules, deduplication and cooldown (src/modules/alerts/alerts.service.ts)
  └─ Redis pub/sub event ─► Socket.IO broadcast ─► clients invalidate TanStack queries
        │
Express REST API (/api/*) ◄── React dashboard
  └─ analytics and country queries: Radar through a shared Redis cache (15 min TTL)
```

## Backend layout

```
backend/src
├── config/env.ts                 Zod-validated environment
├── constants/countries.ts        ISO-3166 alpha-2 → approximate center coordinates
├── integrations/cloudflare/
│   ├── client.ts                 Axios transport: bearer auth, timeout, retry/backoff, Retry-After, stats
│   ├── schemas.ts                Response schemas (tolerant of extra fields)
│   ├── radar.ts                  Typed Radar operations; L7 pinned to mitigationProduct=DDOS
│   ├── demo.ts                   Fixture transport (same interface), used only by tests
│   └── source.ts                 Token check: syncs fetch only while the token works
├── jobs/                         sync pipeline, normalization, seeding, run-once script
├── workers/sync.worker.ts        BullMQ queue, job scheduler, worker, heartbeat, manual trigger
├── modules/<feature>/            routes (controller handlers) + services per feature
├── sockets/                      Redis → Socket.IO relay, event types
├── middlewares/error.ts          404 and centralized error envelope
├── utils/                        HTTP helpers (envelope, validation, pagination), schemas, hashing
├── docs/openapi.ts               OpenAPI 3.1 spec served by Swagger UI at /api/docs
├── app.ts / server.ts            Express app; HTTP server, sockets, worker, graceful shutdown
```

Prisma is the repository layer. Services call it directly, so there is no extra repository abstraction.

## Data model

| Model | Purpose | Key constraints |
| --- | --- | --- |
| `Country` | ISO code, name, approximate center, region | PK `code` |
| `AttackSnapshot` | One layer's top lists and distributions for an upstream window, with `source`, window, upstream `lastUpdated`, normalization, `contentHash` | index `(layer, fetchedAt)` |
| `AttackConnection` | origin→target share within a snapshot | unique `(snapshotId, origin, target)`, FKs to `Country` |
| `AttackMetric` | Ranked origins and targets plus dimension distributions | unique `(snapshotId, kind, dimension, key)` |
| `AttackTimeSeries` | A whole normalized series from one fetch (`timestamps[]`, `values[]`) | unique `(seriesKey, contentHash)` |
| `Anomaly` | Point time, value, baseline mean and std, z-score, threshold, window | unique `(seriesKey, timestamp)` |
| `AlertRule` / `Alert` | Rules and the alerts they raised (dedupe key, severity, read state) | index `(dedupeKey, createdAt)` |
| `SynchronizationLog` | Each run's status, request and failure counts, latency, records created, errors | index `startedAt` |

**Deduplication.** A snapshot is written only when the hash of its normalized content differs from the previous
snapshot of the same layer. Series are unique per `(seriesKey, contentHash)`. Anomalies are unique per data point.
Alerts are suppressed while one with the same `rule + series` key is inside the rule's cooldown.

## Ingestion, per sync

For each layer (L3, L7), with a 1-day window:

1. `top/attacks` (50 pairs), `top/locations/origin` (20), `top/locations/target` (20)
2. `summary/{dim}`: L3 uses PROTOCOL, VECTOR, DURATION, BITRATE and IP_VERSION. L7 uses HTTP_METHOD, HTTP_VERSION,
   IP_VERSION and MITIGATION_PRODUCT
3. `timeseries` over 7 days at a 1-hour interval, `MIN0_MAX` (global)

Then, for the top `ANOMALY_COUNTRY_COUNT` L3 targets and any country that has its own rule, an L3 `timeseries` with
`location=XX&direction=TARGET`.

Each step is guarded. If one call fails, the run is marked `PARTIAL` and carries on. If everything fails, the run is
`FAILED` and a deduplicated SYSTEM alert is raised. Stored data keeps being served, and the API's freshness flag
(`stale`) turns true after 3 missed intervals plus 30 minutes, or right after a failed run.

A layer snapshot is stored only when every one of its calls succeeded, so a failed distribution never replaces a
complete snapshot with one missing that chart. Alerts are raised from the database at the end of each run: every
anomaly from the last 6 hours not yet checked against the rules (`alertsCheckedAt` is null). An anomaly stored by a
run that crashed before alerting is picked up by the next run.

## Anomaly detection

`rollingZScores(values, { window, threshold, minPoints })`:

- The baseline for point *i* is the preceding `window` points. Point *i* itself is excluded, so a spike cannot mask itself.
- Points with fewer than `minPoints` baseline values get no verdict (insufficient history).
- `std` is floored at `max(5% of |mean|, 1e-6)`, so flat or zero baselines give finite scores.
- Only increases (`z ≥ threshold`) are flagged.
- Detection runs inside a single fetched series, because MIN0_MAX scaling differs between fetches.
- Every anomaly is stored. Only points from the last 6 hours can raise alerts, so the first sync after a long gap does not fire alerts for old history.

Severity is derived from z relative to the rule threshold: ≥1.2× medium, ≥1.5× high, ≥2× critical.

## Real-time updates

The worker publishes `sync:completed` (with `changed` and `sourceChanged` flags) and `alert:new` on a
Redis channel. Each API process relays them to Socket.IO clients. The frontend does not trust event payloads as
data. It invalidates the related queries and refetches from REST, and only when `changed` is true. socket.io-client
reconnects with backoff, and the top bar shows the channel state. Each API process accepts at most 20 live
connections per client IP (found like Express's `trust proxy`) and 5000 in all.

## Frontend

```
frontend/src
├── api/          fetch client (envelope unwrap, ApiError) and TanStack Query hooks
├── stores/       Zustand: shared filters (layer, range, selected country) and visualization preferences (persisted)
├── hooks/        live updates (Socket.IO), country lookup, fullscreen
├── features/     visualization data shaping (per-layer relative strength, per-country peak)
├── components/
│   ├── ui/       shadcn components plus the Aceternity Globe and World Map (extended)
│   ├── globe/    ThreatGlobe (connections → arcs and markers, tooltip)
│   ├── map/      ThreatMap (arcs, density, direction filter, tooltip)
│   ├── charts/   Recharts wrappers (activity, distribution, stacked shares, anomaly band)
│   └── shared/   Panel, Stat, states (loading, empty, error), Segmented, CountrySearch, RankList, CSV
├── layouts/      shell: sidebar, top bar, notifications, sync indicator
├── pages/        one lazy-loaded route per module
└── routes/       router
```

**Globe extensions** (`components/ui/globe.tsx`): per-arc stroke, markers that can be hovered and selected, polygon
highlight, pause and speed for arcs and rings, zoomable OrbitControls, and memoized scene and camera. Picking uses
one invisible sphere: the hit point is converted to lat/lng, then matched to the nearest marker within 3°, or to
the containing country polygon by point-in-polygon test. This avoids raycasting thousands of hex meshes, and keeps
the atmosphere sphere from swallowing every hit.

**Map extensions** (`components/ui/world-map.tsx`): the dotted map and the overlay share one SVG viewBox, and points
are projected through dotted-map's own grid, so markers line up with the dots. It also adds per-arc width, colour and
opacity, directional dash animation, density gradients, keyboard-focusable markers, and wheel/drag zoom and pan.

**Performance.** Globe and map are lazy-loaded chunks. The number of connections drawn is capped (default 40) and
adjustable. Arc, marker and point arrays are memoized. Charts disable animation, and reduced-motion preferences are
respected.

## Security

- Helmet, CORS allow-list, JSON body limit (100 KB), API rate limit (300 requests/min) and manual-sync rate limit (2/min)
- Zod validation on every query and body. Upstream responses are validated before use
- Radar token only on the server. Pino redacts authorization headers
- CSV export escapes cells and neutralises formula injection
- Graceful shutdown closes HTTP, sockets, worker, queue, Prisma and Redis
