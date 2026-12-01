const { Readable } = require('node:stream');
const { lines } = require('./student');

class StudentReadable extends Readable {
  constructor() {
    super();
    this.position = 0;
  }

  _read() {
    const line = lines[this.position++];
    this.push(line === undefined ? null : Buffer.from(line));
  }
}

const source = new StudentReadable();
let count = 0;
let bytes = 0;
console.log('Readable-поток');
source.on('data', chunk => {
  bytes += chunk.length;
  console.log(`[CHUNK ${++count}] ${chunk.toString('utf8')}`);
});
source.on('end', () => console.log(`[END] Получено чанков: ${count}. Размер: ${bytes} байт.`));
source.on('error', error => {
  console.error(error.message);
  process.exitCode = 1;
});
