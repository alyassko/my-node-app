const http = require('node:http');
const https = require('node:https');
const { randomUUID } = require('node:crypto');
const { createReadStream } = require('node:fs');
const { appendFile, mkdir, open, readFile, realpath, rename, rm, stat } = require('node:fs/promises');
const path = require('node:path');
const { URL, URLSearchParams } = require('node:url');

const GROUP = process.env.LAB_GROUP || '478';
const STUDENT = 'Голубович Алиса';
const MAX_BODY = 1024 * 1024;
const HTML = 'text/html; charset=utf-8';
const JSON_TYPE = 'application/json; charset=utf-8';
const PUBLIC = path.join(__dirname, 'public');
const MIME = new Map([
  ['.html', HTML], ['.css', 'text/css; charset=utf-8'], ['.txt', 'text/plain; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'], ['.json', JSON_TYPE],
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.svg', 'image/svg+xml'],
]);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function page(title, content) {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${title}</title></head><body><h1>${title}</h1>${content}</body></html>`;
}

function send(req, res, status, body, type) {
  if (type) res.setHeader('Content-Type', type);
  res.statusCode = status;
  res.setHeader('Content-Length', Buffer.byteLength(body));
  res.end(req.method === 'HEAD' ? undefined : body);
}

function sendJson(req, res, status, value) {
  send(req, res, status, JSON.stringify(value, null, 2), JSON_TYPE);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      req.bodySize = size;
      if (size > MAX_BODY) {
        chunks.length = 0;
        reject(new HttpError(413, 'Payload Too Large'));
        return;
      }
      chunks.push(chunk);
    });
    req.once('end', () => {
      if (size <= MAX_BODY) resolve(Buffer.concat(chunks, size));
    });
    req.once('error', reject);
  });
}

function formObject(form) {
  return Object.fromEntries(form);
}

function parseJson(body) {
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw new HttpError(400, 'Некорректный JSON');
  }
}

function contentType(req) {
  return (req.headers['content-type'] || 'application/octet-stream').split(';')[0].trim().toLowerCase();
}

async function echo(req, res) {
  const type = contentType(req);
  const body = await readBody(req);
  if (type === 'application/json') {
    const data = parseJson(body);
    const fields = data && typeof data === 'object' && !Array.isArray(data) ? data : { data };
    sendJson(req, res, 200, { ...fields, group: GROUP });
  } else {
    const echoType = ['text/plain', 'application/x-www-form-urlencoded'].includes(type)
      ? `${type}; charset=utf-8`
      : 'application/octet-stream';
    send(req, res, 200, body, echoType);
  }
}

async function form(req, res) {
  if (contentType(req) !== 'application/x-www-form-urlencoded') {
    throw new HttpError(415, 'Ожидается application/x-www-form-urlencoded');
  }
  const body = await readBody(req);
  sendJson(req, res, 200, formObject(new URLSearchParams(body.toString('utf8'))));
}

function assertStaticPath(rawPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    throw new HttpError(400, 'Некорректный адрес');
  }
  if (decoded.startsWith('/static/') && decoded.split(/[\\/]/).some(part => part === '..' || part.includes('\0') || part.includes(':'))) {
    throw new HttpError(403, 'Forbidden');
  }
  return decoded;
}

function inside(root, filename) {
  const relative = path.relative(root, filename);
  return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`);
}

function pipeFile(req, res, filename, size, label) {
  res.setHeader('Content-Length', size);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const reader = createReadStream(filename);
  reader.once('error', error => {
    if (res.headersSent) res.destroy(error);
    else {
      res.removeHeader('Content-Disposition');
      send(req, res, 500, 'Ошибка чтения файла', 'text/plain; charset=utf-8');
    }
  });
  res.once('close', () => reader.destroy());
  if (label) {
    let loaded = 0;
    let next = 25;
    reader.on('data', chunk => {
      loaded += chunk.length;
      if (loaded >= (next * size) / 100) {
        console.log(`[${label}] ${next}% (${loaded}/${size} байт)`);
        next += 25;
      }
    });
  }
  reader.pipe(res);
}

