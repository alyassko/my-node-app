import { setTimeout } from 'node:timers/promises';
import { dbName, makeClient, uri } from './config/db.js';

const one = makeClient({ maxPoolSize: 1, minPoolSize: 0 });
const client = makeClient({ maxPoolSize: 10, heartbeatFrequencyMS: 1000 });
for (const event of ['serverHeartbeatSucceeded', 'serverHeartbeatFailed']) {
  client.on(event, info => console.log('[HEARTBEAT]', event, info.connectionId, new Date().toISOString()));
}
try {
  await one.connect();
  console.log('Клиент с одним рабочим соединением:', await one.db(dbName).command({ ping: 1 }));
  await one.close();
  await client.connect();
  const db = client.db(dbName);
  const version = (await db.admin().command({ buildInfo: 1 })).version;
  const username = new URL(uri).username;
  console.log('MongoClient с пулом до 10 соединений:', await db.command({ ping: 1 }));
  console.log('Версия:', version, 'база:', db.databaseName, 'пользователь:', username ? decodeURIComponent(username) : 'локальный запуск без аутентификации');
  try {
    const list = await db.admin().listDatabases({ nameOnly: true, authorizedDatabases: true });
    console.log('Доступные базы:', list.databases.map(item => item.name));
  } catch (error) { console.log('Список баз недоступен:', error.codeName || error.name); }
  console.log('Коллекции:', (await db.listCollections({}, { nameOnly: true }).toArray()).map(item => item.name));
  await setTimeout(Number(process.env.HEARTBEAT_MS || 3200));
} catch (error) {
  console.error('Ошибка подключения:', error.codeName || error.name);
  process.exitCode = 1;
} finally {
  await Promise.all([one.close(), client.close()]);
  console.log('Клиенты закрыты');
}
