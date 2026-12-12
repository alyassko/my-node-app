const { createHash, randomUUID } = require('node:crypto');
const { createWriteStream } = require('node:fs');
const { mkdir, rename, rm, stat, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { performance } = require('node:perf_hooks');
const { GROUP, STUDENT } = require('./student');

const TOTAL = 10000;
const BATCH_SIZE = 100;
const HEADER = 'id,name,group,course,grade,averageGrade\n';
const OUTPUT = path.join(__dirname, 'results');
const NAMES = [STUDENT, 'Иван Иванов', 'Мария Петрова', 'Анна Соколова', 'Олег Волков'];

function seededRandom() {
  let seed = 0;
  for (const char of GROUP) seed = (Math.imul(seed, 31) + char.codePointAt(0)) >>> 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

class StudentSource extends Readable {
  constructor() {
    super({ objectMode: true, highWaterMark: BATCH_SIZE });
    this.index = 0;
    this.random = seededRandom();
    this.pending = null;
  }

  _read() {
    if (this.pending) return;
    this.pending = setImmediate(() => {
      this.pending = null;
      for (let offset = 0; offset < BATCH_SIZE && this.index < TOTAL; offset++) {
        const id = ++this.index;
        const name = NAMES[Math.floor(this.random() * NAMES.length)];
        const course = 1 + Math.floor(this.random() * 4);
        const grade = Math.round((2 + this.random() * 3) * 10) / 10;
        const student = { id, name, group: GROUP, course, grade };
        if (id % 777 === 0) student.name = '';
        if (id % 1333 === 0) student.grade = 9;
        if (!this.push(student)) return;
      }
      if (this.index >= TOTAL) this.push(null);
    });
  }

  _destroy(error, callback) {
    if (this.pending) clearImmediate(this.pending);
    callback(error);
  }
}

function validationError(student) {
  if (!Number.isInteger(student.id) || student.id < 1) return 'некорректный id';
  if (typeof student.name !== 'string' || !student.name.trim()) return 'отсутствует name';
  if (student.group !== GROUP) return 'некорректная группа';
  if (!Number.isInteger(student.course) || student.course < 1 || student.course > 4) return 'некорректный курс';
  if (!Number.isFinite(student.grade) || student.grade < 2 || student.grade > 5) return 'некорректная оценка';
  return null;
}

function enrich(student) {
  const previousGrade = 3 + ((student.id % 16) / 10);
  return { ...student, averageGrade: ((student.grade + previousGrade) / 2).toFixed(2) };
}

function csvCell(value) {
  const cell = String(value);
  return /[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

function format(student) {
  return [student.id, student.name, student.group, student.course, student.grade, student.averageGrade].map(csvCell).join(',') + '\n';
}

class ValidateTransform extends Transform {
  constructor(stats, report, log, slow) {
    super({ objectMode: true, highWaterMark: 32 });
    this.stats = stats;
    this.report = report;
    this.log = log;
    this.slow = slow;
    this.pending = null;
  }

  _transform(student, encoding, callback) {
    const validate = () => {
      this.pending = null;
      this.stats.processed++;
      const problem = validationError(student);
      if (problem) {
        this.stats.invalid++;
        this.log(`Ошибка валидации: id=${student.id}, ${problem}`);
      } else {
        this.stats.valid++;
      }
      this.report();
      callback(null, problem ? undefined : student);
    };
    if (this.slow) this.pending = setTimeout(validate, 5);
    else validate();
  }

  _destroy(error, callback) {
    if (this.pending) clearTimeout(this.pending);
    callback(error);
  }
}

class EnrichTransform extends Transform {
  constructor(stats) {
    super({ objectMode: true, highWaterMark: 32 });
    this.stats = stats;
  }

  _transform(student, encoding, callback) {
    this.stats.enriched++;
    callback(null, enrich(student));
  }
}

class FilterTransform extends Transform {
  constructor(stats) {
    super({ objectMode: true, highWaterMark: 32 });
    this.stats = stats;
  }

  _transform(student, encoding, callback) {
    if (student.grade > 3) callback(null, student);
    else {
      this.stats.filtered++;
      callback();
    }
  }
}

class FormatTransform extends Transform {
  constructor(stats, hash) {
    super({ writableObjectMode: true, writableHighWaterMark: 32, readableHighWaterMark: 4096 });
    this.stats = stats;
    this.hash = hash;
    this.headerWritten = false;
  }

  writeHeader() {
    if (this.headerWritten) return;
    this.headerWritten = true;
    this.hash.update(HEADER);
    this.push(HEADER);
  }

  _transform(student, encoding, callback) {
    this.writeHeader();
    this.stats.written++;
    const line = format(student);
    this.hash.update(line);
    callback(null, line);
  }

  _flush(callback) {
    this.writeHeader();
    callback();
  }
}

async function processStudents(timeoutMs, slow = false) {
  const stats = { processed: 0, valid: 0, invalid: 0, enriched: 0, filtered: 0, written: 0 };
  const started = performance.now();
  const issues = [];
  const log = error => issues.push(`[${new Date().toISOString()}] [${GROUP}] ${error}`);
  const report = () => {
    if (stats.processed % 1000 !== 0) return;
    const filled = Math.floor(stats.processed / TOTAL * 20);
    const bar = '█'.repeat(filled) + '░'.repeat(20 - filled);
    const seconds = Math.max((performance.now() - started) / 1000, 0.001);
    console.log(`[PROGRESS] ${bar} ${stats.processed / (TOTAL / 100)}% | ${stats.processed}/${TOTAL} | ${Math.round(stats.processed / seconds)} записей/с | отброшено: ${stats.filtered} | ошибок: ${stats.invalid}`);
  };

  const temporary = path.join(OUTPUT, `students-${randomUUID()}.tmp`);
  const hash = createHash('sha256');
  const source = new StudentSource();
  const validate = new ValidateTransform(stats, report, log, slow);
  const addFields = new EnrichTransform(stats);
  const filter = new FilterTransform(stats);
  const csv = new FormatTransform(stats, hash);
  const target = createWriteStream(temporary, { highWaterMark: 1024 });
  const streams = [source, validate, addFields, filter, csv, target];
  for (const stream of streams) {
    stream.on('error', error => {
      if (error.name !== 'AbortError') log(`${stream.constructor.name}: ${error.message}`);
    });
  }

  let waits = 0;
  csv.on('pause', () => {
    if (!target.writableNeedDrain) return;
    waits++;
    if (waits <= 2) console.log(`[BACKPRESSURE] Приостановлена передача в CSV, обработано строк: ${stats.written}`);
  });
  let drains = 0;
  target.on('drain', () => {
    if (++drains <= 2) console.log('[DRAIN] Буфер файла освободился, передача продолжена');
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const output = path.join(OUTPUT, 'students.csv');
  try {
    await pipeline(...streams, { signal: controller.signal });
    await rename(temporary, output);
    const bytes = (await stat(output)).size;
    return { stats, milliseconds: performance.now() - started, bytes, waits, hash: hash.digest('hex') };
  } catch (error) {
    if (error.name === 'AbortError') {
      const closed = streams.every(stream => stream.destroyed);
      console.log(`[TIMEOUT] ${timeoutMs} мс. Обработано: ${stats.processed}. Все потоки закрыты: ${closed}.`);
      log(`Таймаут ${timeoutMs} мс`);
      return null;
    }
    log(error.message);
    throw error;
  } finally {
    clearTimeout(timeout);
    await rm(temporary, { force: true });
    const logFilename = slow ? 'timeout.log' : 'errors.log';
    await writeFile(path.join(OUTPUT, logFilename), issues.join('\n') + (issues.length ? '\n' : ''), 'utf8');
  }
}

async function compareIterator(expected) {
  const started = performance.now();
  const hash = createHash('sha256').update(HEADER);
  let accepted = 0;
  for await (const student of new StudentSource()) {
    if (validationError(student) || student.grade <= 3) continue;
    hash.update(format(enrich(student)));
    accepted++;
  }
  const seconds = (performance.now() - started) / 1000;
  const matches = hash.digest('hex') === expected.hash && accepted === expected.stats.written;
  console.log(`[ASYNC] ${accepted} строк за ${seconds.toFixed(3)} с. CSV совпадает с результатом pipeline(): ${matches}.`);
  if (!matches) throw new Error('Результаты отличаются');
}

async function main() {
  await mkdir(OUTPUT, { recursive: true });
  console.log(`Группа ${GROUP}. Источник: ${TOTAL} записей. Фильтр: оценка выше 3.`);
  const result = await processStudents(10_000);
  if (!result) {
    process.exitCode = 1;
    return;
  }
  const { stats, milliseconds, bytes, waits } = result;
  const seconds = milliseconds / 1000;
  console.log('\nИтоги');
  console.log(`Сгенерировано: ${stats.processed}; прошло валидацию: ${stats.valid}; обогащено: ${stats.enriched}.`);
  console.log(`Отброшено по оценке: ${stats.filtered}; записано: ${stats.written}; ошибок: ${stats.invalid}.`);
  console.log(`Время: ${seconds.toFixed(3)} с. Скорость: ${Math.round(stats.processed / seconds)} записей/с. Пауз записи: ${waits}.`);
  console.log(`Файл results/students.csv: ${bytes} байт.`);

  console.log('\nПроверка отмены на замедленном потоке');
  const timedOut = await processStudents(1000, true);
  if (timedOut) throw new Error('Ожидалась отмена по таймауту');

  console.log('\nСравнение с for await');
  await compareIterator(result);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
