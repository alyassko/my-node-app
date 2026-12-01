const { KIB, MIB, path, fs, walk } = require('./files');

async function writeStudent({ name, group, variant, favorites }) {
  const file = `student_${variant}.txt`;
  const now = new Date();
  const date = now.toLocaleDateString('sv-SE');
  const time = now.toLocaleTimeString('ru-RU', { hour12: false });
  const rows = [
    `Студент: ${name}`,
    `Группа: ${group}`,
    `Вариант: ${variant}`,
    `Дата: ${date} ${time}`,
    '',
    'Книги и фильмы:',
    ...favorites.map((item, index) => `${index + 1}. ${item}`),
  ];
  const count = rows.filter(Boolean).length;
  rows.push('', `Количество записей: ${count}`);
  await fs.writeFile(file, `${rows.join('\n')}\n`, 'utf8');
  console.log(`Создан файл: ${file}\nСодержимое файла:\n${'─'.repeat(34)}`);
  console.log((await fs.readFile(file, 'utf8')).trimEnd());
  console.log('─'.repeat(34));
}

async function printTree(root) {
  console.log(root);

  async function visit(dir, prefix) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) ||
      a.name.localeCompare(b.name, 'ru'));
    for (const [index, entry] of entries.entries()) {
      const last = index === entries.length - 1;
      console.log(`${prefix}${last ? '└── ' : '├── '}${entry.name}`);
      if (entry.isDirectory()) {
        await visit(path.join(dir, entry.name), prefix + (last ? '    ' : '│   '));
      }
    }
  }

  await visit(root, '');
}

async function makeProject({ variant }) {
  const root = `project_${variant}`;
  const folders = [
    [[], 'Учебный проект.'],
    [['src'], 'Исходный код.'],
    [['src', 'modules'], 'Модули приложения.'],
    [['src', 'components'], 'Компоненты приложения.'],
    [['src', 'utils'], 'Вспомогательные функции.'],
    [['data'], 'Данные проекта.'],
    [['data', 'input'], 'Входные файлы.'],
    [['data', 'output'], 'Результаты обработки.'],
    [['temp'], 'Временные файлы.'],
  ];
  if (variant % 2 === 1) {
    for (const number of ['1', '2', '3']) {
      folders.push([['src', 'components', number], `Компонент ${number}.`]);
    }
  }
  for (const [parts, description] of folders) {
    const dir = path.join(root, ...parts);
    await fs.mkdir(dir);
    await fs.writeFile(path.join(dir, 'info.txt'), description + '\n', 'utf8');
    if (variant % 2 === 0) {
      const date = new Date().toLocaleDateString('sv-SE');
      await fs.writeFile(path.join(dir, 'README.md'), `Дата создания: ${date}\n`, 'utf8');
    }
  }

  console.log('Дерево до изменений:');
  await printTree(root);
  await fs.rename(path.join(root, 'temp'), path.join(root, 'data', 'temp'));
  await fs.rename(path.join(root, 'data', 'output'), path.join(root, 'data', 'results'));
  // Удаляем только что созданную временную папку.
  await fs.rm(path.join(root, 'data', 'temp'), { recursive: true });
  console.log('\nДерево после изменений:');
  await printTree(root);
}

async function scanDirectory({ variant }, root = '.') {
  if (path.isAbsolute(root)) throw new Error('Укажите относительный путь.');
  const skip = variant >= 6 && variant <= 10 ? new Set(['node_modules', '.git']) : new Set();
  const { files, directories } = await walk(root, skip);
  const reportName = `report_${variant}.json`;
  const reportPath = path.resolve(reportName);
  const extensions = new Set(['.js', '.json', '.txt', '.md']);
  const included = files.filter((file) => {
    if (path.resolve(file.file) === reportPath) return false;
    if (variant <= 5) return file.size <= 10 * MIB;
    if (variant >= 11 && variant <= 15) return extensions.has(file.ext);
    return true;
  });
  const byExtension = {};
  let bytes = 0;
  for (const { name, size, ext } of included) {
    bytes += size;
    const group = byExtension[ext || '(без расширения)'] ??= { count: 0, bytes: 0, files: [] };
    group.count += 1;
    group.bytes += size;
    group.files.push(name);
  }
  const sorted = included.map(({ name, size }) => ({ name, size }))
    .sort((a, b) => a.size - b.size || a.name.localeCompare(b.name, 'ru'));
  const report = {
    directory: path.normalize(root),
    folders: directories.length,
    files: included.length,
    size: { bytes, kb: bytes / KIB, mb: bytes / MIB },
    byExtension,
    largest: sorted.slice(-5).reverse(),
    smallest: sorted.slice(0, 5),
  };
  if (variant >= 16) {
    report.matchesVariant = included.filter(({ name }) =>
      path.basename(name, path.extname(name)).includes(String(variant))).map(({ name }) => name);
  }

  console.log(`Каталог: ${root}\nПапок: ${report.folders}\nФайлов: ${report.files}`);
  console.log(`Размер: ${bytes} байт, ${report.size.kb.toFixed(2)} КБ, ${report.size.mb.toFixed(2)} МБ`);
  for (const [ext, group] of Object.entries(byExtension)) {
    console.log(`${ext}: ${group.count} файлов, ${group.bytes} байт`);
    for (const name of group.files) console.log(`  ${name}`);
  }
  for (const [label, list] of [['Самые большие', report.largest], ['Самые маленькие', report.smallest]]) {
    console.log(`\n${label}:`);
    for (const { name, size } of list) console.log(`  ${name} — ${size} байт`);
  }
  if (report.matchesVariant) console.log(`С номером варианта: ${report.matchesVariant.join(', ')}`);
  await fs.writeFile(reportName, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`Отчёт сохранён: ${reportName}`);
}

module.exports = { writeStudent, makeProject, scanDirectory };
