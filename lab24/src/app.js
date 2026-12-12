import Koa from 'koa';
import Router from '@koa/router';
import { bodyParser } from '@koa/bodyparser';
import cors from '@koa/cors';
import helmet from 'koa-helmet';
import pino from 'pino';
import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';
import { authRoutes } from './routes/auth.js';
import { userRoutes } from './routes/users.js';
import { AuthService } from './services/auth.js';
import { UserService } from './services/userService.js';
import { schemas, HttpError } from './validation.js';
import { dbMiddleware, errorMiddleware, limitRequests, loggerMiddleware } from './middleware.js';
import { documentation } from './docs.js';

export function createApp({ db, config, notify = () => {}, log = pino({ level: config.logLevel }) }) {
  const app = new Koa({ proxy: config.trustProxy });
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  const labelNames = ['method', 'path', 'status'];
  const requests = new Counter({ name: 'http_requests_total', help: 'HTTP requests', labelNames, registers: [registry] });
  const latency = new Histogram({ name: 'http_request_duration_seconds', help: 'HTTP duration', labelNames, registers: [registry] });
  const auth = new AuthService(db, config.secret, log);
  const service = new UserService(db, config, log);
  const validation = schemas(config.group);
  const ops = new Router({ strict: true });

  app.use(async (ctx, next) => {
    ctx.state.requestStart = Date.now();
    ctx.set('X-Group', /^[\x20-\x7e]+$/.test(config.group) ? config.group : encodeURIComponent(config.group));
    await next();
  });
  app.use(loggerMiddleware(log, { latency, requests }));
  app.use(errorMiddleware(log));
  app.use(helmet({
    contentSecurityPolicy: {
      directives: { upgradeInsecureRequests: config.production ? [] : null },
    },
  }));
  app.use(cors({
    origin: (ctx) => config.allowedOrigins.includes(ctx.get('Origin')) ? ctx.get('Origin') : '',
    allowHeaders: ['Content-Type', 'Authorization'],
    exposeHeaders: ['X-Group'],
  }));
  app.use(limitRequests(config.rateLimit));
  app.use(dbMiddleware(db));
  app.use(bodyParser({ enableTypes: ['json'], jsonLimit: '1mb' }));
  app.on('error', (err) => log.error({ err }, 'Ошибка обработки HTTP'));

  const ready = async (ctx) => {
    try {
      await ctx.db.command({ ping: 1 }, { timeoutMS: 1500 });
      ctx.body = { status: 'ok', db: 'connected' };
    } catch {
      throw new HttpError(503, 'Database unavailable');
    }
  };
  ops.get('/health', async (ctx) => {
    await ready(ctx);
    ctx.body.uptime = Math.floor(process.uptime());
  });
  ops.get('/ready', ready);
  ops.get('/metrics', async (ctx) => {
    ctx.set('Content-Type', registry.contentType);
    ctx.body = await registry.metrics();
  });
  documentation(ops);

  for (const router of [ops, authRoutes(auth, validation), userRoutes({ service, auth, schemas: validation, notify })]) {
    app.use(router.routes()).use(router.allowedMethods());
  }
  return app;
}
