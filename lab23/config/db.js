import { existsSync } from 'node:fs';
import { MongoClient } from 'mongodb';

if (existsSync('.env')) process.loadEnvFile('.env');
export const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/?replicaSet=rs0';
export const dbName = process.env.MONGODB_DB || 'bbmo_01_23';
export const group = process.env.LAB_GROUP || 'ББМО-01-23';

export function makeClient(options = {}) {
  return new MongoClient(uri, { serverSelectionTimeoutMS: 4000, ...options });
}

export async function withDatabase(task, options) {
  const client = makeClient(options);
  try {
    await client.connect();
    return await task(client, client.db(dbName));
  } finally {
    await client.close();
  }
}
