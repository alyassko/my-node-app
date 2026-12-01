import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { group, openPool } from '../config/db.js';

const migrations = [
  ['001_create_students.sql', 'DROP TABLE IF EXISTS students'],
  ['002_create_groups.sql', 'DROP TABLE IF EXISTS \x60groups\x60'],
];

export async function migrate(db, down = false) {
  await db.query('CREATE TABLE IF NOT EXISTS migrations (name VARCHAR(80) PRIMARY KEY, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)');
  const [rows] = await db.query('SELECT name FROM migrations');
  const applied = new Set(rows.map(row => row.name));
  if (down) {
    const last = [...migrations].reverse().find(([name]) => applied.has(name));
    if (!last) return [];
    await db.query(last[1]);
    await db.execute('DELETE FROM migrations WHERE name=?', [last[0]]);
    return [last[0]];
  }
  const result = [];
  for (const [name] of migrations) {
    if (applied.has(name)) continue;
    const sql = await readFile(new URL(name, import.meta.url), 'utf8');
    await db.query(sql);
    await db.execute('INSERT INTO migrations (name) VALUES (?)', [name]);
    result.push(name);
  }
  await db.execute('INSERT IGNORE INTO \x60groups\x60 (group_name) VALUES (?)', [group]);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = openPool();
  const down = process.argv[2] === 'down';
  try {
    console.log(down ? 'Откат:' : 'Применены миграции:', await migrate(pool.promise(), down));
  } catch (error) {
    console.error(error.code || error.message);
    process.exitCode = 1;
  } finally {
    await pool.promise().end();
  }
}
