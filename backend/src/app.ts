import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { openapi } from './docs/openapi.js';
import { logger } from './lib/logger.js';
import { requireAdminForWrites } from './middlewares/admin.js';
import { errorHandler, notFound } from './middlewares/error.js';
import { alertRulesRouter, alertsRouter } from './modules/alerts/alerts.routes.js';
import { analyticsRouter } from './modules/analytics/analytics.routes.js';
import { anomaliesRouter } from './modules/anomalies/anomalies.routes.js';
import { attacksRouter } from './modules/attacks/attacks.routes.js';
import { countriesRouter } from './modules/countries/countries.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { authRouter } from './modules/auth.routes.js';
import { metaRouter } from './modules/meta.routes.js';
import { snapshotsRouter } from './modules/snapshots/snapshots.routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(helmet());
  // credentials: the admin session cookie, when the frontend is served from another origin (VITE_API_URL).
  app.use(cors({ origin: env.CORS_ORIGIN.split(','), credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  if (env.NODE_ENV !== 'test')
    app.use(
      pinoHttp({
        logger,
        autoLogging: { ignore: (r) => r.url === '/api/health/live' },
        serializers: {
          req: (r) => ({ method: r.method, url: r.url }),
          res: (r) => ({ statusCode: r.statusCode }),
        },
      }),
    );
  app.use(
    '/api',
    rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false }),
  );
  app.use('/api', requireAdminForWrites);
  // Routes that can trigger live Cloudflare calls get a tighter per-IP limit (see also the upstream budget).
  const radarLimit = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
  app.use(['/api/analytics', '/api/countries/:code/intelligence'], radarLimit);

  // Swagger UI needs inline scripts/styles, so relax CSP for the docs path only.
  app.use('/api/docs', helmet({ contentSecurityPolicy: false }), swaggerUi.serve, swaggerUi.setup(openapi));
  app.get('/api/openapi.json', (_req, res) => res.json(openapi));

  app.use('/api/auth', authRouter);
  app.use('/api/meta', metaRouter);
  app.use('/api/attacks', attacksRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/countries', countriesRouter);
  app.use('/api/snapshots', snapshotsRouter);
  app.use('/api/anomalies', anomaliesRouter);
  app.use('/api/alerts', alertsRouter);
  app.use('/api/alert-rules', alertRulesRouter);
  app.use('/api/health', healthRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
