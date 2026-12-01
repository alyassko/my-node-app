import { MongoClient } from 'mongodb';

export async function prepareDatabase(db) {
  await Promise.all([
    db.collection('users').createIndexes([
      { key: { email: 1 }, unique: true, name: 'users_email' },
      { key: { name: 'text', email: 'text' }, default_language: 'none', name: 'users_text' },
      { key: { group_name: 1, course: 1, age: 1 }, name: 'users_group_course_age' },
    ]),
    db.collection('accounts').createIndex({ email: 1 }, { unique: true }),
    db.collection('refresh_tokens').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}

export async function connectDb(config) {
  const client = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db(config.dbName);
    await prepareDatabase(db);
    return { client, db };
  } catch (error) {
    await client.close();
    throw error;
  }
}
