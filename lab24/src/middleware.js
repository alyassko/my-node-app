import { HttpError } from './validation.js';

export const dbMiddleware = (db) => async (ctx, next) => {
  ctx.db = db;
  await next();
};

export const errorMiddleware = (log) => async (ctx, next) => {
  try {
    await next();
    if (ctx.status >= 400 && ctx.body == null) ctx.throw(ctx.status);
  } catch (error) {
    let status = error.status ?? 500;
    let message = status >= 500 ? 'Internal server error' : error.message;
    if (error.code === 11000) {
      status = 409;
      message = 'Email already exists';
    } else if (typeof error.code === 'string' && error.code.startsWith('LIMIT_')) {
      status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      message = 'Недопустимый файл.';
    }
    if (status >= 500) log.error({ err: error }, 'Ошибка запроса');
    ctx.status = status;
    ctx.body = { error: message, status, ...(error.details ? { details: error.details } : {}) };
  }
};

export const loggerMiddleware = (log, metrics) => async (ctx, next) => {
  const elapsed = metrics.latency.startTimer();
  try {
    await next();
  } finally {
    const labels = {
      method: ctx.method,
      path: ctx._matchedRoute || 'other',
      status: String(ctx.status),
    };
    elapsed(labels);
    metrics.requests.inc(labels);
    log.info({ ...labels, ms: ctx.state.requestStart ? Date.now() - ctx.state.requestStart : undefined }, 'HTTP');
  }
};

export function limitRequests(maxRequests, now = Date.now) {
  let minute = -1;
  const hits = new Map();
  return async (ctx, next) => {
    const current = now();
    const bucket = Math.floor(current / 60000);
    if (bucket !== minute) {
      hits.clear();
      minute = bucket;
    }
    const count = (hits.get(ctx.ip) || 0) + 1;
    hits.set(ctx.ip, count);
    ctx.set('X-RateLimit-Limit', String(maxRequests));
    ctx.set('X-RateLimit-Remaining', String(Math.max(0, maxRequests - count)));
    if (count > maxRequests) {
      ctx.set('Retry-After', String(Math.ceil(((bucket + 1) * 60000 - current) / 1000)));
      throw new HttpError(429, 'Too many requests');
    }
    await next();
  };
}
