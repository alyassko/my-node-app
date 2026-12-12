const { EventEmitter } = require('node:events');
const http = require('node:http');
const os = require('node:os');
const group = process.env.LAB_GROUP || '478';

class EventBus extends EventEmitter {
  subscriptions = new Map();
  any = new Set();
  counts = new Map();
  total = 0;
  lastAt = null;

  add(event, listener, priority, once) {
    if (typeof listener !== 'function') throw new TypeError('Слушатель должен быть функцией');
    if (!Number.isFinite(priority)) throw new TypeError('Приоритет должен быть числом');
    const entries = this.subscriptions.get(event) ?? [];
    entries.push({ listener, priority, once });
    this.subscriptions.set(event, entries);
    return this;
  }

  on(event, listener, priority = 0) { return this.add(event, listener, priority, false); }
  addListener(event, listener, priority = 0) { return this.on(event, listener, priority); }
  once(event, listener, priority = 0) { return this.add(event, listener, priority, true); }
  onAny(listener) {
    if (typeof listener !== 'function') throw new TypeError('Слушатель должен быть функцией');
    this.any.add(listener);
    return this;
  }
  offAny(listener) { this.any.delete(listener); return this; }

  removeEntry(event, entry) {
    const entries = this.subscriptions.get(event);
    const index = entries?.indexOf(entry) ?? -1;
    if (index < 0) return;
    entries.splice(index, 1);
    if (!entries.length) this.subscriptions.delete(event);
  }

  off(event, listener) {
    this.removeEntry(event, this.subscriptions.get(event)?.findLast((entry) => entry.listener === listener));
    return this;
  }
  removeListener(event, listener) { return this.off(event, listener); }
  removeAllListeners(event) {
    if (event === undefined) this.subscriptions.clear();
    else this.subscriptions.delete(event);
    return this;
  }
  listenerCount(event, listener) {
    const list = this.listeners(event);
    return listener === undefined ? list.length : list.filter((entry) => entry === listener).length;
  }
  listeners(event) { return (this.subscriptions.get(event) ?? []).map(({ listener }) => listener); }
  eventNames() { return [...this.subscriptions.keys()]; }

  handleError(error, event) {
    if (event === 'error' || !this.listenerCount('error')) {
      console.error('[ERROR] [' + group + '] ' + String(event) + ': ' + error.message);
    } else {
      this.emit('error', error, event);
    }
  }

  invoke(listener, event, args) {
    try {
      const result = listener.apply(this, args);
      if (result && typeof result.then === 'function') {
        Promise.resolve(result).catch((error) => this.handleError(error, event));
      }
    } catch (error) {
      this.handleError(error, event);
    }
  }

  emit(event, ...args) {
    if (event === 'error' && !this.listenerCount('error')) {
      throw args[0] instanceof Error ? args[0] : new Error(String(args[0] ?? 'Необработанное событие error'));
    }
    this.total++;
    this.lastAt = new Date().toISOString();
    const count = this.counts.get(event)?.count ?? 0;
    this.counts.set(event, { count: count + 1, lastAt: this.lastAt });
    const entries = (this.subscriptions.get(event) ?? []).slice().sort((a, b) => b.priority - a.priority);
    for (const entry of entries) {
      if (entry.once) {
        if (!this.subscriptions.get(event)?.includes(entry)) continue;
        this.removeEntry(event, entry);
      }
      this.invoke(entry.listener, event, args);
    }
    for (const listener of [...this.any]) this.invoke(listener, event, [event, ...args]);
    return entries.length > 0 || this.any.size > 0;
  }

  getMetrics() {
    return {
      group,
      events: Object.fromEntries([...this.counts].map(([name, value]) => [name, value.count])),
      eventLastAt: Object.fromEntries([...this.counts].map(([name, value]) => [name, value.lastAt])),
      total: this.total, lastAt: this.lastAt,
      listeners: Object.fromEntries(this.eventNames().map((name) => [name, this.listenerCount(name)])),
    };
  }
}

function createServer(bus) {
  return http.createServer((req, res) => {
    const path = req.url.split('?')[0];
    bus.emit('request', req.method, path);
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(value, null, 2) + '\n');
    };
    if (req.method !== 'GET') return send(405, { error: 'Метод не поддерживается' });
    if (path === '/metrics') return send(200, bus.getMetrics());
    if (path === '/os') {
      const info = { platform: os.platform(), freeMemory: os.freemem(), totalMemory: os.totalmem(), uptime: os.uptime() };
      bus.emit('system', info);
      return send(200, info);
    }
    return send(404, { error: 'Маршрут не найден' });
  });
}

function runDemo() {
  const bus = new EventBus();
  bus.on('error', (error, event) => console.error('[ERROR] [' + group + '] ' + event + ': ' + error.message), 100);
  console.log('=== EventBus. Группа ' + group + ' ===');
  console.log('\n--- Приоритеты ---');
  for (const priority of [0, 10, 5]) bus.on('greet', (name) => console.log('[' + priority + '] Привет, ' + name + '!'), priority);
  bus.emit('greet', 'Иван');

  console.log('\n--- Wildcard ---');
  bus.onAny((event, ...args) => console.log('[onAny]', event, JSON.stringify(args)));
  bus.emit('greet', 'Алиса');
  bus.emit('info', group);

  console.log('\n--- Одноразовый слушатель ---');
  let hits = 0;
  bus.on('tick', (i) => console.log('[tick] Вызов ' + i));
  bus.once('tick', () => { hits++; });
  for (let i = 1; i <= 3; i++) bus.emit('tick', i);
  console.log('Вызовов once:', hits);

  console.log('\n--- Обработка ошибок ---');
  bus.on('test', () => { throw new Error('Проверочная ошибка'); });
  bus.emit('test');
  console.log('\n--- Метрики ---');
  console.log(JSON.stringify(bus.getMetrics(), null, 2));

  if (process.argv.includes('--demo')) return;
  const port = Number(process.env.PORT || 3000);
  const server = createServer(bus);
  server.listen(port, '127.0.0.1', () => console.log('Сервер: http://127.0.0.1:' + server.address().port + '/metrics'));
  const timer = setInterval(() => bus.emit('system', { platform: os.platform(), freeMemory: os.freemem() }), 10_000);
  server.on('close', () => clearInterval(timer));
}

if (require.main === module) runDemo();
module.exports = { EventBus, createServer };
