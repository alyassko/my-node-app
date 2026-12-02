const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createApp } = require('../server');
const { mkdtemp, rm, readFile } = require('node:fs/promises');
const { gunzipSync, inflateSync } = require('node:zlib');
const { get } = require('node:http');
const { join } = require('node:path');
const { tmpdir } = require('node:os');

async function start(t, options) {
  const dir = await mkdtemp(join(tmpdir(), 'lab16-'));
  const app = await createApp({ logPath: join(dir, 'operations.log'), ...options });
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (path, method = 'GET', data, token) => fetch(base + path, {
    method,
    headers: { ...(data ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  return { request, base, log: () => readFile(join(dir, 'operations.log'), 'utf8') };
}
const testBook = { title: 'Проверка', author: 'Голубович Алиса', year: 2020, genre: 'повесть' };

test('уровни 1 и 2: HTML и полный CRUD', async (t) => {
  const first = await start(t, { level: 1 });
  assert.match(await (await first.request('/')).text(), /Группа:/);
  assert.match(await (await first.request('/about')).text(), /Голубович Алиса/);
  assert.equal((await first.request('/contacts')).status, 200);
  assert.equal((await first.request('/api/books')).status, 404);

  const second = await start(t, { level: 2 });
  assert.equal((await second.request('/api/books')).status, 200);
  assert.equal((await second.request('/api/books', 'POST', { title: '' })).status, 400);
  const response = await second.request('/api/books', 'POST', testBook);
  assert.equal(response.status, 201);
  const { id } = await response.json();
  assert.equal((await (await second.request('/api/books/' + id)).json()).title, 'Проверка');
  assert.equal((await (await second.request('/api/books/search?author=' + encodeURIComponent('Алиса'))).json()).length, 1);
  assert.equal((await (await second.request('/api/books/' + id, 'PUT', { year: 2021 })).json()).year, 2021);
  assert.equal((await second.request('/api/books/' + id, 'DELETE')).status, 200);
  assert.equal((await second.request('/api/books/' + id)).status, 404);
});

test('уровень 3: обработчик ошибок, gzip и deflate, 429', async (t) => {
  const site = await start(t, { level: 3, requestLimit: 4 });
  for (const path of ['/error', '/async-error']) {
    const response = await site.request(path);
    assert.equal(response.status, 500);
    assert.match((await response.json()).error, /Проверочная/);
  }
  for (const [encoding, unzip] of [['gzip', gunzipSync], ['deflate', inflateSync]]) {
    await new Promise((resolve, reject) => {
      get(site.base + '/', { headers: { 'Accept-Encoding': encoding } }, (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          try {
            assert.equal(response.headers['content-encoding'], encoding);
            assert.match(unzip(Buffer.concat(chunks)).toString(), /Лабораторная работа/);
            resolve();
          } catch (error) { reject(error); }
        });
        response.on('error', reject);
      }).on('error', reject);
    });
  }
  const limited = await site.request('/');
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('x-ratelimit-limit'), '4');
});

test('уровень 4: пагинация, фильтрация, сортировка, статистика и журнал', async (t) => {
  const site = await start(t, { level: 4 });
  const response = await site.request('/api/books?yearFrom=1800&yearTo=1900&sort=-year&limit=1&page=2');
  assert.deepEqual((await response.json()).map(({ year }) => year), [1866]);
  assert.equal((await site.request('/api/books?yearFrom=1900&yearTo=1800')).status, 400);
  assert.equal((await site.request('/api/books', 'POST', testBook)).status, 201);
  assert.equal((await site.request('/api/books', 'POST', testBook)).status, 409);
  assert.equal((await (await site.request('/api/books/stats')).json()).total, 6);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.match(await site.log(), /POST/);
});

test('уровень 5: JWT, права, Swagger, отзывы, CSV, рекомендации и кэш', async (t) => {
  const site = await start(t, { level: 5, adminEmail: 'admin@example.com', adminPassword: 'lab-test-123' });
  assert.equal((await site.request('/api/books')).status, 401);
  assert.equal((await site.request('/auth/register', 'POST', { email: 'reader@example.com', name: 'Алиса', password: 'lab-test-123' })).status, 201);
  const login = async (email) => (await (await site.request('/auth/login', 'POST', { email, password: 'lab-test-123' })).json()).token;
  const reader = await login('reader@example.com');
  const admin = await login('admin@example.com');
  assert.equal((await site.request('/api/admin', 'GET', undefined, reader)).status, 403);
  assert.equal((await site.request('/api/admin', 'GET', undefined, admin)).status, 200);
  const books = () => site.request('/api/books', 'GET', undefined, reader);
  const initial = await books();
  assert.equal(initial.headers.get('x-cache'), 'MISS');
  const data = await initial.json();
  assert.equal(data.length, 100);
  assert.equal(new Set(data.map(({ isbn }) => isbn)).size, 100);
  assert.equal((await books()).headers.get('x-cache'), 'HIT');
  assert.equal((await site.request('/api/books', 'POST', testBook, reader)).status, 403);
  assert.equal((await site.request('/api/books', 'POST', { ...testBook, isbn: '1234567890123' }, admin)).status, 400);
  assert.equal((await site.request('/api/books', 'POST', testBook, admin)).status, 201);
  assert.equal((await books()).headers.get('x-cache'), 'MISS');
  assert.equal((await site.request('/api/books/1/reviews', 'POST', { rating: 5, text: 'Понравилось' }, reader)).status, 201);
  assert.equal((await (await site.request('/api/books/1', 'GET', undefined, reader)).json()).reviews.length, 1);
  const csv = await site.request('/api/books/export?format=csv', 'GET', undefined, reader);
  assert.match(await csv.text(), /^title,author,year,genre,isbn,available/);
  const form = new FormData();
  form.append('file', new Blob(['title,author,year,genre\nНовая книга,Алиса,2022,повесть'], { type: 'text/csv' }), 'books.csv');
  const imported = await fetch(site.base + '/api/books/import', { method: 'POST', headers: { Authorization: 'Bearer ' + admin }, body: form });
  assert.deepEqual(await imported.json(), { imported: 1 });
  const available = await site.request('/api/books/available', 'GET', undefined, reader);
  assert.ok((await available.json()).every((book) => book.available === true));
  const recommendations = await site.request('/api/books/recommendations?genre=' + encodeURIComponent('повесть'), 'GET', undefined, reader);
  assert.ok((await recommendations.json()).every((book) => book.genre === 'повесть' && book.available));
  const docs = await site.request('/api-docs/openapi.json');
  assert.ok((await docs.json()).paths['/api/books/import']);
});