async function serveStatic(req, res, context) {
  const root = await realpath(PUBLIC);
  const relative = context.decoded.slice('/static/'.length) || 'index.html';
  const candidate = path.resolve(root, relative);
  if (!inside(root, candidate)) throw new HttpError(403, 'Forbidden');
  let filename;
  let info;
  try {
    filename = await realpath(candidate);
    if (!inside(root, filename)) throw new HttpError(403, 'Forbidden');
    info = await stat(filename);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) throw new HttpError(404, 'Файл не найден');
    throw error;
  }
  if (!info.isFile()) throw new HttpError(404, 'Файл не найден');
  const etag = `W/"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}"`;
  const modified = Math.floor(info.mtimeMs / 1000) * 1000;
  res.setHeader('Cache-Control', 'max-age=60');
  res.setHeader('ETag', etag);
  res.setHeader('Last-Modified', info.mtime.toUTCString());
  const noneMatch = req.headers['if-none-match'];
  const sameTag = noneMatch?.split(',').some(tag => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === etag.slice(2));
  const sameDate = !noneMatch && Date.parse(req.headers['if-modified-since']) >= modified;
  if (sameTag || sameDate) {
    res.statusCode = 304;
    res.end();
    return;
  }
  res.setHeader('Content-Type', MIME.get(path.extname(filename).toLowerCase()) || 'application/octet-stream');
  pipeFile(req, res, filename, info.size);
}

async function prepareLargeFile() {
  const directory = path.join(__dirname, 'data');
  const filename = path.join(directory, 'big-file.bin');
  await mkdir(directory, { recursive: true });
  const size = 100 * 1024 * 1024;
  const existing = await stat(filename).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (existing?.size === size) return { filename, size };
  const temporary = path.join(directory, `${randomUUID()}.tmp`);
  try {
    const file = await open(temporary, 'wx');
    try {
      await file.truncate(size);
    } finally {
      await file.close();
    }
    await rename(temporary, filename);
  } finally {
    await rm(temporary, { force: true });
  }
  return { filename, size };
}

