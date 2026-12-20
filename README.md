# ThreatOrbit

Global DDoS threat-intelligence dashboard built on the [Cloudflare Radar](https://radar.cloudflare.com/) API.
It shows Layer 3/4 and Layer 7 DDoS activity on a 3D globe and a 2D map, with historical analytics, per-country
intelligence, snapshot replay, statistical anomaly detection and alerting.

ThreatOrbit only monitors. It has no attack, flooding or load-testing features.

> **What the numbers mean.** Cloudflare Radar publishes normalized data: shares of mitigated attacks (percent)
> and min-max-normalized activity series (0–100). ThreatOrbit never turns these into attack counts, never sums
> shares from different distributions, and never compares values across layers. Arcs are aggregated
> origin→target shares for a time window, not individual attacks. "Origin" is where Cloudflare saw the traffic
> come from. It does not identify the attacker or their nationality. Country markers sit at approximate
> geographic centers.

## Features

| Module | What it does |
| --- | --- |
| Overview | Top targets and origins per layer, an interactive globe, the most active connections, trend charts, protocol mix, anomalies, alerts and sync status |
| Threat Globe | Aceternity UI Globe with directional arcs (thickness = relative share), country markers, hover tooltips, click-to-select on any land area, zoom, auto-rotate, pause, speed, fullscreen and search |
| Threat Map | Aceternity UI World Map with animated arcs, density circles, incoming/outgoing filter, zoom and pan, hover and selection. Selection is shared with the globe |
| Analytics | L3 vs L7 trend overlay, period-over-period change, distributions (protocol, vector, duration, bitrate, IP version, HTTP method/version, mitigation product), distribution over time, rankings, origin→target pairs, target geography, CSV export |
| Country Intelligence | Incoming and outgoing L3 series (Radar `direction`), L7 location series, top origins and destinations, incoming protocol mix, stored anomalies, connection map |
| Historical Replay | Plays stored snapshots in order (play, pause, restart, speed, slider, date range) on the map or the globe |
| Anomalies | Rolling z-score explorer with adjustable window and threshold, plus the stored anomaly log |
| Alerts | Rule-based alerts (global or country, per layer, z threshold, cooldown), severity, read/unread, history, notification center, toast on new alert |
| System Health | Radar connectivity, latency, last and next sync, freshness, queue counts, failed syncs, worker heartbeat, Postgres and Redis checks, cache hit ratio, manual sync |
| Settings | Default range and layer, visualization preferences, admin sign-in, attribution |

## Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, shadcn/ui (Base UI), Aceternity UI Globe and World Map,
  TanStack Query, Zustand, React Router, Recharts, Motion (Framer Motion), Lucide, Three.js and React Three Fiber
- **Backend:** Node.js, Express 5, TypeScript, PostgreSQL with Prisma, Redis (ioredis), BullMQ, Socket.IO, Zod, Axios,
  Swagger UI, Pino
- **Tooling:** Docker Compose, ESLint, Prettier, Vitest

The architecture is described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start (local)

Requirements: Node.js 22+ and Docker.

```powershell
docker compose up -d postgres redis
```

```powershell
cd backend; npm install; copy .env.example .env; npx prisma migrate deploy; npm run db:seed; npm run dev
```

```powershell
cd frontend; npm install; npm run dev
```

Open http://localhost:5173. The API docs are at http://localhost:4000/api/docs.

The app only ever shows Cloudflare Radar data. The token is checked with one Radar call at startup and before every
sync. If it is missing, rejected by Cloudflare, or Radar is unreachable, nothing new is fetched: every page shows a
"No new data" banner with the reason, the pages keep showing the data already received from Cloudflare, and
analytics views that call Radar directly show an error. When the token works again, the next sync resumes on its own.
The synthetic fixtures in `backend/fixtures/demo` are used only by the backend tests, never by the running app.

Postgres is published on host port **5433** (this machine only), so it does not clash with a local Postgres on 5432. If port 4000 is
taken, start the backend with `PORT=4100` and the frontend with `API_PROXY=http://localhost:4100`.

## Cloudflare API token

1. Go to https://dash.cloudflare.com/profile/api-tokens and choose **Create Token**, then **Custom token**.
2. Under Permissions, add **Account → Radar → Read**.
3. Put the token in `backend/.env` as `CLOUDFLARE_API_TOKEN=...` and restart the backend.

The token stays on the server. The browser only talks to the ThreatOrbit API.

## Configuration (`backend/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://threatorbit:threatorbit@localhost:5433/threatorbit` | Postgres connection |
| `REDIS_URL` | `redis://localhost:6379` | Cache, queue, pub/sub |
| `CLOUDFLARE_API_TOKEN` | empty (no data until set) | Radar API token |
| `ADMIN_TOKEN` | empty | Needed for every change (alert rules, marking alerts read, manual sync). Sign in with it on the app's Settings page: the browser then holds only an HttpOnly, SameSite=Strict session cookie (7 days; changing the token signs everyone out), never the token. Scripts can send `Authorization: Bearer <token>` instead. If empty, changes are allowed in development and refused when `NODE_ENV=production` |
| `RETENTION_DAYS` | `30` | Snapshots and sync logs older than this are deleted after each sync; only the newest copy of each time series is kept |
| `SYNC_INTERVAL_MINUTES` | `5` | Worker schedule. A snapshot is stored only when Radar's data changed since the last one |
| `RUN_WORKER` | `true` | Run the BullMQ worker in this process. Set `false` on extra API replicas |
| `ANOMALY_WINDOW` / `ANOMALY_Z_THRESHOLD` / `ANOMALY_MIN_POINTS` | `24` / `3` / `12` | Detector defaults |
| `ANOMALY_COUNTRY_COUNT` | `5` | How many top target countries get per-country series each sync |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed browser origins (comma-separated) |

## Scripts

| | Backend | Frontend |
| --- | --- | --- |
| Dev server | `npm run dev` | `npm run dev` |
| Type check | `npm run typecheck` | `npm run typecheck` |
| Lint | `npm run lint` | `npm run lint` |
| Tests | `npm test` (integration tests need Postgres and Redis) | `npm test` |
| Build | `npm run build` | `npm run build` |
| One-off sync | `npm run sync:once` | |

## Full stack in containers

```powershell
docker compose --profile app up -d --build
```

The UI is served at http://localhost:8080. nginx proxies `/api` and `/socket.io` to the backend and adds the page's
security headers (`frontend/security-headers.conf`). The backend runs `prisma migrate deploy` and seeds reference
data on startup. Postgres, Redis and the backend listen on this machine only.

### On a server, with HTTPS

1. Copy `.env.example` to `.env` (next to `docker-compose.yml`) and fill it in: data store passwords, your domain as
   `DOMAIN` and `CORS_ORIGIN=https://<domain>`, and `TRUST_PROXY=2`. If you set
   `REDIS_PASSWORD`, backend/.env needs no change: compose builds the container's `REDIS_URL` itself.
2. In `backend/.env`, set the Cloudflare token and a long random `ADMIN_TOKEN` (`openssl rand -hex 32`).
3. Point the domain's DNS at the server, open ports 80 and 443, and run:

```powershell
docker compose --profile https up -d --build
```

Caddy gets and renews a Let's Encrypt certificate on its own and redirects HTTP to HTTPS. Only ports 80 and 443 are
public. `POSTGRES_PASSWORD` only applies when the data volume is first created; to change it on an existing volume,
run `ALTER USER threatorbit PASSWORD '...'` in Postgres first.

Analytics queries that miss the cache call Cloudflare live, so they are capped: 120 requests a minute per visitor, and
120 new Cloudflare calls a minute for all visitors together. Past that, the API answers 503 "try again in a minute"
instead of using up the token's Cloudflare quota, which the background sync also needs.

## Deploying on free or cheap tiers

- **Database:** Neon or Supabase free Postgres. Set `DATABASE_URL`.
- **Redis:** use a Redis that is not billed per command, such as the hosting platform's own Redis (Railway, Render
  Key Value, Fly) or a fixed-price Upstash plan. Even with nobody using the app, the job queue sends about 100 Redis
  commands a minute (about 4.5 million a month), which uses up per-command free tiers within days.
