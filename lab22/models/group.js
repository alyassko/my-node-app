import { groupName } from './student.js';

export async function getGroups(db) {
  const [result] = await db.query('SELECT * FROM \x60groups\x60 ORDER BY group_name');
  return result;
}

export async function addGroup(db, data) {
  const group_name = groupName(data?.group_name);
  const [result] = await db.execute('INSERT INTO \x60groups\x60 (group_name) VALUES (?)', [group_name]);
  return { id: result.insertId, group_name };
}

export async function findGroup(db, id) {
  const [rows] = await db.execute('SELECT * FROM \x60groups\x60 WHERE id=?', [id]);
  return rows[0] ?? null;
}
