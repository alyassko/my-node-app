import mysql from 'mysql2/promise';
import { openPool, settings } from './config/db.js';

const sql = 'SELECT VERSION() AS version, DATABASE() AS database_name, USER() AS user_name';
const show = async connection => console.table((await connection.query(sql))[0]);

try {
  console.log('Одиночное соединение');
  const connection = await mysql.createConnection(settings);
  try { await show(connection); }
  finally { await connection.end(); console.log('Соединение закрыто'); }
  console.log('Пул, максимум 10 соединений');
  const pool = openPool().promise();
  try {
    await show(pool);
    await pool.query('SELECT 1');
    console.log('Повторный запрос прошёл, соединение было возвращено в пул');
  } finally { await pool.end(); }
} catch (error) {
  const messages = { ECONNREFUSED: 'Сервер MySQL недоступен', ER_ACCESS_DENIED_ERROR: 'Проверьте пользователя и пароль' };
  console.error(error.code || 'Ошибка', messages[error.code] || error.message);
  process.exitCode = 1;
}
