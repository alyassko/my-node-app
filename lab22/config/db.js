import mysql from 'mysql2';
import { existsSync, readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

if (existsSync('.env')) process.loadEnvFile('.env');
export const group = process.env.LAB_GROUP || 'ББМО-01-23';
if (!/^ББМО-\d{2}-\d{2}$/.test(group)) throw new Error('Укажите группу в формате ББМО-XX-XX');
const host = process.env.DB_HOST || 'localhost';
const tlsCa = process.env.DB_TLS_CA;

export const settings = {
  host,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'student',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'bbmo_01_23',
  charset: 'utf8mb4', decimalNumbers: true, connectTimeout: 2000,
  multipleStatements: false,
  allowPublicKeyRetrieval: ['localhost', '127.0.0.1', '::1'].includes(host),
  ...(tlsCa ? { ssl: { ca: readFileSync(tlsCa), rejectUnauthorized: true, verifyIdentity: true } } : {}),
};

export function openPool() {
  return mysql.createPool({ ...settings, connectionLimit: 10, waitForConnections: true });
}

export function monitor(pool, log = console.log) {
  const stats = { queries: 0, elapsed: 0, errors: 0 };
  function wrap(connection) {
    const tracked = (method, operation) => async (...args) => {
      const started = performance.now();
      stats.queries++;
      try {
        return await connection[method](...args);
      } catch (error) {
        stats.errors++;
        throw error;
      } finally {
        const elapsed = performance.now() - started;
        stats.elapsed += elapsed;
        log('[' + new Date().toISOString() + '] [' + group + '] ' +
          (operation || args[0]) + ' (' + elapsed.toFixed(2) + ' ms)');
      }
    };
    const database = {
      query: tracked('query'),
      execute: tracked('execute'),
    };
    if (connection.release) {
      database.beginTransaction = tracked('beginTransaction', 'BEGIN');
      database.commit = tracked('commit', 'COMMIT');
      database.rollback = tracked('rollback', 'ROLLBACK');
      database.release = () => connection.release();
    } else {
      database.getConnection = async () => wrap(await connection.getConnection());
    }
    return database;
  }
  return {
    db: wrap(pool.promise()),
    report: () => ({ queries: stats.queries, avgTime: stats.queries ? stats.elapsed / stats.queries : 0, errors: stats.errors }),
  };
}

export async function transaction(db, task) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    try {
      const result = await task(connection);
      await connection.commit();
      return result;
    } catch (error) {
      try { await connection.rollback(); }
      catch (rollbackError) {
        console.error('Откат транзакции:', rollbackError.code || rollbackError.message);
      }
      throw error;
    }
  } finally {
    connection.release();
  }
}
