import { transaction } from '../config/db.js';
import { invalid, StudentDAO } from '../models/student.js';

export async function batchCreate(db, data) {
  if (!Array.isArray(data) || data.length < 1 || data.length > 100) {
    throw invalid('Передайте массив из 1–100 студентов');
  }
  return transaction(db, async connection => {
    const dao = new StudentDAO(connection);
    const created = [];
    for (const student of data) created.push(await dao.create(student));
    return { created: created.length, data: created, transaction: 'committed' };
  });
}
