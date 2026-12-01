import Koa from 'koa';
import { bodyParser } from '@koa/bodyparser';
import { group, monitor, openPool } from './config/db.js';
import { migrate } from './migrations/index.js';
import { createCache, errors } from './middleware/index.js';
import { makeRouter } from './routes/index.js';

const pool = openPool();
try {
  const monitorDb = monitor(pool);
  const applied = await migrate(monitorDb.db);
  console.log('Пул MySQL (до 10 соединений), группа ' + group + ', миграций применено: ' + applied.length);
  const app = new Koa();
  const cache = createCache();
  app.use(errors);
  app.use(async (ctx, next) => { ctx.db = monitorDb.db; await next(); });
  app.use(bodyParser({ enableTypes: ['json'], jsonLimit: '64kb' }));
  app.use(cache.use);
  const router = makeRouter(cache, monitorDb.report);
  app.use(router.routes()).use(router.allowedMethods());
  const server = app.listen(Number(process.env.PORT || 3000), '127.0.0.1', () => {
    console.log('Сервер: http://127.0.0.1:' + server.address().port);
  });
  server.once('error', async error => { console.error(error.message); process.exitCode = 1; await pool.promise().end(); });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(() => pool.promise().end()));
} catch (error) {
  console.error(error.code || error.message);
  process.exitCode = 1;
  await pool.promise().end();
}
