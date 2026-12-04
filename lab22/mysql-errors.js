import mysql from 'mysql2/promise';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { group, openPool, settings, transaction } from './config/db.js';

const critical = new Set(['ECONNREFUSED', 'ETIMEDOUT', 'PROTOCOL_CONNECTION_LOST']);
let pool;
let renew;
let closing = false;
function init() {
  const active = openPool();
  const onError = error => {
    console.log('[POOL ERROR]', error.code);
    if (closing || active !== pool || renew || !critical.has(error.code)) return;
    renew = active.promise().end().catch(() => {}).then(() => {
      if (!closing) { pool = init(); console.log('[POOL] Пул пересоздан'); }
    }).finally(() => { renew = null; });
  };
  active.on('error', onError);
  active.on('connection', connection => connection.on('error', onError));
  return active;
}
pool = init();

async function errorCase(title, action) {
  try { await action(); console.log(title + ': ошибка не возникла'); }
  catch (error) { console.log('[' + error.code + '] ' + title); }
}
async function timeoutCase() {
  const sockets = new Set();
  const server = createServer(socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await errorCase('локальный сервер не ответил на подключение', () =>
      connect({ host: '127.0.0.1', port: server.address().port, connectTimeout: 300 }));
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => server.close(resolve));
  }
}
function connect(overrides) {
  return mysql.createConnection({ ...settings, ...overrides }).then(connection => connection.end());
}
function summarize(title, n, start, startMemory) {
  console.log(title + ': ' + n + ' строк, ' + (performance.now() - start).toFixed(0) +
    ' мс, прирост heap ' + Math.max(0, (process.memoryUsage().heapUsed - startMemory) / 1048576).toFixed(2) + ' МБ');
}

try {
  const db = pool.promise();
  await db.query('CREATE TABLE IF NOT EXISTS demo_parent (id INT PRIMARY KEY)');
  await db.query('CREATE TABLE IF NOT EXISTS demo_child (id INT PRIMARY KEY, note VARCHAR(20) NOT NULL, parent_id INT, FOREIGN KEY(parent_id) REFERENCES demo_parent(id))');
  const connection = await db.getConnection();
  try {
    await connection.query('CREATE TEMPORARY TABLE error_demo (id INT PRIMARY KEY, name VARCHAR(50) NOT NULL, group_name VARCHAR(20))');
    await connection.execute('INSERT INTO error_demo VALUES (?,?,?)', [1, 'Иван', group]);
    await errorCase('локальный порт без MySQL', () => connect({ host: '127.0.0.1', port: 1 }));
    await timeoutCase();
    await errorCase('неверный пароль', () => connect({ password: settings.password + '-wrong' }));
    await errorCase('синтаксис SQL', () => connection.query('SELECT * FRM error_demo'));
    await errorCase('повтор ключа', () => connection.execute('INSERT INTO error_demo VALUES (?,?,?)', [1, 'Мария', group]));
    await errorCase('пустое обязательное поле', () => connection.execute('INSERT INTO error_demo VALUES (?,?,?)', [2, null, group]));
    await errorCase('нет связанной записи', () => connection.execute('INSERT INTO demo_child VALUES (?,?,?)', [1, 'пример', -1]));
    await connection.query('DROP TEMPORARY TABLE error_demo');
  } finally { connection.release(); }
  console.log('Проверка обработчика пула на тестовом событии:');
  pool.emit('error', Object.assign(new Error('проверка слушателя'), { code: 'PROTOCOL_CONNECTION_LOST' }));
  await renew;
  const next = pool.promise();

  const rows = Number(process.env.BIG_ROWS || 100000);
  if (!Number.isSafeInteger(rows) || rows < 1 || rows > 100000) throw new Error('BIG_ROWS: 1–100000');
  await next.query('CREATE TABLE IF NOT EXISTS big_data (id INT PRIMARY KEY, content VARCHAR(255))');
  for (let offset = 0; offset < rows; offset += 1000) {
    const values = Array.from({ length: Math.min(rows - offset, 1000) }, (_, index) => [offset + index + 1, 'Пример строки для потокового чтения'.repeat(4)]);
    await next.query('INSERT IGNORE INTO big_data (id,content) VALUES ?', [values]);
  }
  global.gc?.();
  let start = performance.now();
  let memory = process.memoryUsage().heapUsed;
  let count = 0;
  let peak = memory;
  await new Promise((resolve, reject) => {
    const stream = pool.query('SELECT * FROM big_data WHERE id <= ?', [rows]).stream({ highWaterMark: 64 });
    stream.on('data', () => {
      count++;
      if (count % 1000 === 0) peak = Math.max(peak, process.memoryUsage().heapUsed);
      if (count % 10000 === 0) console.log('[STREAM]', count);
    });
    stream.once('end', resolve);
    stream.once('error', reject);
  });
  summarize('Поток', count, start, memory);
  console.log('Стрим, максимальный замер прироста heap:', ((peak - memory) / 1048576).toFixed(2), 'МБ');
  global.gc?.();
  start = performance.now();
  memory = process.memoryUsage().heapUsed;
  const [all] = await next.execute('SELECT * FROM big_data WHERE id <= ?', [rows]);
  summarize('Выборка целиком', all.length, start, memory);

  await next.query('CREATE TABLE IF NOT EXISTS transaction_demo (id INT PRIMARY KEY AUTO_INCREMENT, name VARCHAR(40))');
  await transaction(next, async conn => {
    await conn.execute('INSERT INTO transaction_demo (name) VALUES (?),(?)', ['Алла', 'Борис']);
  });
  console.log('COMMIT: вставлены две строки');
  const baseline = (await next.query('SELECT COUNT(*) AS n FROM transaction_demo'))[0][0].n;
  try {
    await transaction(next, async conn => {
      const [insert] = await conn.execute('INSERT INTO transaction_demo (name) VALUES (?)', ['Вера']);
      await conn.execute('INSERT INTO transaction_demo (id,name) VALUES (?,?)', [insert.insertId, 'Повтор']);
    });
  } catch (error) {
    const [after] = await next.query('SELECT COUNT(*) AS n FROM transaction_demo');
    console.log('ROLLBACK:', error.code, 'в отменённой транзакции осталось строк:', after[0].n - baseline);
  }
} finally { closing = true; await pool.promise().end(); }
