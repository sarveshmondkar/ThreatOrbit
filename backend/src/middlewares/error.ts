import type { ErrorRequestHandler, RequestHandler } from 'express';
import { HttpError } from '../utils/http.js';
import { logger } from '../lib/logger.js';

export const notFound: RequestHandler = (req, _res, next) =>
  next(new HttpError(404, `Route ${req.path} not found`));

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  void _next;
  const status = err instanceof HttpError ? err.status : 500;
  if (status >= 500) logger.error({ err }, 'unhandled error');
  res.status(status).json({
    success: false,
    error: {
      message: status >= 500 ? 'Internal server error' : err.message,
      ...(err instanceof HttpError && err.details ? { details: err.details } : {}),
    },
  });
};
