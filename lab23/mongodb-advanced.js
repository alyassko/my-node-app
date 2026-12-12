import { performance } from 'node:perf_hooks';
import { withDatabase, group } from './config/db.js';

const total = Number(process.env.BIG_ROWS || 1000000);
if (!Number.isSafeInteger(total) || total < 1 || total > 1000000) throw new Error('BIG_ROWS: 1–1000000');

await withDatabase(async (_, db) => {
  const rows = db.collection('advanced_students');
  const groups = db.collection('groups');
  const variants = [group, ...['ББМО-02-23', 'ББМО-03-23', 'ББМО-04-23'].filter(item => item !== group)].slice(0, 3);
  for (const name of variants) await groups.updateOne({ group_name: name }, { $setOnInsert: { group_name: name, curator: 'Куратор ' + name } }, { upsert: true });
  for (let start = await rows.countDocuments(); start < total; start += 4000) {
    const data = Array.from({ length: Math.min(total - start, 4000) }, (_, offset) => {
      const index = start + offset;
      return {
        _id: index + 1, name: (index % 10 === 0 ? 'Иван Сидоров ' : 'Анна Ким ') + index,
        email: 'student' + index + '@example.com', group_name: variants[index % variants.length],
        course: 1 + index % 4, grade: (250 + index % 251) / 100, created_at: new Date(),
      };
    });
    await rows.insertMany(data);
  }
  const filter = { _id: { $lte: total } };
  const cursor = rows.find(filter).batchSize(1000);
  console.log('Первая запись через next():', await cursor.next());
  await cursor.close();
  const memory = () => process.memoryUsage().heapUsed / 1048576;
  global.gc?.();
  let start = performance.now();
  let baseline = memory();
  let peak = baseline;
  let count = 0;
  let sum = 0;
  const all = rows.find(filter).batchSize(1000);
  try {
    for await (const student of all) {
      count++;
      sum += student.grade;
      if (count % 1000 === 0) peak = Math.max(peak, memory());
    }
  } finally { await all.close(); }
  console.log('Курсор:', count, 'строк;', (performance.now() - start).toFixed(0), 'мс;', (peak - baseline).toFixed(2), 'МБ прироста, средний балл', (sum / count).toFixed(2));

  // Ограничение позволяет сравнить способы на одном объёме без аварии процесса.
  const compared = Math.min(total, 50000);
  global.gc?.();
  let sampleCount = 0;
  start = performance.now();
  baseline = memory();
  peak = baseline;
  const sample = rows.find(filter).batchSize(1000).limit(compared);
  try {
    for await (const item of sample) {
      if (item._id <= total) sampleCount++;
      if (sampleCount % 1000 === 0) peak = Math.max(peak, memory());
    }
  } finally { await sample.close(); }
  console.log('Курсор (выборка для сравнения):', sampleCount, 'строк;', (performance.now() - start).toFixed(0), 'мс;', (peak - baseline).toFixed(2), 'МБ');
  global.gc?.();
  start = performance.now();
  baseline = memory();
  const array = await rows.find(filter).limit(compared).toArray();
  console.log('toArray:', array.length, 'строк;', (performance.now() - start).toFixed(0), 'мс;', (memory() - baseline).toFixed(2), 'МБ прироста');
  console.table(await rows.aggregate([{ $match: filter }, { $group: { _id: '$group_name', average: { $avg: '$grade' } } }, { $sort: { _id: 1 } }]).toArray());
  console.table(await rows.aggregate([{ $match: filter }, { $group: { _id: '$course', n: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray());
  console.table(await rows.aggregate([{ $match: filter }, { $sort: { grade: -1 } }, { $limit: 10 }, { $project: { _id: 0, name: 1, grade: 1 } }]).toArray());
  console.dir(await rows.aggregate([
    { $match: filter }, { $group: { _id: '$group_name', students: { $sum: 1 } } },
    { $lookup: { from: 'groups', localField: '_id', foreignField: 'group_name', as: 'groupData' } },
  ]).toArray(), { depth: 3 });
  for (const [keys, opts] of [
    [{ group_name: 1 }, {}], [{ group_name: 1, grade: -1 }, {}],
    [{ email: 1 }, { unique: true }], [{ name: 'text' }, { default_language: 'russian' }],
  ]) console.log('Индекс:', await rows.createIndex(keys, opts));
  for (const [title, hint] of [['Без индекса', { $natural: 1 }], ['С индексом', 'group_name_1_grade_-1']]) {
    const { executionStats: s } = await rows.find({ group_name: group, grade: { $gt: 4.9 } }).hint(hint).explain('executionStats');
    console.log(title, { time_ms: s.executionTimeMillis, docsExamined: s.totalDocsExamined, returned: s.nReturned });
  }
  console.table(await rows.find({ $text: { $search: 'Иван' }, ...filter }, {
    projection: { _id: 0, name: 1, score: { $meta: 'textScore' } },
  }).sort({ score: { $meta: 'textScore' } }).limit(5).toArray());
});
