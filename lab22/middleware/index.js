const statusCodes = {
  ER_DUP_ENTRY: 409, ER_NO_REFERENCED_ROW: 400, ER_NO_REFERENCED_ROW_2: 400,
  ECONNREFUSED: 503, ETIMEDOUT: 503, PROTOCOL_CONNECTION_LOST: 503,
};
export async function errors(ctx, next) {
  try {
    await next();
    if (ctx.status === 404 && ctx.body == null) {
      ctx.status = 404;
      ctx.body = { error: 'Маршрут не найден', status: 404 };
    }
  } catch (error) {
    const status = statusCodes[error.code] || error.status || 500;
    ctx.status = status;
    const messages = { 409: 'Такая запись уже есть', 503: 'MySQL временно недоступна', 500: 'Внутренняя ошибка' };
    ctx.body = { error: messages[status] || error.message, status };
    if (status >= 500) ctx.app.emit('error', error, ctx);
  }
}

export function createCache(ttl = 60_000) {
  const map = new Map();
  let hits = 0;
  let misses = 0;
  let version = 0;
  return {
    stats: () => ({ entries: map.size, hits, misses, ttlSeconds: ttl / 1000, cacheHitRate: hits ? hits / (hits + misses) : 0 }),
    async use(ctx, next) {
      if (ctx.path === '/api/cache/stats' || ctx.path === '/api/metrics') return next();
      if (ctx.method !== 'GET') {
        await next();
        if (ctx.status >= 200 && ctx.status < 300) { version++; map.clear(); }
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