- **Backend:** Render, Railway or Fly.io from `backend/Dockerfile`. Run a single instance with `RUN_WORKER=true`, or
  add API replicas with `RUN_WORKER=false`. The job scheduler ID keeps syncs deduplicated either way.
- **Frontend:** Build `frontend/` on Vercel, Netlify or Cloudflare Pages with `VITE_API_URL=https://your-api`, and add
  that site's origin to the backend's `CORS_ORIGIN`. Alternatively, deploy `frontend/Dockerfile` next to the API.
- Set `NODE_ENV=production`, set a long random `ADMIN_TOKEN` (for example `openssl rand -hex 32`), and keep both
  tokens in the host's secret store. Without `ADMIN_TOKEN`, a production server refuses all changes.
- With the default 30-day retention, the database stays around 400 MB, just under the 0.5 GB of typical free Postgres plans. Lower
  `RETENTION_DAYS` if your plan is smaller.

## API limitations and how they are handled

- **No absolute counts.** Radar returns shares and normalized series. The UI labels units everywhere and the arcs
  encode relative share within a layer.
- **Normalization is per response.** Each `MIN0_MAX` series is scaled to its own window, so ThreatOrbit stores whole
  series per fetch and runs anomaly detection inside one series. Period-over-period comparison fetches twice the
  range as one series and compares the two halves.
- **Layer 7 has no `direction` parameter.** Country pages show L3 incoming and outgoing separately, and L7 only as
  location-filtered activity.
- **Layer 7 "attacks" include WAF and bot mitigations.** Every L7 query is pinned to `mitigationProduct=DDOS`, except
  the mitigation-product breakdown, which is labelled as covering all mitigations.
- **The L3 `top/attacks` schema in the reference lists only origin fields.** Pairs without a target are dropped
  during normalization, so a schema change shows up as an empty connection list rather than bad arcs.
- **No published rate limit.** All upstream calls go through the scheduled worker or a shared 15-minute Redis cache
  (never one call per user), with timeouts, retries with exponential backoff and jitter, and `Retry-After` handling.

## Data licensing

Cloudflare Radar data is licensed under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The UI
credits Cloudflare Radar in the sidebar, in Settings, and in `/api/meta`. Non-commercial use only.
