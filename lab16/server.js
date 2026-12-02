const express = require('express');
const compression = require('compression');
const { rateLimit } = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { parse } = require('csv-parse/sync');
const { stringify } = require('csv-stringify/sync');
const { appendFile } = require('node:fs');
const { performance } = require('node:perf_hooks');
const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const booksModule = require('./books');
const { installDocs } = require('./swagger');

const scryptAsync = promisify(scrypt);
const author = 'Голубович Алиса';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function checked(schema, value) {
  const result = schema.validate(value, { abortEarly: false });
  if (result.error) {
    const names = [...new Set(result.error.details.map((detail) => detail.path.join('.') || 'тело запроса'))];
    throw new HttpError(400, 'Проверьте данные: ' + names.join(', '));
  }
  return result.value;
}

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const publicBook = ({ reviews, ...book }) => book;
const time = (date) => date.toISOString().replace('T', ' ').slice(0, 19);

async function createApp({
  group = process.env.LAB_GROUP || '478',
  level = Number(process.env.LAB_LEVEL || 5),
  logPath = 'operations.log',
  requestLimit = 100,
  secret = process.env.JWT_SECRET || randomBytes(32).toString('hex'),
  adminEmail = process.env.ADMIN_EMAIL,
  adminPassword = process.env.ADMIN_PASSWORD,
} = {}) {
  if (!Number.isInteger(level) || level < 1 || level > 5) throw new Error('LAB_LEVEL должен быть целым числом от 1 до 5');
  const app = express();
  const expert = level === 5;
  const books = booksModule.seedBooks(group, expert);
  const accounts = new Map();
  const cache = new Map();
  let nextId = Math.max(...books.map((book) => book.id)) + 1;

  async function addAccount({ email, password, name }, role) {
    if (accounts.has(email)) throw new HttpError(409, 'Пользователь уже зарегистрирован');
    const salt = randomBytes(16);
    const key = await scryptAsync(password, salt, 64);
    if (accounts.has(email)) throw new HttpError(409, 'Пользователь уже зарегистрирован');
    accounts.set(email, { email, name, role, salt, key });
  }
  if (expert && (adminEmail || adminPassword)) {
    await addAccount(checked(booksModule.registration, { email: adminEmail, password: adminPassword, name: 'Администратор' }), 'admin');
  }

  app.disable('x-powered-by');
  if (level >= 3) {
    app.use((req, res, next) => {
      const start = new Date();
      const elapsed = performance.now();
      res.on('finish', () => {
        const end = new Date();
        const line = '[' + time(start) + '] ' + req.method + ' ' + JSON.stringify(req.originalUrl) + ' ' + res.statusCode
          + ' - ' + (performance.now() - elapsed).toFixed(1) + 'ms, окончание ' + time(end);
        console.log(line);
        if (level >= 4 && req.path.startsWith('/api/')) {
          appendFile(logPath, line + '\n', 'utf8', (error) => {
            if (error) console.error('Не удалось записать журнал:', error.message);
          });
        }
      });
      next();
    });
    app.use(compression({ threshold: 0 }));
    app.use(rateLimit({
      windowMs: 60_000, limit: requestLimit, standardHeaders: 'draft-7', legacyHeaders: true,
      handler: (_req, _res, next) => next(new HttpError(429, 'Слишком много запросов')),
    }));
  }
  app.use(express.json({ limit: '1mb' }));

  function page(title, body) {
    return '<!doctype html><html lang="ru"><meta charset="utf-8"><title>' + title + '</title>'
      + '<style>body{font:17px/1.6 Arial,sans-serif;max-width:660px;margin:45px auto;padding:0 18px}a{color:#235091}</style>'
      + '<h1>' + title + '</h1>' + body + '</html>';
  }
  app.get('/', (_req, res) => {
    const links = ['/', '/about', '/contacts'];
    if (level >= 2) links.push('/api/books', '/api/books/search');
    if (level >= 3) links.push('/error', '/async-error');
    if (level >= 4) links.push('/api/books/stats');
    if (expert) links.push('/api/books/available', '/api-docs');
    res.send(page('Лабораторная работа №16', '<p>Группа: ' + escapeHtml(group) + '</p><p>Дата и время: '
      + new Date().toLocaleString('ru-RU') + '</p><p>Добро пожаловать!</p><h2>Маршруты</h2><ul>'
      + links.map((url) => '<li><a href="' + url + '">' + url + '</a></li>').join('') + '</ul>'));
  });
  app.get('/about', (_req, res) => res.send(page('О разработчике', '<p>' + author + '</p><p>Группа: ' + escapeHtml(group) + '</p>')));
  app.get('/contacts', (_req, res) => res.send(page('Контакты', '<p>' + author + ', группа ' + escapeHtml(group)
    + '.</p><p>Связь по учебным вопросам через группу.</p>')));
  if (level >= 3) {
    app.get('/error', () => { throw new HttpError(500, 'Проверочная синхронная ошибка'); });
    app.get('/async-error', async () => {
      await Promise.resolve();
      throw new HttpError(500, 'Проверочная асинхронная ошибка');
    });
  }

  if (expert) {
    app.post('/auth/register', async (req, res) => {
      await addAccount(checked(booksModule.registration, req.body ?? {}), 'reader');
      res.status(201).json({ message: 'Пользователь зарегистрирован' });
    });
    app.post('/auth/login', async (req, res) => {
      const data = checked(booksModule.login, req.body ?? {});
      const user = accounts.get(data.email);
      const candidate = await scryptAsync(data.password, user?.salt ?? Buffer.alloc(16), 64);
      if (!user || !timingSafeEqual(candidate, user.key)) throw new HttpError(401, 'Неверный email или пароль');
      res.json({ token: jwt.sign({ role: user.role }, secret, { subject: user.email, expiresIn: '1h', algorithm: 'HS256' }) });
    });
    app.get('/api/admin', identify, isAdmin, (_req, res) => res.json({ users: accounts.size, books: books.length }));
    installDocs(app);
  }

  function identify(req, _res, next) {
    const [, token] = req.get('authorization')?.match(/^Bearer (\S+)$/i) ?? [];
    if (!token) throw new HttpError(401, 'Требуется JWT');
    try {
      const data = jwt.verify(token, secret, { algorithms: ['HS256'] });
      req.user = accounts.get(data.sub);
      if (!req.user || req.user.role !== data.role) throw new Error('Неизвестная учётная запись');
    } catch {
      throw new HttpError(401, 'Неверный либо просроченный JWT');
    }
    next();
  }

  function isAdmin(req, _res, next) {
    if (req.user.role !== 'admin') throw new HttpError(403, 'Требуется роль администратора');
    next();
  }

  const reply = (req, res, make) => {
    if (!expert) return res.json(make());
    const key = req.originalUrl;
    const now = Date.now();
    const saved = cache.get(key);
    if (saved?.until > now) return res.set('X-Cache', 'HIT').type('json').send(saved.body);
    const body = JSON.stringify(make());
    if (cache.size >= 1000) cache.delete(cache.keys().next().value);
    cache.set(key, { body, until: now + 300_000 });
    return res.set('X-Cache', 'MISS').type('json').send(body);
  };

  const findBook = (raw) => {
    const id = checked(booksModule.id, raw);
    const book = books.find((entry) => entry.id === id);
    if (!book) throw new HttpError(404, 'Книга не найдена');
    return book;
  };
  const validBook = (fields, id, list) => {
    if (level >= 4 && list.some((book) => book.id !== id && booksModule.normalize(book.title) === booksModule.normalize(fields.title)
      && booksModule.normalize(book.author) === booksModule.normalize(fields.author))) {
      throw new HttpError(409, 'Такая книга уже есть');
    }
    if (expert && fields.isbn && list.some((book) => book.id !== id && book.isbn === fields.isbn)) {
      throw new HttpError(409, 'Этот ISBN уже используется');
    }
    return fields;
  };
  function makeBook(fields, id, list) {
    if (expert) {
      if (!fields.isbn) {
        let number = 900_000_000 + id;
        while (list.some((book) => book.isbn === booksModule.isbnFromNumber(number))) number++;
        fields.isbn = booksModule.isbnFromNumber(number);
      }
      fields.available ??= true;
      fields.reviews = [];
    }
    return { ...validBook(fields, id, list), id };
  }

  if (level >= 2) {
    const router = express.Router();
    if (expert) router.use(identify);
    router.get('/', (req, res) => reply(req, res, () => {
      const query = level >= 4 ? checked(booksModule.query, req.query) : {};
      if (query.yearFrom > query.yearTo) throw new HttpError(400, 'Год начала диапазона больше года окончания');
      return booksModule.filterBooks(books, query).map(publicBook);
    }));
    router.get('/search', (req, res) => reply(req, res, () => booksModule.filterBooks(books, checked(booksModule.authorSearch, req.query)).map(publicBook)));
    if (level >= 4) router.get('/stats', (req, res) => reply(req, res, () => booksModule.bookStats(books)));

    if (expert) {
      router.get('/available', (req, res) => reply(req, res, () => books.filter((book) => book.available).map(publicBook)));
      router.get('/recommendations', (req, res) => reply(req, res, () => {
        const { genre, limit } = checked(booksModule.recommendations, req.query);
        return books.filter((book) => book.genre === genre && book.available).slice(0, limit).map(publicBook);
      }));
      router.get('/export', (req, res) => {
        const { format } = checked(booksModule.format, req.query);
        if (format === 'json') return reply(req, res, () => books.map(publicBook));
        const output = stringify(books.map((book) => ({ ...book, available: String(book.available) })), { columns: booksModule.csvColumns, header: true });
        res.attachment('books.csv').type('text/csv; charset=utf-8').send(output);
      });
      const upload = multer({ limits: { fileSize: 1_000_000, files: 1 }, storage: multer.memoryStorage() });
      router.post('/import', isAdmin, upload.single('file'), express.text({ type: 'text/csv', limit: '1mb' }), (req, res) => {
        const csv = req.file?.buffer ?? req.body;
        if (!Buffer.isBuffer(csv) && typeof csv !== 'string') throw new HttpError(400, 'Приложите CSV-файл в поле file');
        let rows;
        try { rows = parse(csv, { columns: true, bom: true, skip_empty_lines: true, trim: true }); }
        catch { throw new HttpError(400, 'Ошибка формата CSV'); }
        if (!rows.length) throw new HttpError(400, 'CSV-файл не содержит книг');
        const list = books.slice();
        for (const [index, row] of rows.entries()) {
          for (const key of ['genre', 'isbn', 'available']) {
            if (row[key] === '') delete row[key];
          }
          try { list.push(makeBook(checked(booksModule.required, row), nextId + index, list)); }
          catch (error) {
            if (!(error instanceof HttpError)) throw error;
            throw new HttpError(error.status, 'Строка ' + (index + 2) + ': ' + error.message);
          }
        }
        for (const book of list.slice(books.length)) books.push(book);
        nextId += rows.length;
        cache.clear();
        res.status(201).json({ imported: rows.length });
      });
      router.post('/:id/reviews', (req, res) => {
        const book = findBook(req.params.id);
        const review = { ...checked(booksModule.review, req.body ?? {}), reader: req.user.name, createdAt: new Date().toISOString() };
        book.reviews.push(review);
        cache.clear();
        res.status(201).json(review);
      });
    }

    router.get('/:id', (req, res) => reply(req, res, () => findBook(req.params.id)));
    const admin = expert ? [isAdmin] : [];
    router.post('/', ...admin, (req, res) => {
      const validated = checked(booksModule.required, req.body ?? {});
      const book = makeBook(validated, nextId, books);
      books.push(book);
      nextId++;
      cache.clear();
      res.status(201).json(publicBook(book));
    });
    router.put('/:id', (req, res) => {
      const current = findBook(req.params.id);
      const changes = checked(booksModule.update, req.body ?? {});
      if (expert && req.user.role !== 'admin' && ('isbn' in changes)) throw new HttpError(403, 'ISBN может менять только администратор');
      Object.assign(current, validBook({ ...current, ...changes }, current.id, books));
      cache.clear();
      res.json(publicBook(current));
    });
    router.delete('/:id', ...admin, (req, res) => {
      const book = findBook(req.params.id);
      books.splice(books.indexOf(book), 1);
      cache.clear();
      res.json({ message: 'Книга удалена', id: book.id });
    });
    app.use('/api/books', router);
  }

  app.use(() => { throw new HttpError(404, 'Маршрут не найден'); });
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message, status: error.status });
    if (error instanceof multer.MulterError) return res.status(400).json({ error: 'Не удалось принять файл: ' + error.code, status: 400 });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некорректный JSON', status: 400 });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Слишком большой запрос', status: 413 });
    console.error(error);
    return res.status(500).json({ error: 'Внутренняя ошибка', status: 500 });
  });
  return app;
}

if (require.main === module) {
  createApp().then((app) => {
    const port = Number(process.env.PORT || 3000);
    app.listen(port, '127.0.0.1', () => console.log('Сервер слушает http://localhost:' + port));
  }).catch((error) => { console.error(error.message); process.exitCode = 1; });
}

module.exports = { createApp };
