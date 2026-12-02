const http = require('node:http');
const { randomUUID } = require('node:crypto');
const { EventEmitter } = require('node:events');
const { setupLogger } = require('./logger');

class AppServer extends EventEmitter {
  constructor(orders = new OrderHandler()) {
    super();
    this.orders = orders;
    this.server = http.createServer((req, res) => {
      this.emit('request:received', req);
      const pathname = req.url.split('?')[0];
      const order = /^\/order\/([^/]+)$/.exec(pathname);

      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Hello from Event-Driven Server!');

      if (req.method === 'GET' && order) {
        this.orders.processOrder(order[1]);
      }
    });
    this.server.on('error', (error) => this.emit('error', error));
  }

  start(port) {
    this.server.listen(port, '127.0.0.1', () => {
      this.emit('server:started', this.server.address().port);
    });
  }

  stop() {
    this.server.close((error) => {
      if (error) {
        this.emit('error', error);
        return;
      }
      this.emit('server:stopped');
    });
  }
}

class OrderHandler extends EventEmitter {
  processOrder(orderId) {
    this.emit('order:start', orderId);
    setTimeout(() => {
      this.emit('order:processing', orderId, 'Идёт обработка...');
      setTimeout(() => {
        const sum = Math.floor(Math.random() * 901) + 100;
        this.emit('order:complete', orderId, sum);
      }, 2000);
    }, 2000);
  }
}

function calculatePi() {
  // Формула Мэчина. Знаки после седьмой цифры отбрасываем, как в задании.
  function arctangent(value) {
    let sum = 0;
    let term = value;
    for (let n = 0; n < 12; n += 1) {
      sum += term / (2 * n + 1);
      term *= -(value * value);
    }
    return sum;
  }
  const pi = 16 * arctangent(1 / 5) - 4 * arctangent(1 / 239);
  return (Math.trunc(pi * 10 ** 7) / 10 ** 7).toFixed(7);
}

class UserTracker extends EventEmitter {
  trackAction(userId, action, metadata) {
    this.emit('user:action', {
      userId,
      action,
      timestamp: new Date().toISOString(),
      metadata,
      id: randomUUID(),
    });
  }
}

function main() {
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('PORT должен быть целым числом от 0 до 65535.');
    process.exitCode = 1;
    return;
  }

  const orders = new OrderHandler();
  orders.on('order:start', (id) => console.log(`Заказ #${id} начат`));
  orders.on('order:processing', (id, message) => console.log(`Заказ #${id}: ${message}`));
  orders.on('order:complete', (id, sum) => {
    console.log(`💰 Заказ #${id} завершён на сумму ${sum} руб. PI = ${calculatePi()}`);
  });

  const app = new AppServer(orders);
  setupLogger(app);
  app.on('server:started', (number) => {
    console.log(`🚀 Сервер запущен на порту ${number}`);
    if (process.argv.includes('--demo')) setTimeout(() => app.stop(), 10000);
  });
  app.on('request:received', ({ method, url }) => {
    console.log(`📨 Получен запрос: ${method} ${url}`);
  });
  app.on('server:stopped', () => console.log('🛑 Сервер остановлен'));
  app.on('error', (error) => {
    console.error(`Ошибка сервера: ${error.message}`);
    process.exitCode = 1;
  });
  process.once('SIGINT', () => app.stop());
  process.once('SIGTERM', () => app.stop());
  app.start(port);

  const tracker = new UserTracker();
  tracker.on('user:action', ({ userId, action, timestamp, id, metadata }) => {
    console.log(`👤 Пользователь ${userId} совершил действие "${action}"`);
    console.log(`   Время: ${timestamp}\n   ID события: ${id}`);
    console.log(`   Доп. данные: ${JSON.stringify(metadata)}`);
  });
  tracker.trackAction(1, 'вход', { device: 'ноутбук' });
  tracker.trackAction(1, 'открытие страницы', { path: '/profile' });
  tracker.trackAction(2, 'выход', { session: 7 });
}

if (require.main === module) main();

module.exports = { AppServer, OrderHandler, UserTracker, calculatePi };
