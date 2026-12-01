import { readConfig } from '../src/config.js';
import { connectDb } from '../src/db.js';

try {
  process.loadEnvFile();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const { client, db } = await connectDb(readConfig());
try {
  console.log(`Индексы базы ${db.databaseName} готовы.`);
} finally {
  await client.close();
}
