import Koa from 'koa';
import { bodyParser } from '@koa/bodyparser';
import { once } from 'node:events';
import { dbName, makeClient } from './config/db.js';
import { ensureCollection } from './models/student.js';
import { createCache, errors, metrics } from './middleware/index.js';
import { makeRouter } from './routes/index.js';
import { watchStudents } from './streams/students.js';

const client = makeClient();
let watcher;
try {
  await client.connect();
  const db = client.db(dbName);
  const topology = await db.admin().command({ hello: 1 });
  if (!topology.setName && topology.msg !== 'isdbgrid') throw new Error('Для лабораторной нужен реплика-сет MongoDB');
  const students = await ensureCollection(db);
  const indexes = (await students.indexes()).map(index => index.name).join(', ');
  const cache = createCache();
  const stats = metrics();
  watcher = await watchStudents(students, db, Number(process.env.WS_PORT || 3001), cache.clear);
  const app = new Koa();
  app.use(stats.use);
  app.use(errors);
  app.use(async (ctx, next) => {
    ctx.db = db;
    ctx.mongoClient = client;
    await next();
  });
  app.use(bodyParser({ enableTypes: ['json'], jsonLimit: '64kb' }));
  app.use(cache.use);
  const router = makeRouter(cache, stats);
  app.use(router.routes()).use(router.allowedMethods());
  const server = app.listen(Number(process.env.PORT || 3000), '127.0.0.1');
  await once(server, 'listening');
  console.log('MongoDB:', dbName, '; индексы:', indexes);
  console.log('API: http://127.0.0.1:' + server.address().port);
  console.log('Change Stream и WebSocket: ws://127.0.0.1:' + watcher.port);
  async function stop() {
    server.close();
    try { await watcher.stop(); }
    finally { await client.close(); }
  }
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stop().catch(console.error));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
  try { await watcher?.stop(); }
  finally { await client.close(); }
}
