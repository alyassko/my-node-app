import { group, openPool } from './config/db.js';
import { migrate } from './migrations/index.js';
import { StudentDAO } from './models/student.js';

const pool = openPool().promise();
try {
  await migrate(pool);
  const students = new StudentDAO(pool);
  for (const data of [
    { name: 'Голубович Алиса', group_name: group, course: 2, grade: 4.8 },
    { name: 'Иван Иванов', group_name: group, course: 3, grade: 4.5 },
    { name: 'Мария', group_name: group, course: 2, grade: 4.1 },
    { name: 'И', group_name: group, course: 2 },
    { name: 'Анна', group_name: '01', course: 2 },
  ]) {
    try { console.log('Создание:', await students.create(data)); }
    catch (error) { if (!error.status) throw error; console.log('Ошибка валидации:', error.message); }
  }
  console.log('Страница:', await students.findAll({ limit: 2, offset: 0, sort: '-name' }));
  console.log('Фильтры:', await students.findAll({ group_name: group, course: 2, grade_min: 4, grade_max: 5 }));
  console.log('Поиск:', await students.search('Иван'));
  console.log('Статистика:', await students.getStats());
} finally { await pool.end(); }
