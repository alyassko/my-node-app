import pino from 'pino';
import { readConfig } from './config.js';
import { connectDb } from './db.js';
import { createServer } from './server.js';

try {
  process.loadEnvFile();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const log = pino({ level: process.env.LOG_LEVEL || 'info' });
let connection;
try {
  const config = readConfig();
  connection = await connectDb(config);
  const { server, close } = await createServer({ db: connection.db, config, log });
  log.info({ group: config.group, port: server.address().port }, 'MongoDB подключена, сервер запущен');

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    try {
      await close();
      await connection.client.close();
    } catch (error) {
      log.error({ err: error }, 'Ошибка остановки');
      process.exitCode = 1;
    }
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch (error) {
  log.error({ err: error }, 'Ошибка запуска');
  if (connection) await connection.client.close();
  process.exitCode = 1;
}
