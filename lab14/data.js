const { performance } = require('node:perf_hooks');
const { KIB, fs, statIfExists, linesFrom, atomicStream } = require('./files');

function* sampleRows(variant) {
  for (let row = 1; row <= 100000; row += 1) {
    const number = Math.floor(Math.random() * 1000) + 1;
    yield `${row}, ${number}, Вариант ${variant}\n`;
  }
}

function median(frequencies, count) {
  const left = Math.floor((count + 1) / 2);
  const right = Math.floor((count + 2) / 2);
  let seen = 0;
  let lower;
  for (let value = 1; value <= 1000; value += 1) {
    seen += frequencies[value];
    if (seen >= left && lower === undefined) lower = value;
    if (seen >= right) return (lower + value) / 2;
  }
}

async function processData({ variant }) {
  const started = performance.now();
  const input = `data_${variant}.txt`;
  const output = `processed_${variant}.txt`;
  const filtered = `filtered_${variant}.txt`;
  const writeFiltered = variant >= 11 && variant <= 15;
  if (!(await statIfExists(input))) await atomicStream(input, sampleRows(variant));
  const { size } = await fs.stat(input);
  const frequencies = Array(1001).fill(0);
  let count = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  let even = 0;
  let read = 0;
  let nextProgress = 10;
  console.log(`Обработка файла: ${input}, ${size} байт`);

  async function* calculate() {
    for await (const line of linesFrom(input, 64 * KIB)) {
      const match = /^\d+,\s*(\d+),\s*Вариант\s+(\d+)$/.exec(line.trim());
      const value = Number(match?.[1]);
      if (!match || Number(match[2]) !== variant || value < 1 || value > 1000) {
        throw new Error(`Неверный формат строки ${count + 1}.`);
      }
      count += 1;
      sum += value;
      min = Math.min(min, value);
      max = Math.max(max, value);
      frequencies[value] += 1;
      if (value % 2 === 0) even += 1;
      read += Buffer.byteLength(line);
      while (nextProgress <= 100 && read * 100 >= nextProgress * size) {
        console.log(`Прогресс: ${nextProgress}% (${count} строк)`);
        nextProgress += 10;
      }
      if (writeFiltered && value > 500) yield line;
    }
    if (count === 0) throw new Error('Файл с данными пуст.');
  }

  if (writeFiltered) {
    await atomicStream(filtered, calculate());
  } else {
    for await (const unused of calculate()) {
      // В этом варианте отфильтрованный файл не нужен.
    }
  }

  const report = [
    `Всего строк: ${count}`,
    `Сумма: ${sum}`,
    `Среднее: ${(sum / count).toFixed(2)}`,
    `Минимум: ${min}`,
    `Максимум: ${max}`,
  ];
  if (variant <= 5) report.push(`Чётных: ${even}`, `Нечётных: ${count - even}`);
  if (variant >= 6 && variant <= 10) {
    const frequent = frequencies
      .map((amount, value) => ({ amount, value }))
      .filter(({ amount }) => amount > 0)
      .sort((a, b) => b.amount - a.amount || a.value - b.value)
      .slice(0, 10);
    report.push('Чаще всего встречаются:', ...frequent.map(({ value, amount }) => `${value}: ${amount}`));
  }
  if (writeFiltered) report.push(`Строки с числами больше 500: ${filtered}`);
  if (variant >= 16) report.push(`Медиана: ${median(frequencies, count)}`);
  const content = report.join('\n') + '\n';
  await fs.writeFile(output, content, 'utf8');
  console.log(content.trimEnd());
  console.log(`Результаты сохранены в ${output}. Время: ${((performance.now() - started) / 1000).toFixed(2)} с.`);
}

module.exports = { processData };
