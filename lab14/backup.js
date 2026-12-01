const { createReadStream } = require('node:fs');
const { createHash } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { KIB, MIB, path, fs, statIfExists, linesFrom, atomicStream, walk } = require('./files');

const textTypes = new Set(['.txt', '.js', '.json', '.md', '.csv']);
const streamTypes = new Set(['.txt', '.js', '.json']);
const sampleDir = path.join(__dirname, 'images');

async function prepareSource(root) {
  try {
    await fs.mkdir(root);
  } catch (error) {
    if (error.code === 'EEXIST' && (await fs.stat(root)).isDirectory()) return;
    throw error;
  }

  const extensions = ['txt', 'js', 'json', 'jpg', 'png', 'gif', 'md', 'csv', 'bin', 'txt'];
  for (let number = 1; number <= 20; number += 1) {
    const ext = extensions[(number - 1) % extensions.length];
    const file = path.join(root, `file_${number}.${ext}`);
    if (['jpg', 'png', 'gif'].includes(ext)) {
      await fs.copyFile(path.join(sampleDir, `sample.${ext}`), file);
      continue;
    }
    let content = `Файл ${number}   \n`.repeat(number);
    if (ext === 'js') content = `console.log('Файл ${number}');   \n`;
    if (ext === 'json') content = JSON.stringify({ number }, null, 2) + '   \n';
    if (ext === 'csv') content = `id,value\n${number},sample   \n`;
    if (ext === 'bin') content = Buffer.alloc((number + 4) * KIB, number);
    if (number === 20) {
      function* bigFile() {
        for (let row = 1; row <= 64000; row += 1) {
          yield `Строка ${row} большого файла   \n`;
        }
      }
      await atomicStream(file, bigFile());
    } else {
      await fs.writeFile(file, content);
    }
  }

  for (const dir of ['notes', 'scripts', 'tables']) {
    const folder = path.join(root, dir);
    await fs.mkdir(folder);
    for (let number = 1; number <= 3; number += 1) {
      await fs.writeFile(path.join(folder, `item_${number}.txt`), `${dir}, запись ${number}\n`, 'utf8');
    }
  }
  const { files } = await walk(root);
  const rows = files.map(({ name, size, ext }) => ({ path: name, size, extension: ext }));
  await fs.writeFile(path.join(root, 'manifest.json'), JSON.stringify(rows, null, 2) + '\n', 'utf8');
}

// Сжатие в вариантах 1–5 убирает пробелы и табуляции в конце строк.
async function* compactText(file, bufferSize) {
  for await (const line of linesFrom(file, bufferSize)) {
    yield line.replace(/[ \t]+(?=\r?\n?$)/g, '');
  }
}

async function digest(file, algorithm, compact = false) {
  const hash = createHash(algorithm);
  const chunks = compact ? compactText(file, 512 * KIB) : createReadStream(file);
  for await (const chunk of chunks) hash.update(chunk);
  return hash.digest('hex');
}

async function contentsMatch(source, target, compact) {
  if (!compact && source.size !== target.size) return false;
  const a = await digest(source.file, 'sha256', compact);
  const b = await digest(target.file, 'sha256');
  return a === b;
}

async function compareFolders({ variant }) {
  const source = `source_${variant}`;
  const backup = `backup_${variant}`;
  const { files: originals } = await walk(source);
  const { files: copies } = await walk(backup);
  const originalNames = new Set(originals.map(({ name }) => name));
  const copiesByName = new Map(copies.map((file) => [file.name, file]));
  const added = [];
  const removed = copies.filter(({ name }) => !originalNames.has(name)).map(({ name }) => name);
  const changed = [];
  const md5 = [];
  let same = 0;

  for (const file of originals) {
    const copy = copiesByName.get(file.name);
    if (!copy) {
      added.push(file.name);
      continue;
    }
    const compact = variant <= 5 && textTypes.has(file.ext);
    if (await contentsMatch(file, copy, compact)) {
      same += 1;
    } else {
      changed.push(file.name);
    }
    if (variant >= 6 && variant <= 10 && file.size > 500 * KIB) {
      const a = await digest(file.file, 'md5');
      const b = await digest(copy.file, 'md5');
      md5.push(`${file.name}: ${a === b ? 'совпадает' : 'не совпадает'} (источник ${a}, копия ${b})`);
    }
  }

  const report = `sync_report_${variant}.txt`;
  const rows = [`Совпадают: ${same}`];
  for (const [label, names] of [['Добавлены', added], ['Удалены', removed], ['Изменены', changed]]) {
    rows.push(`${label}: ${names.length}`, ...names.map((name) => `  ${name}`));
  }
  if (md5.length) rows.push('Проверка MD5:', ...md5);
  const content = rows.join('\n') + '\n';
  await fs.writeFile(report, content, 'utf8');
  console.log(content.trimEnd());
  console.log(`Отчёт сохранён: ${report}`);
}

async function archiveBackup(root, variant) {
  const { ZipArchive } = await import('archiver');
  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on('warning', (error) => archive.destroy(error));
  archive.directory(root, false);
  const zip = `backup_${variant}.zip`;
  await Promise.all([atomicStream(zip, archive), archive.finalize()]);
  console.log(`Архив сохранён: ${zip}`);
}

async function backupFiles({ variant }) {
  const started = performance.now();
  const source = `source_${variant}`;
  const backup = `backup_${variant}`;
  await prepareSource(source);
  await fs.mkdir(backup, { recursive: true });
  const { files, directories } = await walk(source);
  for (const dir of directories) await fs.mkdir(path.join(backup, dir), { recursive: true });
  console.log(`Копирование: ${source} → ${backup}. Файлов: ${files.length}`);

  let streamCount = 0;
  let copyCount = 0;
  let bytes = 0;
  for (const [index, file] of files.entries()) {
    const destination = path.join(backup, file.name);
    const compact = variant <= 5 && textTypes.has(file.ext);
    if (variant >= 11 && variant <= 15) {
      const old = await statIfExists(destination);
      if (old?.isFile() && await contentsMatch(file, { file: destination, size: old.size }, false)) {
        console.log(`${index + 1}/${files.length}: ${file.name} (без изменений)`);
        continue;
      }
    }
    if (compact || file.size > MIB || streamTypes.has(file.ext)) {
      // Для файлов больше 1 МБ размер порции чтения составляет 512 КБ.
      const highWaterMark = file.size > MIB ? 512 * KIB : 64 * KIB;
      const sourceStream = compact
        ? compactText(file.file, highWaterMark)
        : createReadStream(file.file, { highWaterMark });
      await atomicStream(destination, sourceStream);
      streamCount += 1;
    } else {
      await fs.copyFile(file.file, destination);
      copyCount += 1;
    }
    bytes += (await fs.stat(destination)).size;
    console.log(`${index + 1}/${files.length}: ${file.name}`);
  }

  console.log(`Скопировано файлов: ${streamCount + copyCount}, через поток: ${streamCount}, обычным способом: ${copyCount}`);
  console.log(`Записано байт: ${bytes}. Время: ${((performance.now() - started) / 1000).toFixed(2)} с.`);
  await compareFolders({ variant });
  if (variant >= 16) await archiveBackup(backup, variant);
}

module.exports = { backupFiles, compareFolders };
