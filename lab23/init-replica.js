import { MongoClient } from 'mongodb';
import { setTimeout } from 'node:timers/promises';

const address = process.argv[2] || '127.0.0.1:27017';
const host = new URL('mongodb://' + address);
if (!['127.0.0.1', 'localhost'].includes(host.hostname)) throw new Error('Команда для локального узла MongoDB');
const client = new MongoClient('mongodb://' + address + '/?directConnection=true', { serverSelectionTimeoutMS: 3000 });
try {
  await client.connect();
  const admin = client.db('admin');
  try {
    await admin.command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: address }] } });
    console.log('Реплика-сет rs0 создан');
  } catch (error) {
    if (error.codeName !== 'AlreadyInitialized') throw error;
    console.log('Реплика-сет rs0 уже создан');
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    const result = await admin.command({ hello: 1 });
    if (result.isWritablePrimary) {
      console.log('Primary:', result.primary);
      break;
    }
    if (attempt === 29) throw new Error('Узел не стал primary');
    await setTimeout(1000);
  }
  console.log('MongoDB готова. Проверьте URI подключения в .env.');
} finally { await client.close(); }
