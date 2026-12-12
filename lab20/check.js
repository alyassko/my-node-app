const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const path = require('node:path');

const group = process.env.LAB_GROUP || '478';

function send(port, pathname, { method = 'GET', type, body, headers = {}, tls, collect = true } = {}) {
  if (type) headers['Content-Type'] = type;
  if (body !== undefined) headers['Content-Length'] = Buffer.byteLength(body);
  return new Promise((resolve, reject) => {
    const request = (tls ? https : http).request({ hostname: '127.0.0.1', port, path: pathname, method, headers, ca: tls }, response => {
      let bytes = 0;
      const buffers = [];
      response.on('data', chunk => {
        bytes += chunk.length;
        if (collect) buffers.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, bytes, body: Buffer.concat(buffers) }));
    });
    request.setTimeout(10_000, () => request.destroy(new Error('Истекло время запроса')));
    request.on('error', reject);
    request.end(body);
  });
}

function json(response) {
  return JSON.parse(response.body.toString('utf8'));
}

function log(label, response, detail) {
  console.log(`${label} → ${response.status}${detail === undefined ? '' : ` ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
}

async function brokenRequest(port) {
  const socket = net.createConnection({ host: '127.0.0.1', port });
  let response = '';
  socket.on('data', chunk => { response += chunk; });
  socket.setTimeout(5000, () => socket.destroy(new Error('Истекло время запроса')));
  await once(socket, 'connect');
  socket.write('GET / HTTP/1.1\r\nMalformed header\r\n\r\n');
  await once(socket, 'end');
  return response;
}

async function check(httpPort, httpsPort, cert) {
  console.log('\n1. Главная, страница студента и 404');
  for (const [pathname, status, phrase] of [['/', 200, group], ['/about', 200, 'Голубович Алиса'], ['/unknown', 404, '404 Not Found']]) {
    const response = await send(httpPort, pathname);
    assert.equal(response.status, status);
    assert.ok(response.body.toString().includes(phrase));
    log(`GET ${pathname}`, response, phrase);
  }

  console.log('\n2. Заголовки');
  const headers = await send(httpPort, '/headers');
  assert.equal(json(headers).method, 'GET');
  log('GET /headers', headers, json(headers));
  const custom = await send(httpPort, '/headers', { headers: { 'User-Agent': 'Lab20/1.0' } });
  assert.equal(json(custom).headers['user-agent'], 'Lab20/1.0');
  log('GET /headers с User-Agent: Lab20/1.0', custom, json(custom));
  const set = await send(httpPort, '/headers/set', { method: 'HEAD' });
  assert.equal(set.headers['x-example'], 'lab20');
  assert.equal(set.headers['x-powered-by'], 'Node.js');
  assert.equal(set.headers['cache-control'], 'no-cache');
  assert.equal(set.headers['x-temp'], undefined);
  assert.equal(decodeURIComponent(set.headers['x-group']), group);
  assert.equal(set.bytes, 0);
  log('HEAD /headers/set (как curl -I)', set, set.headers);
  const checked = await send(httpPort, '/headers/check');
  assert.deepEqual(json(checked), { hasContentType: true, hasXGroup: true, hasUnknown: false, group });
  log('GET /headers/check', checked, json(checked));

  console.log('\n3. Тело запроса');
  const jsonEcho = await send(httpPort, '/echo', { method: 'POST', type: 'application/json', body: '{"message":"Hello"}' });
  assert.deepEqual(json(jsonEcho), { message: 'Hello', group });
  log('POST /echo (JSON)', jsonEcho, json(jsonEcho));
  const textEcho = await send(httpPort, '/echo', { method: 'POST', type: 'text/plain', body: 'Привет!' });
  assert.equal(textEcho.body.toString(), 'Привет!');
  log('POST /echo (text/plain)', textEcho, textEcho.body.toString());
  const form = await send(httpPort, '/form', { method: 'POST', type: 'application/x-www-form-urlencoded', body: new URLSearchParams({ name: 'Алиса', group }).toString() });
  assert.deepEqual(json(form), { name: 'Алиса', group });
  log('POST /form', form, json(form));
  const binary = Buffer.from([0, 255, 133, 4]);
  const bytes = await send(httpPort, '/echo', { method: 'POST', type: 'application/octet-stream', body: binary });
  assert.ok(bytes.body.equals(binary));
  log('POST /echo (двоичные данные)', bytes, bytes.body.toString('hex'));
  const tooLarge = await send(httpPort, '/echo', { method: 'POST', type: 'application/octet-stream', body: Buffer.alloc(1024 * 1024 + 1) });
  assert.equal(tooLarge.status, 413);
  log('POST /echo (1 МБ + 1 байт)', tooLarge, tooLarge.body.toString());

  console.log('\n4. Маршруты и API');
  const user = await send(httpPort, '/users/42/posts/7');
  assert.deepEqual(json(user), { userId: '42', postId: '7' });
  log('GET /users/42/posts/7', user, json(user));
  const search = await send(httpPort, '/search?q=node%20js');
  assert.deepEqual(json(search), { q: 'node js', limit: 10 });
  log('GET /search?q=node%20js', search, json(search));
  const initial = await send(httpPort, '/api/students');
  assert.equal(json(initial).length, 2);
  assert.equal(initial.headers['x-cache'], 'MISS');
  log('GET /api/students', initial, json(initial));
  const cached = await send(httpPort, '/api/students');
  assert.equal(cached.headers['x-cache'], 'HIT');
  log('GET /api/students повторно', cached, `X-Cache: ${cached.headers['x-cache']}`);
  const filtered = await send(httpPort, `/api/students?group=${encodeURIComponent(group)}`);
  assert.deepEqual(json(filtered).map(student => student.group), [group]);
  log('GET /api/students с фильтром', filtered, json(filtered));
  const one = await send(httpPort, '/api/students/1');
  assert.equal(json(one).name, 'Голубович Алиса');
  log('GET /api/students/1', one, json(one));
  const created = await send(httpPort, '/api/students', { method: 'POST', type: 'application/json', body: '{"name":"Анна"}' });
  assert.equal(created.status, 201);
  const id = json(created).id;
  log('POST /api/students', created, json(created));
  const refreshed = await send(httpPort, '/api/students');
  assert.equal(refreshed.headers['x-cache'], 'MISS');
  assert.equal(json(refreshed).length, 3);
  log('GET /api/students после POST', refreshed, `X-Cache: ${refreshed.headers['x-cache']}`);
  const updated = await send(httpPort, `/api/students/${id}`, { method: 'PUT', type: 'application/json', body: '{"name":"Анна Соколова"}' });
  assert.equal(json(updated).name, 'Анна Соколова');
  log(`PUT /api/students/${id}`, updated, json(updated));
  const deleted = await send(httpPort, `/api/students/${id}`, { method: 'DELETE' });
  assert.deepEqual(json(deleted), { deleted: true, id });
  log(`DELETE /api/students/${id}`, deleted, json(deleted));
  const unsupported = await send(httpPort, '/api/students/1', { method: 'PATCH' });
  assert.equal(unsupported.status, 405);
  assert.ok(unsupported.headers.allow.includes('PUT'));
  log('PATCH /api/students/1', unsupported, unsupported.body.toString());

  console.log('\n5. Статика, кэш, HTTPS и поток');
  const staticFile = await send(httpPort, '/static/index.html');
  assert.equal(staticFile.status, 200);
  assert.ok(staticFile.body.toString().includes('Голубович Алиса'));
  log('GET /static/index.html', staticFile, 'HTML получен');
  const css = await send(httpPort, '/static/style.css', { method: 'HEAD' });
  assert.equal(css.headers['cache-control'], 'max-age=60');
  assert.match(css.headers['content-type'], /^text\/css/);
  log('HEAD /static/style.css', css, `ETag: ${css.headers.etag}`);
  const notModified = await send(httpPort, '/static/style.css', { headers: { 'If-None-Match': css.headers.etag } });
  assert.equal(notModified.status, 304);
  log('GET /static/style.css с If-None-Match', notModified);
  const sameDate = await send(httpPort, '/static/style.css', { headers: { 'If-Modified-Since': css.headers['last-modified'] } });
  assert.equal(sameDate.status, 304);
  log('GET /static/style.css с If-Modified-Since', sameDate);
  const outside = await send(httpPort, '/static/../example.txt');
  assert.equal(outside.status, 403);
  log('Запрос к файлу за пределами public', outside, outside.body.toString());
  const secure = await send(httpsPort, '/', { tls: cert });
  assert.ok(secure.body.toString().includes('HTTPS работает!'));
  log('HTTPS GET / (сертификат проверен)', secure);
  const streamed = await send(httpPort, '/stream', { collect: false });
  assert.equal(streamed.bytes, 100 * 1024 * 1024);
  log('GET /stream', streamed, `${streamed.bytes} байт`);
  const invalid = await brokenRequest(httpPort);
  assert.match(invalid, /^HTTP\/1.1 400 Bad Request/);
  console.log('Некорректный HTTP-запрос → 400');
  const metrics = await send(httpPort, '/metrics');
  assert.equal(json(metrics).group, group);
  for (const status of ['200', '304', '400', '403', '404', '405', '413']) assert.ok(json(metrics).byStatus[status]);
  log('GET /metrics', metrics, json(metrics));
}

async function main() {
  const cert = await fs.readFile(path.join(__dirname, 'certs', 'cert.pem'));
  const child = fork(__filename, ['--server'], { silent: true, env: { ...process.env, PORT: '0', HTTPS_PORT: '0' } });
  const exited = once(child, 'exit');
  let serverLog = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => { serverLog += chunk; });
  child.stderr.pipe(process.stderr);
  try {
    const ports = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Сервер не запустился за 10 секунд')), 10000);
      child.on('exit', () => { clearTimeout(timeout); reject(new Error('Сервер остановился до проверки')); });
      const readPorts = () => {
        const httpPort = serverLog.match(/\bHTTP-сервер запущен на порту (\d+)/)?.[1];
        const httpsPort = serverLog.match(/\bHTTPS-сервер запущен на порту (\d+)/)?.[1];
        if (httpPort && httpsPort) {
          clearTimeout(timeout);
          child.stdout.off('data', readPorts);
          console.log(serverLog.trimEnd());
          resolve([Number(httpPort), Number(httpsPort)]);
        }
      };
      child.stdout.on('data', readPorts);
    });
    await check(...ports, cert);
  } finally {
    if (child.connected) child.send('stop');
    const [code] = await exited;
    console.log(`\nЛог сервера\n${serverLog.trimEnd()}`);
    assert.equal(code, 0);
    assert.ok(serverLog.includes('Серверы остановлены.'));
  }
  console.log('\nВсе проверки пройдены.');
}

if (process.argv[2] === '--server') {
  const { main: startServer, reportStartError } = require('./http-server');
  process.on('message', message => {
    if (message !== 'stop') return;
    process.emit('SIGINT');
    process.disconnect();
  });
  startServer(true).catch(error => {
    reportStartError(error);
    process.disconnect();
  });
} else {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
