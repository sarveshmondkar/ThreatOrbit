// Hand-maintained OpenAPI 3.1 document served at /api/docs.
const q = (name: string, schema: object, description?: string) => ({
  name,
  in: 'query',
  schema,
  description,
});
const layer = q(
  'layer',
  { type: 'string', enum: ['L3', 'L7'] },
  'L3 = Layer 3/4 network, L7 = HTTP application (DDoS mitigations only)',
);
const layerAll = q('layer', { type: 'string', enum: ['L3', 'L7', 'ALL'], default: 'ALL' });
const range = q('range', { type: 'string', example: '7d' }, '<n>d (1-364) or <n>w (1-52)');
const page = [
  q('page', { type: 'integer', minimum: 1 }),
  q('pageSize', { type: 'integer', minimum: 1, maximum: 100 }),
];
const ok = {
  200: {
    description: 'OK',
    content: { 'application/json': { schema: { $ref: '#/components/schemas/Envelope' } } },
  },
};
const get = (summary: string, parameters: object[] = [], tag = 'default') => ({
  get: { summary, tags: [tag], parameters, responses: ok },
});

export const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'ThreatOrbit API',
    version: '1.0.0',
    description:
      'Passive DDoS threat-intelligence API backed by Cloudflare Radar (CC BY-NC 4.0). Values are normalized shares or min-max activity, never raw attack counts. Requests that change something (POST, PUT, PATCH, DELETE) need an admin session cookie (from `POST /auth/login`) or `Authorization: Bearer <ADMIN_TOKEN>`.',
  },
  servers: [{ url: '/api' }],
  components: {
    securitySchemes: {
      admin: { type: 'http', scheme: 'bearer', description: 'ADMIN_TOKEN, for scripts and tools' },
      session: {
        type: 'apiKey',
        in: 'cookie',
        name: 'threatorbit_admin',
        description: 'HttpOnly session cookie set by POST /auth/login',
      },
    },
    schemas: {
      Envelope: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: {},
          meta: { type: 'object' },
          error: { type: 'object', properties: { message: { type: 'string' }, details: {} } },
        },
      },
      AlertRule: {
        type: 'object',
        required: ['name', 'scope'],
        properties: {
          name: { type: 'string' },
          scope: { type: 'string', enum: ['GLOBAL', 'COUNTRY'] },
          layer: { type: ['string', 'null'], enum: ['L3', 'L7', null] },
          countryCode: { type: ['string', 'null'], example: 'US' },
          zThreshold: { type: 'number', default: 3 },
          cooldownMinutes: { type: 'integer', default: 60 },
          enabled: { type: 'boolean', default: true },
        },
      },
    },
  },
  paths: {
    '/auth/login': {
      post: {
        tags: ['auth'],
        summary: 'Exchange the ADMIN_TOKEN for an HttpOnly session cookie (10 tries a minute per IP)',
        requestBody: {
          content: {
            'application/json': {
              schema: { type: 'object', required: ['token'], properties: { token: { type: 'string' } } },
            },
          },
        },
        responses: { 200: { description: 'Signed in' }, 401: { description: 'Wrong token' } },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['auth'],
        summary: 'Clear the admin session cookie',
        responses: { 200: { description: 'Signed out' } },
      },
    },
    '/auth/session': get('Whether this request has admin rights', [], 'auth'),
    '/meta': get('Mode (LIVE/DEMO), attribution and data notes', [], 'meta'),
    '/attacks/overview': get('Latest stored snapshot per layer + freshness', [layerAll], 'attacks'),
    '/attacks/connections': get(
      'Origin→target connections of the latest snapshots with approximate coordinates',
      [
        layerAll,
        q('country', { type: 'string' }),
        q('snapshotId', { type: 'string' }),
        q('limit', { type: 'integer' }),
      ],
      'attacks',
    ),
    '/analytics/dimensions': get('Supported distribution dimensions per layer', [], 'analytics'),
    '/analytics/timeseries': get(
      'Min-max normalized activity series',
      [
        layer,
        range,
        q('location', { type: 'string' }),
        q('direction', { type: 'string', enum: ['ORIGIN', 'TARGET'] }),
      ],
      'analytics',
    ),
    '/analytics/distribution': get(
      'Percentage distribution for a dimension',
      [layer, range, q('dimension', { type: 'string' })],
      'analytics',
    ),
    '/analytics/distribution-series': get(
      'Distribution over time',
      [layer, range, q('dimension', { type: 'string' })],
      'analytics',
    ),
    '/analytics/rankings': get(
      'Top origin/target locations',
      [
        layer,
        range,
        q('direction', { type: 'string', enum: ['origin', 'target'] }),
        q('limit', { type: 'integer' }),
      ],
      'analytics',
    ),
    '/analytics/pairs': get(
      'Top origin→target pairs',
      [layer, range, q('limit', { type: 'integer' }), q('location', { type: 'string' })],
      'analytics',
    ),
    '/analytics/comparison': get(
      'Period-over-period change of mean relative activity',
      [layer, range],
      'analytics',
    ),
    '/countries': get('Countries with approximate centers', [], 'countries'),
    '/countries/{code}/intelligence': {
      get: {
        summary: 'Country intelligence',
        tags: ['countries'],
        parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string' } }, range],
        responses: ok,
      },
    },
    '/snapshots': get(
      'Stored snapshots (paginated)',
      [
        q('layer', { type: 'string' }),
        q('from', { type: 'string', format: 'date-time' }),
        q('to', { type: 'string', format: 'date-time' }),
        ...page,
      ],
      'snapshots',
    ),
    '/snapshots/timeline': get(
      'Chronological snapshot frames for replay',
      [
        q('layer', { type: 'string' }),
        q('from', { type: 'string' }),
        q('to', { type: 'string' }),
        q('limit', { type: 'integer' }),
      ],
      'snapshots',
    ),
    '/snapshots/{id}': {
      get: {
        summary: 'Snapshot detail',
        tags: ['snapshots'],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: ok,
      },
    },
    '/anomalies': get(
      'Detected anomalies (paginated)',
      [q('layer', { type: 'string' }), q('country', { type: 'string' }), ...page],
      'anomalies',
    ),
    '/anomalies/config': get('Detector configuration', [], 'anomalies'),
    '/anomalies/series-keys': get('Series with stored data', [], 'anomalies'),
    '/anomalies/series': get(
      'Stored series with rolling baseline and z-scores',
      [
        q('key', { type: 'string', example: 'L3:global' }),
        q('window', { type: 'integer' }),
        q('threshold', { type: 'number' }),
      ],
      'anomalies',
    ),
    '/alerts': get(
      'Alerts (paginated)',
      [
        q('read', { type: 'string', enum: ['true', 'false'] }),
        q('severity', { type: 'string' }),
        q('type', { type: 'string' }),
        ...page,
      ],
      'alerts',
    ),
    '/alerts/{id}': {
      patch: {
        summary: 'Mark read/unread',
        tags: ['alerts'],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          content: {
            'application/json': { schema: { type: 'object', properties: { read: { type: 'boolean' } } } },
          },
        },
        responses: ok,
      },
    },
    '/alerts/read-all': { post: { summary: 'Mark all read', tags: ['alerts'], responses: ok } },
    '/alert-rules': {
      ...get('List alert rules', [], 'alerts'),
      post: {
        summary: 'Create rule',
        tags: ['alerts'],
        requestBody: {
          content: { 'application/json': { schema: { $ref: '#/components/schemas/AlertRule' } } },
        },
        responses: ok,
      },
    },
    '/alert-rules/{id}': {
      put: {
        summary: 'Replace rule',
        tags: ['alerts'],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          content: { 'application/json': { schema: { $ref: '#/components/schemas/AlertRule' } } },
        },
        responses: ok,
      },
      delete: {
        summary: 'Delete rule',
        tags: ['alerts'],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: ok,
      },
    },
    '/health/live': get('Liveness', [], 'health'),
    '/health/status': get('Full system status', [], 'health'),
    '/health/sync': {
      post: {
        summary: 'Queue a manual synchronization (rate limited)',
        tags: ['health'],
        responses: { 202: { description: 'Queued' } },
      },
    },
  },
};

// Every write operation needs admin rights (session cookie or bearer token); signing in and out don't.
for (const [path, ops] of Object.entries(openapi.paths) as [
  string,
  Record<string, Record<string, unknown>>,
][]) {
  if (path.startsWith('/auth/')) continue;
  for (const m of ['post', 'put', 'patch', 'delete'])
    if (ops[m]) ops[m].security = [{ session: [] }, { admin: [] }];
}
