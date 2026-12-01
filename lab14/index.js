const { fs, path } = require('./files');
const { writeStudent, makeProject, scanDirectory } = require('./structure');
const { processData } = require('./data');
const { backupFiles, compareFolders } = require('./backup');

async function main() {
  const [command = 'help', directory] = process.argv.slice(2);
  if (command === 'help') {
    console.log('node index.js student | project | scan [каталог] | data | backup | sync | all');
    return;
  }
  const profile = JSON.parse(await fs.readFile(path.join(__dirname, 'student.json'), 'utf8'));
  if (!Number.isInteger(profile.variant) || profile.variant < 1 || profile.variant > 20) {
    throw new Error('В student.json укажите целый номер варианта от 1 до 20.');
  }
  if ([profile.name, profile.group, ...(Array.isArray(profile.favorites) ? profile.favorites : [])]
    .some((value) => typeof value !== 'string' || !value.trim() || /[\r\n]/.test(value)) ||
    !Array.isArray(profile.favorites) || profile.favorites.length !== 5) {
    throw new Error('В student.json нужны имя, группа и список из пяти книг или фильмов.');
  }

  switch (command) {
    case 'student': await writeStudent(profile); break;
    case 'project': await makeProject(profile); break;
    case 'scan': await scanDirectory(profile, directory); break;
    case 'data': await processData(profile); break;
    case 'backup': await backupFiles(profile); break;
    case 'sync': await compareFolders(profile); break;
    case 'all':
      await writeStudent(profile);
      await makeProject(profile);
      await scanDirectory(profile, directory ?? `project_${profile.variant}`);
      await processData(profile);
      await backupFiles(profile);
      break;
    default: throw new Error(`Неизвестная команда: ${command}. См. node index.js help.`);
  }
}

main().catch((error) => {
  console.error(`Ошибка: ${error.message}`);
  process.exitCode = 1;
});
