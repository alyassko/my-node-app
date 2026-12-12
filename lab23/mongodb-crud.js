import { randomUUID } from 'node:crypto';
import { withDatabase, group } from './config/db.js';

await withDatabase(async (_, db) => {
  const students = db.collection('students');
  await students.createIndex({ group_name: 1 });
  const run = randomUUID();
  function row(name, grade, course) {
    return { run, name, group_name: group, course, grade, created_at: new Date() };
  }
  try {
    const { insertedId } = await students.insertOne(row('Голубович Алиса', 4.5, 2));
    const { insertedIds } = await students.insertMany([row('Иван', 4.1, 2), row('Мария', 2.8, 2), row('Пётр', 4.7, 1)]);
    console.log('INSERT:', insertedId, insertedIds);
    const all = await students.find({ run }).toArray();
    console.log('Все записи текущего запуска:');
    console.table(all);
    console.log('Группа, сортировка по оценкам, вторая страница:');
    console.table(await students.find({ run, group_name: group }).sort({ grade: -1, _id: 1 }).limit(2).skip(2).toArray());
    console.log('findOne:', await students.findOne({ _id: insertedId }));
    const cast = await students.find({ run }, { projection: { name: 1, grade: 1, _id: 0 } }).toArray();
    console.table(cast);
    console.log('JSON в байтах, все поля и проекция:',
      Buffer.byteLength(JSON.stringify(all)), Buffer.byteLength(JSON.stringify(cast)));
    const main = await students.updateOne({ _id: insertedId }, { $set: { grade: 4.8 }, $push: { notes: 'Проверено' } });
    const sameCourse = await students.updateMany({ run, group_name: group }, { $inc: { course: 1 }, $unset: { notes: '' } });
    for (const result of [main, sameCourse]) console.log('UPDATE:', result.matchedCount, result.modifiedCount);
    console.log('deleteOne:', (await students.deleteOne({ _id: insertedId })).deletedCount);
    console.log('deleteMany:', (await students.deleteMany({ run, grade: { $lt: 3 } })).deletedCount);
  } finally { await students.deleteMany({ run }); }
});
