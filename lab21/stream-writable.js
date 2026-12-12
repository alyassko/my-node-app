const { Writable } = require('node:stream');

class SlowWritable extends Writable {
  constructor() {
    super({ highWaterMark: 16 });
    this.count = 0;
  }

  _write(chunk, encoding, callback) {
    setTimeout(() => {
      this.count += 1;
      console.log(`[WRITE] ${chunk.toString('utf8')}`);
      callback();
    }, 40);
  }
}

const target = new SlowWritable();
const chunks = ['Группа', 'Студент', 'Работа', 'Потоки'];
let index = 0;

function writeMore() {
  while (index < chunks.length) {
    const chunk = chunks[index++];
    const ready = target.write(chunk);
    console.log(`write("${chunk}") вернул ${ready}`);
    if (!ready) {
      console.log('[PAUSE] Ожидаем drain');
      return;
    }
  }
  target.end();
}

target.on('drain', () => {
  console.log('[DRAIN] Буфер освободился');
  writeMore();
});
target.on('finish', () => console.log(`[FINISH] Записано чанков: ${target.count}`));
target.on('error', error => {
  console.error(error.message);
  process.exitCode = 1;
});

console.log('Writable-поток, буфер 16 байт');
writeMore();
