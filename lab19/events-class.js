const { EventEmitter } = require('node:events');
const group = process.env.LAB_GROUP || '478';

class DatabaseConnection extends EventEmitter {
  connected = false;
  students = [{ id: 1, name: 'Анна' }, { id: 2, name: 'Иван' }];

  connect() {
    this.connected = true;
    this.emit('connect');
  }

  query(sql) {
    if (!this.connected) return this.error(new Error('Соединение закрыто'));
    sql = sql.trim();
    let result;
    if (/^SELECT \* FROM students$/i.test(sql)) {
      result = this.students.map((student) => ({ ...student }));
    } else {
      const insert = sql.match(/^INSERT INTO students VALUES \('([^']+)'\)$/i);
      if (!insert) return this.error(new Error('Учебная БД не поддерживает запрос: ' + sql));
      this.students.push({ id: this.students.length + 1, name: insert[1] });
      result = { inserted: 1 };
    }
    this.emit('query', sql, result);
    return result;
  }

  close() {
    this.connected = false;
    this.emit('close');
  }

  error(error) {
    this.emit('error', error);
  }
}

if (require.main === module) {
  const log = (...values) => console.log('[EVENT] [' + group + ']', ...values);
  const db = new DatabaseConnection();

  if (process.argv.includes('--unhandled')) {
    db.error(new Error('Connection timeout'));
  } else {
    db.on('connect', () => log('Соединение установлено'));
    db.on('query', (sql, result) => log(sql, '→', Array.isArray(result) ? 'строк: ' + result.length : 'добавлено: ' + result.inserted));
    db.on('close', () => log('Соединение закрыто'));
    db.on('error', (error) => log('Ошибка:', error.message));
    db.connect();
    db.query('SELECT * FROM students');
    db.query("INSERT INTO students VALUES ('Мария')");
    db.close();
    db.error(new Error('Connection timeout'));
  }
}
module.exports = DatabaseConnection;
