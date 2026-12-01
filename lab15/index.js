const { performance } = require('node:perf_hooks');
const Koa = require('koa');
const Router = require('@koa/router');
const { bodyParser } = require('@koa/bodyparser');
const { makeStudents, listStudents } = require('./students');

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

function homePage(group) {
  const now = new Date();
  const time = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'medium' }).format(now);
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Лабораторная работа №15</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;background:#f4f6f9;color:#202a35;font:17px/1.55 system-ui,sans-serif}
    main{max-width:720px;margin:clamp(24px,9vw,90px) auto;background:#fff;padding:clamp(24px,6vw,48px);border:1px solid #d7e0e9;border-radius:10px}
    h1{margin:0;color:#183351;font-size:clamp(26px,5vw,38px);line-height:1.2}
    .subtitle{margin-top:10px;color:#40556b}
    dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;margin:24px 0}
    dt{font-weight:650}dd{margin:0}
    nav{display:flex;flex-wrap:wrap;gap:12px 24px;border-top:1px solid #d7e0e9;padding-top:18px}
    a{color:#175e9c}a:focus-visible{outline:2px solid currentColor;outline-offset:3px}
    @media(max-width:760px){main{margin-inline:16px}} @media(max-width:390px){dl{display:block}dd{margin:0 0 8px}}
  </style>
</head>
<body><main>
  <h1>Лабораторная работа №15</h1>
  <p class="subtitle">HTTP-сервер на Koa.js</p>
  <p>Добро пожаловать! Сервер запущен.</p>
  <dl>
    <dt>Студентка</dt><dd>Голубович Алиса</dd>
    <dt>Группа</dt><dd>${escapeHtml(group)}</dd>
    <dt>Дата и время</dt><dd><time datetime="${now.toISOString()}">${escapeHtml(time)}</time></dd>
  </dl>
  <nav aria-label="Маршруты API">
    <a href="/api/users">Пользователи</a>
    <a href="/students?limit=5&amp;offset=10">Студенты</a>
    <a href="/students?group=${escapeHtml(encodeURIComponent(group))}&amp;limit=5">Студенты группы ${escapeHtml(group)}</a>
  </nav>
</main></body>
</html>`;
}

function collectionRoutes(router, prefix, initial, withCourse) {
  const rows = new Map(initial.map((row) => [row.id, row]));
  let nextId = Math.max(0, ...rows.keys()) + 1;

  function get(ctx) {
    const key = ctx.params.id;
    const row = /^\d+$/.test(key) ? rows.get(Number(key)) : undefined;
    ctx.assert(row, 404, 'Запись не найдена');
    return row;
  }

  function fields(ctx, current) {
    const input = ctx.request.body;
    const keys = withCourse ? ['name', 'group', 'course'] : ['name', 'group'];
    ctx.assert(input && typeof input === 'object' && !Array.isArray(input), 400, 'Ожидается JSON-объект');
    const present = Object.keys(input);
    ctx.assert(present.length && present.every((key) => keys.includes(key)), 400, 'Проверьте поля записи');
    const next = { ...current, ...input };
    for (const key of ['name', 'group']) {
      ctx.assert(typeof next[key] === 'string' && next[key].trim() &&
        next[key].trim().length <= 100, 400, `Поле ${key} должно быть строкой от 1 до 100 символов`);
      next[key] = next[key].trim();
    }
    if (withCourse) {
      ctx.assert(Number.isInteger(next.course) && next.course >= 1 && next.course <= 4, 400, 'Курс должен быть целым числом от 1 до 4');
    }
    return next;
  }

  router.get(prefix, (ctx) => {
    if (withCourse) listStudents(ctx, rows);
    else ctx.body = [...rows.values()];
  });
  router.get(`${prefix}/:id`, (ctx) => { ctx.body = get(ctx); });
  router.post(prefix, (ctx) => {
    const values = fields(ctx);
    const row = { id: nextId++, ...values };
    rows.set(row.id, row);
    ctx.status = 201;
    ctx.set('Location', `${prefix}/${row.id}`);
    ctx.body = row;
  });
  router.put(`${prefix}/:id`, (ctx) => {
    const current = get(ctx);
    const updated = fields(ctx, current);
    rows.set(current.id, updated);
    ctx.body = updated;
  });
  router.delete(`${prefix}/:id`, (ctx) => {
    const row = get(ctx);
    rows.delete(row.id);
    ctx.body = { message: 'Запись удалена', id: row.id };
  });
}

function createApp({ group = process.env.LAB_GROUP || '478', log = console.log } = {}) {
  const app = new Koa();
  const router = new Router();
  app.use(async (ctx, next) => {
    const start = new Date();
    const timer = performance.now();
    try {
      await next();
    } finally {
      const end = new Date();
      log(`[${start.toISOString()}] ${ctx.method} ${ctx.path} - ${Math.round(performance.now() - timer)}ms (${ctx.status}, до ${end.toISOString()})`);
    }
  });
  app.use(async (ctx, next) => {
    try {
      await next();
      if (ctx.status >= 400 && !ctx.body) ctx.throw(ctx.status);
    } catch (error) {
      const status = error.status || 500;
      ctx.status = status;
      ctx.body = { error: status === 500 ? 'Внутренняя ошибка сервера' : error.message, status };
    }
  });
  app.use(bodyParser({ enableTypes: ['json'], jsonLimit: '32kb' }));

  router.get('/', (ctx) => {
    ctx.type = 'html';
    ctx.body = homePage(group);
  });
  router.get('/protected', (ctx) => {
    ctx.assert(ctx.get('Authorization').trim(), 401, 'Нужен заголовок Authorization');
    ctx.body = { message: 'Запрос прошёл проверку заголовка' };
  });
  router.get('/error', () => { throw new Error('Проверка обработчика ошибок'); });
  collectionRoutes(router, '/api/users', [
    { id: 1, name: 'Иванов Иван', group }, { id: 2, name: 'Петрова Анна', group },
  ], false);
  collectionRoutes(router, '/students', makeStudents(group), true);
  app.use(router.routes()).use(router.allowedMethods());
  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('PORT должен быть числом от 0 до 65535.');
    process.exitCode = 1;
  } else {
    const server = createApp().listen(port, '127.0.0.1', () => {
      console.log(`Koa: http://127.0.0.1:${server.address().port}`);
    });
    server.on('error', (error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
}

module.exports = { createApp };
