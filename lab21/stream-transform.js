const { Readable, Transform, Writable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { GROUP, STUDENT } = require('./student');

class UpperCaseTransform extends Transform {
  constructor() {
    super({ objectMode: true });
  }

  _transform(line, encoding, callback) {
    callback(null, `[BBMO-01-23] ${line.toUpperCase()}`);
  }
}

class JsonParserTransform extends Transform {
  constructor() {
    super({ objectMode: true });
    this.pending = '';
  }

  pushLine(line) {
    if (!line.trim()) return;
    const data = JSON.parse(line);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Ожидался JSON-объект');
    console.log(`[JSON] ${JSON.stringify(data)}`);
    this.push(data);
  }

  _transform(chunk, encoding, callback) {
    try {
      const lines = (this.pending + chunk).split(/\r?\n/);
      this.pending = lines.pop();
      for (const line of lines) this.pushLine(line);
      callback();
    } catch (error) {
      callback(error);
    }
  }

  _flush(callback) {
    try {
      this.pushLine(this.pending);
      callback();
    } catch (error) {
      callback(error);
    }
  }
}

class FilterTransform extends Transform {
  constructor(test) {
    super({ objectMode: true });
    this.test = test;
    this.removed = 0;
  }

  _transform(value, encoding, callback) {
    if (this.test(value)) callback(null, value);
    else {
      this.removed += 1;
      callback();
    }
  }
}

function consoleSink(label) {
  return new Writable({
    objectMode: true,
    write(value, encoding, callback) {
      console.log(`${label} ${typeof value === 'object' ? JSON.stringify(value) : value}`);
      callback();
    },
  });
}

async function main() {
  const source = Readable.from([`группа ${GROUP.toLowerCase()}`, `студент ${STUDENT.toLowerCase()}`]);
  console.log('Верхний регистр');
  await pipeline(source, new UpperCaseTransform(), consoleSink('[UPPERCASE]'));

  const students = [
    { id: 1, name: STUDENT, group: GROUP },
    { id: 2, name: 'Мария', group: GROUP === '479' ? '480' : '479' },
    { id: 3, name: 'Пётр', group: GROUP },
  ];
  const json = students.map(value => JSON.stringify(value)).join('\n');
  console.log('\nJSON по строкам');
  await pipeline(Readable.from([json.slice(0, 17), json.slice(17)]), new JsonParserTransform(), new FilterTransform(value => value.group === GROUP), consoleSink('[ПОСЛЕ ФИЛЬТРА]'));

  console.log('\nObject Mode');
  await pipeline(Readable.from(students), new FilterTransform(value => value.group === GROUP), consoleSink('[OBJECT]'));

  console.log('\nАсинхронный итератор');
  let count = 0;
  for await (const chunk of Readable.from(['Данные 1', 'Данные 2', 'Данные 3'])) {
    console.log(`[ASYNC ${++count}] ${chunk}`);
  }
  console.log('[ASYNC] Поток завершён');

  console.log('\nЦепочка: Readable → UpperCase → Filter → Writable');
  const filter = new FilterTransform(line => line.includes('ПОТОК'));
  const lines = ['потоки', 'студент', 'поток в node.js'];
  await pipeline(Readable.from(lines), new UpperCaseTransform(), filter, consoleSink('[РЕЗУЛЬТАТ]'));
  console.log(`Строк на входе: ${lines.length}; пропущено: ${lines.length - filter.removed}; отброшено: ${filter.removed}`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
