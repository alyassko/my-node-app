const assert = require('node:assert/strict');
const { test } = require('node:test');
const { EventBus, createServer } = require('../event-bus');

test('приоритет, порядок при равенстве, wildcard, once и off', () => {
  const bus = new EventBus();
  const order = [];
  const low = () => order.push('low');
  bus.on('job', low);
  bus.on('job', () => order.push('first'), 5);
  bus.on('job', () => order.push('second'), 5);
  bus.once('job', () => order.push('once'), 10);
  bus.onAny((event) => order.push(event));
  bus.emit('job');
  bus.off('job', low);
  bus.emit('job');
  assert.deepEqual(order, ['once', 'first', 'second', 'low', 'job', 'first', 'second', 'job']);
  assert.equal(bus.getMetrics().events.job, 2);
  assert.ok(bus.getMetrics().eventLastAt.job);
});

test('ошибки слушателей передаются в error', () => {
  const bus = new EventBus();
  let caught;
  bus.on('error', (error, event) => { caught = [error.message, event]; }, 100);
  bus.on('test', () => { throw new Error('Проверка'); });
  bus.emit('test');
  assert.deepEqual(caught, ['Проверка', 'test']);
});

test('HTTP возвращает системные данные и учитывает запросы в метриках', async (t) => {
  const bus = new EventBus();
  const server = createServer(bus);
  t.after(() => server.close());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  assert.equal((await (await fetch(base + '/os')).json()).platform, process.platform);
  const response = await fetch(base + '/metrics');
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.events.request, 2);
  assert.equal(result.events.system, 1);
});
