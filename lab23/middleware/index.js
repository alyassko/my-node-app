import { performance } from 'node:perf_hooks';
import { group } from '../config/db.js';

export async function errors(ctx, next) {
  try {
    await next();
    if (ctx.status === 404 && ctx.body == null) {
      ctx.status = 404;
      ctx.body = { error: 'Маршрут не найден', status: 404 };
    }
  } catch (error) {
    const status = error.code === 11000 ? 409 : error.code === 121 ? 400 : error.status || 500;
    ctx.status = status;
    const messages = { 409: 'Такой email уже есть', 500: 'Ошибка базы данных' };
    ctx.body = { error: messages[status] || error.message, status };
    if (status >= 500) console.error(error.codeName || error.name);
  }
}

export function metrics() {
  let requests = 0;
  let duration = 0;
  let failed = 0;
  return {
    async use(ctx, next) {
      const start = performance.now();
      try { await next(); }
      finally {
        const elapsed = performance.now() - start;
        requests++;
        duration += elapsed;
        if (ctx.status >= 400) failed++;
        console.log('[' + new Date().toISOString() + '] [' + group + '] ' +
          ctx.method + ' ' + ctx.path + ' ' + ctx.status + ' (' + elapsed.toFixed(2) + ' ms)');
      }
    },
    stats: () => ({ requests, averageMs: requests ? duration / requests : 0, errors: failed }),
  };
}

export function createCache(ttl = 60_000) {
  const map = new Map();
  let version = 0;
  let hits = 0;
  let misses = 0;
  const clear = () => { version++; map.clear(); };
  return {
    clear,
    stats: () => ({ hits, misses, entries: map.size, ttlSeconds: ttl / 1000 }),
    async use(ctx, next) {
      if (!ctx.path.startsWith('/api/students')) return next();
      if (ctx.method !== 'GET') {
        await next();
        if (ctx.status >= 200 && ctx.status < 300) clear();
        return;
      }
      const now = Date.now();
      for (const [key, item] of map) if (item.expires <= now) map.delete(key);
      const item = map.get(ctx.url);
      if (item) {
        hits++;
        ctx.set('X-Cache', 'HIT');
        ctx.body = item.body;
        return;
      }
      misses++;
      const current = version;
      await next();
      ctx.set('X-Cache', 'MISS');
      if (ctx.status === 200 && version === current) {
        if (map.size >= 500) map.delete(map.keys().next().value);
        map.set(ctx.url, { expires: Date.now() + ttl, body: ctx.body });
      }
    },
  };
}
