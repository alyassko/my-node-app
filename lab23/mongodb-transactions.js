import { ObjectId } from 'mongodb';
import { performance } from 'node:perf_hooks';
import { ensureCollection } from './models/student.js';
import { group, withDatabase } from './config/db.js';

await withDatabase(async (client, db) => {
  const info = await db.admin().command({ hello: 1 });
  console.log('Реплика-сет:', info.setName, 'primary:', info.primary, 'узлы:', info.hosts);
  if (!info.setName) throw new Error('Требуется реплика-сет');
  const students = await ensureCollection(db);
  const ids = Array.from({ length: 4 }, () => new ObjectId());
  const row = (index, name) => ({ _id: ids[index], name, course: 2, grade: 4.5, group_name: group, created_at: new Date() });
  const session = client.startSession();
  try {
    session.startTransaction();
    await students.insertOne(row(0, 'Голубович Алиса'), { session });
    await students.insertOne(row(1, 'Мария'), { session });
    await students.updateOne({ _id: ids[0] }, { $set: { grade: 4.8 } }, { session });
    await session.commitTransaction();
    console.log('COMMIT: вставлены две строки, оценка обновлена');
    session.startTransaction();
    try {
      await students.insertOne(row(2, 'Иван'), { session });
      await students.insertOne(row(2, 'Повтор'), { session });
      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction();
      if (error.code !== 11000) throw error;
      console.log('ABORT: повтор уникального ключа, документ после отката:', await students.findOne({ _id: ids[2] }));
    }
  } finally {
    if (session.inTransaction()) await session.abortTransaction();
    await session.endSession();
  }

  const { operationTime } = await db.command({ ping: 1 });
  const stream = students.watch([{ $match: { 'documentKey._id': ids[3] } }], {
    fullDocument: 'updateLookup', startAtOperationTime: operationTime,
  });
  const changes = (async () => {
    let seen = 0;
    for await (const event of stream) {
      console.log('[CHANGE]', event.operationType, event.documentKey._id.toHexString(),
        event.fullDocument?.name || '');
      if (++seen === 4) break;
    }
  })();
  let timeout;
  try {
    await students.insertOne(row(3, 'Анна'));
    await students.updateOne({ _id: ids[3] }, { $set: { grade: 5 } });
    await students.replaceOne({ _id: ids[3] }, { ...row(3, 'Анна Ким'), grade: 5 });
    await students.deleteOne({ _id: ids[3] });
    await Promise.race([changes, new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error('События не поступили за 10 секунд')), 10_000);
    })]);
  } finally {
    clearTimeout(timeout);
    await stream.close();
    await changes.catch(() => {});
    console.log('Поток закрыт');
    await students.deleteMany({ _id: { $in: ids } });
  }
  for (const preference of ['primary', 'primaryPreferred', 'secondary', 'secondaryPreferred', 'nearest']) {
    if (preference === 'secondary' && info.hosts.length < 2) {
      console.log('secondary: узел отсутствует');
      continue;
    }
    const start = performance.now();
    await students.findOne({}, { readPreference: preference });
    console.log(preference + ': ' + (performance.now() - start).toFixed(2) + ' мс');
  }
});
