const assert = require('node:assert/strict');
const { once } = require('node:events');
const { after, before, test } = require('node:test');
const { createApp } = require('../index');

let server;
let base;
const logs = [];

before(async () => {
  server = createApp({ group: '478', log: (line) => logs.push(line) }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

async function request(route, status, options) {
  const response = await fetch(base + route, options);
  assert.equal(response.status, status, route);
  if (response.headers.get('content-type')?.includes('application/json')) return response.json();
  return response.text();
}
const json = (method, value) => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
});

test('главная страница, группа и время', async () => {
  const html = await request('/', 200);
  assert.match(html, /Лабораторная работа №15/);
  assert.match(html, /Голубович Алиса/);
  assert.match(html, /<dd>478<\/dd>/);
  assert.match(html, /<time datetime="\d{4}-\d{2}-\d{2}T/);
});

test('создание, чтение, изменение и удаление пользователя', async () => {
  assert.equal((await request('/api/users', 200)).length, 2);
  const entry = await request('/api/users', 201, json('POST', { name: 'Анна', group: '478' }));
  const route = `/api/users/${entry.id}`;
  assert.deepEqual(await request(route, 200), entry);
  assert.equal((await request(route, 200, json('PUT', { name: 'Анна Петрова' }))).name, 'Анна Петрова');
  assert.equal((await request(route, 200, { method: 'DELETE' })).message, 'Запись удалена');
  for (const options of [{ method: 'DELETE' }, json('PUT', { name: 'Анна' }), {}]) {
    assert.equal((await request(route, 404, options)).status, 404);
  }
  await request('/api/users', 400, json('POST', { name: 'Анна' }));
});

test('middleware для авторизации, ошибок и журнала', async () => {
  await request('/protected', 401);
  await request('/protected', 200, { headers: { Authorization: 'Bearer lab-demo' } });
  assert.deepEqual(await request('/error', 500), { error: 'Внутренняя ошибка сервера', status: 500 });
  await request('/missing', 404);
  await request('/api/users', 405, { method: 'PATCH' });
  assert.match(logs.join('\n'), /GET \/protected - \d+ms \(401,/);
  assert.match(logs.join('\n'), /GET \/error - \d+ms \(500,/);
});

test('50 студентов, страницы, фильтр, сортировка и поиск', async () => {
  const initial = await request('/students', 200);
  assert.equal(initial.total, 50);
  assert.equal(initial.data.length, 10);
  const next = await request('/students?limit=5&offset=10', 200);
  assert.deepEqual(next.data.map(({ id }) => id), [11, 12, 13, 14, 15]);
  const filtered = await request('/students?group=478&sort=-name&limit=100', 200);
  assert.ok(filtered.data.length > 0 && filtered.total < 50);
  assert.ok(filtered.data.every(({ group }) => group === '478'));
  assert.deepEqual(filtered.data.map(({ name }) => name), filtered.data.map(({ name }) => name)
    .sort((a, b) => b.localeCompare(a, 'ru-RU')));
  const courses = await request('/students?sort=course', 200);
  assert.deepEqual(courses.data.map(({ course }) => course), courses.data.map(({ course }) => course).sort());
  const phrase = encodeURIComponent('АН');
  const found = await request(`/students?search=${phrase}&limit=100`, 200);
  assert.ok(found.data.length > 0 && found.data.every(({ name }) => name.toLowerCase().includes('ан')));
  assert.equal((await request('/students?group=unknown', 200)).total, 0);
  await request('/students?limit=0', 400);
  await request('/students?sort=group', 400);
  await request('/students?group=478&group=479', 400);
});

test('CRUD и проверка полей студента', async () => {
  const entry = { name: 'Анна Кузина', group: '478', course: 2 };
  const created = await request('/students', 201, json('POST', entry));
  const route = `/students/${created.id}`;
  assert.deepEqual(await request(route, 200), { id: created.id, ...entry });
  await request(route, 400, json('PUT', { course: 5 }));
  assert.equal((await request(route, 200, json('PUT', { course: 3 }))).course, 3);
  await request(route, 200, { method: 'DELETE' });
  await request(route, 404);
  await request('/students', 400, json('POST', { ...entry, course: '2' }));
  await request('/students', 400, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
});
