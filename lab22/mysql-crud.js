import { group, openPool, transaction } from './config/db.js';
import { migrate } from './migrations/index.js';

const pool = openPool().promise();
try {
  await migrate(pool);
  console.log('Таблица students готова');
  await transaction(pool, async db => {
    const [first] = await db.execute('INSERT INTO students (name,group_name,course,grade) VALUES (?,?,?,?)',
      ['Голубович Алиса', group, 2, 4.5]);
    const [more] = await db.execute('INSERT INTO students (name,group_name,course,grade) VALUES (?,?,?,?),(?,?,?,?),(?,?,?,?)',
      ['Иван', group, 2, 4.7, 'Мария', group, 1, 3.8, "О'Нил", group, 3, 4.2]);
    console.log('INSERT:', { id: first.insertId, affectedRows: first.affectedRows, batch: more.affectedRows });
    const ids = [first.insertId, more.insertId, more.insertId + 1, more.insertId + 2];
    console.log('Все студенты');
    console.table((await db.query('SELECT * FROM students ORDER BY id'))[0]);
    console.log('Фильтр по группе, сортировка и вторая страница:');
    console.table((await db.execute('SELECT * FROM students WHERE group_name=? ORDER BY grade DESC,id LIMIT ? OFFSET ?', [group, 2, 2]))[0]);
    for (let attempt = 0; attempt < 2; attempt++) {
      const [result] = await db.execute('UPDATE students SET grade=? WHERE id=?', [4.85, first.insertId]);
      console.log('UPDATE:', { affectedRows: result.affectedRows, changedRows: result.changedRows });
    }
    console.log('DELETE по ID:', (await db.execute('DELETE FROM students WHERE id=?', [first.insertId]))[0].affectedRows);
    const input = "О'Нил";
    console.log('С плейсхолдером апостроф остаётся частью имени:');
    console.table((await db.execute('SELECT id,name FROM students WHERE name=?', [input]))[0]);
    console.log('DELETE учебных записей группы:', (await db.execute('DELETE FROM students WHERE group_name=? AND id IN (?,?,?,?)', [group, ...ids]))[0].affectedRows);
  });
} finally { await pool.end(); }