function createApplication() {
  const started = Date.now();
  const stats = { total: 0, byMethod: {}, byStatus: {} };
  const cache = new Map();
  const students = new Map([
    [1, { id: 1, name: STUDENT, group: GROUP }],
    [2, { id: 2, name: 'Мария', group: GROUP === '479' ? '480' : '479' }],
  ]);
  let nextId = 3;
  let largeFile;

  function writeLog(req, status) {
    const method = req.method || 'UNKNOWN';
    const url = (req.url || '-').replace(/[\x00-\x1f\x7f]/g, '');
    stats.total += 1;
    stats.byMethod[method] = (stats.byMethod[method] || 0) + 1;
    stats.byStatus[status] = (stats.byStatus[status] || 0) + 1;
    const time = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const size = req.bodySize === undefined ? '' : ` | тело ${req.bodySize} байт`;
    const line = `[${time}] [${GROUP}] ${method} ${url} ${status}${size}`;
    console.log(line);
    appendFile(path.join(__dirname, 'access.log'), `${line}\n`).catch(error => console.error(error.message));
  }

  function cachedJson(req, res, context, makeValue) {
    const key = context.url.pathname + context.url.search;
    const now = Date.now();
    let entry = cache.get(key);
    const hit = entry && entry.expires > now;
    if (!hit) {
      entry = { value: makeValue(), expires: now + 60_000 };
      cache.delete(key);
      if (cache.size >= 100) cache.delete(cache.keys().next().value);
      cache.set(key, entry);
    }
    res.setHeader('Cache-Control', 'max-age=60');
    res.setHeader('X-Cache', hit ? 'HIT' : 'MISS');
    sendJson(req, res, 200, entry.value);
  }

  function getStudent(id) {
    const student = students.get(Number(id));
    if (!student) throw new HttpError(404, 'Студент не найден');
    return student;
  }

  async function updateStudent(req, res, previous) {
    if (contentType(req) !== 'application/json') throw new HttpError(415, 'Ожидается application/json');
    const fields = parseJson(await readBody(req));
    if (!fields || Array.isArray(fields) || typeof fields !== 'object') throw new HttpError(400, 'Ожидается объект');
    const name = fields.name === undefined ? previous?.name : fields.name;
    const group = fields.group === undefined ? previous?.group ?? GROUP : fields.group;
    if (typeof name !== 'string' || !name.trim() || typeof group !== 'string' || !group.trim()) {
      throw new HttpError(400, 'Имя и группа должны быть непустыми строками');
    }
    if (previous) getStudent(previous.id);
    const student = { id: previous?.id ?? nextId++, name: name.trim(), group: group.trim() };
    students.set(student.id, student);
    cache.clear();
    sendJson(req, res, previous ? 200 : 201, student);
  }

  const routes = [
    { method: 'GET', pattern: /^\/$/, handler(req, res) {
      const title = req.socket.encrypted ? 'HTTPS работает!' : 'Лабораторная работа №20';
      const content = `<p>Группа: ${escapeHtml(GROUP)}</p><p>Метод: ${req.method}</p><p>URL: ${escapeHtml(req.url)}</p>`;
      send(req, res, 200, page(title, content), HTML);
    } },
    { method: 'GET', pattern: /^\/about$/, handler(req, res) {
      send(req, res, 200, page('О студенте', `<p>Группа: ${escapeHtml(GROUP)}</p><p>Студент: ${STUDENT}</p>`), HTML);
    } },
    { method: 'GET', pattern: /^\/headers$/, handler(req, res) {
      sendJson(req, res, 200, { headers: req.headers, method: req.method, url: req.url, httpVersion: req.httpVersion });
    } },
    { method: 'GET', pattern: /^\/headers\/set$/, handler(req, res) {
      res.setHeader('X-Example', 'lab20');
      res.setHeader('X-Temp', 'temporary');
      res.removeHeader('X-Temp');
      send(req, res, 200, page('Заголовки ответа', `<p>X-Example: ${res.getHeader('X-Example')}</p>`), HTML);
    } },
    { method: 'GET', pattern: /^\/headers\/check$/, handler(req, res) {
      res.setHeader('Content-Type', JSON_TYPE);
      sendJson(req, res, 200, {
        hasContentType: res.hasHeader('Content-Type'), hasXGroup: res.hasHeader('X-Group'),
        hasUnknown: res.hasHeader('X-Unknown'), group: decodeURIComponent(res.getHeader('X-Group')),
      });
    } },
    { method: 'POST', pattern: /^\/echo$/, handler: echo },
    { method: 'POST', pattern: /^\/form$/, handler: form },
    { method: 'GET', pattern: /^\/users\/([^/]+)$/, handler(req, res, context, userId) {
      sendJson(req, res, 200, { id: decodeURIComponent(userId) });
    } },
    { method: 'GET', pattern: /^\/users\/([^/]+)\/posts\/([^/]+)$/, handler(req, res, context, userId, postId) {
      sendJson(req, res, 200, { userId: decodeURIComponent(userId), postId: decodeURIComponent(postId) });
    } },
    { method: 'GET', pattern: /^\/search$/, handler(req, res, context) {
      const { q = '', limit = '10' } = formObject(context.url.searchParams);
      const pageSize = Number(limit);
      if (!Number.isSafeInteger(pageSize) || pageSize < 1) throw new HttpError(400, 'Некорректный limit');
      sendJson(req, res, 200, { q, limit: pageSize });
    } },
    { method: 'GET', pattern: /^\/api\/students$/, handler(req, res, context) {
      const group = context.url.searchParams.get('group');
      cachedJson(req, res, context, () => [...students.values()].filter(student => group === null || student.group === group));
    } },
    { method: 'GET', pattern: /^\/api\/students\/(\d+)$/, handler(req, res, context, id) {
      cachedJson(req, res, context, () => getStudent(id));
    } },
    { method: 'POST', pattern: /^\/api\/students$/, handler: (req, res) => updateStudent(req, res) },
    { method: 'PUT', pattern: /^\/api\/students\/(\d+)$/, handler: (req, res, context, id) => updateStudent(req, res, getStudent(id)) },
    { method: 'DELETE', pattern: /^\/api\/students\/(\d+)$/, handler(req, res, context, id) {
      const student = getStudent(id);
      students.delete(student.id);
      cache.clear();
      sendJson(req, res, 200, { deleted: true, id: student.id });
    } },
    { method: 'GET', pattern: /^\/static\/.*$/, handler: serveStatic },
    { method: 'GET', pattern: /^\/stream$/, async handler(req, res) {
      largeFile ||= prepareLargeFile().catch(error => { largeFile = undefined; throw error; });
      const { filename, size } = await largeFile;
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', 'attachment; filename="big-file.bin"');
      pipeFile(req, res, filename, size, 'STREAM');
    } },
    { method: 'GET', pattern: /^\/metrics$/, handler(req, res) {
      sendJson(req, res, 200, { group: GROUP, ...stats, uptime: Math.floor((Date.now() - started) / 1000) });
    } },
  ];

  const middleware = [
    (req, res, next) => {
      res.once('finish', () => writeLog(req, res.statusCode));
      res.once('close', () => {
        if (!res.writableFinished) writeLog(req, 499);
      });
      return next();
    },
    (req, res, next) => {
      res.setHeader('X-Powered-By', 'Node.js');
      res.setHeader('X-Group', encodeURIComponent(GROUP));
      res.setHeader('Cache-Control', 'no-cache');
      return next();
    },
    async (req, res) => {
      if (!req.url.startsWith('/') || req.url.startsWith('//')) throw new HttpError(400, 'Некорректный адрес');
      const decoded = assertStaticPath(req.url.split('?', 1)[0]);
      const url = new URL(req.url, 'http://localhost');
      const matches = routes.filter(route => route.pattern.test(url.pathname));
      const method = req.method === 'HEAD' ? 'GET' : req.method;
      const route = matches.find(item => item.method === method);
      if (route) {
        await route.handler(req, res, { url, decoded }, ...route.pattern.exec(url.pathname).slice(1));
      } else if (matches.length) {
        const methods = matches.map(item => item.method);
        if (methods.includes('GET')) methods.push('HEAD');
        res.setHeader('Allow', methods.join(', '));
        throw new HttpError(405, 'Method Not Allowed');
      } else {
        send(req, res, 404, page('404 Not Found', `<p>Путь ${escapeHtml(url.pathname)} не найден</p>`), HTML);
      }
    },
  ];

  const handler = async (req, res) => {
    const run = index => middleware[index]?.(req, res, () => run(index + 1));
    try {
      await run(0);
    } catch (error) {
      if (res.headersSent || res.destroyed) return;
      const status = error instanceof HttpError ? error.status : error instanceof URIError ? 400 : 500;
      if (status === 500) console.error(error);
      send(req, res, status, status === 500 ? 'Internal Server Error' : error.message, 'text/plain; charset=utf-8');
    }
  };

  const configure = server => {
    server.on('error', error => console.error(`[SERVER] ${error.message}`));
    server.on('clientError', (error, socket) => {
      writeLog({}, 400);
      if (!socket.writable) return;
      socket.end(`HTTP/1.1 400 Bad Request\r\nX-Group: ${encodeURIComponent(GROUP)}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    });
    return server;
  };

  return { handler, configure };
}

async function main(advanced = false) {
  const { handler, configure } = createApplication();
  const servers = [];
  if (advanced) {
    const key = await readFile(path.join(__dirname, 'certs', 'key.pem'));
    const cert = await readFile(path.join(__dirname, 'certs', 'cert.pem'));
    servers.push({ server: configure(https.createServer({ key, cert }, handler)), port: Number(process.env.HTTPS_PORT ?? 3443), label: 'HTTPS' });
  }
  servers.push({ server: configure(http.createServer(handler)), port: Number(process.env.PORT ?? 3000), label: 'HTTP' });

  try {
    for (const { server, port, label } of servers) {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => {
          server.off('error', reject);
          console.log(`${label}-сервер запущен на порту ${server.address().port}. Группа ${GROUP}`);
          resolve();
        });
      });
    }
  } catch (error) {
    for (const { server } of servers) if (server.listening) server.close();
    throw error;
  }

  process.once('SIGINT', async () => {
    console.log('Закрываем серверы...');
    const timeout = setTimeout(() => {
      for (const { server } of servers) server.closeAllConnections();
    }, 3000);
    await Promise.all(servers.map(({ server }) => new Promise(resolve => server.close(resolve))));
    clearTimeout(timeout);
    console.log('Серверы остановлены.');
  });
}

function reportStartError(error) {
  console.error(`Сервер не запущен. ${error.message}`);
  process.exitCode = 1;
}

module.exports = { createApplication, main, reportStartError };

if (require.main === module) main().catch(reportStartError);
