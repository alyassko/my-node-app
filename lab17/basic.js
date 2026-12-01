const group = process.env.LAB_GROUP || '478';
const args = process.argv.slice(2);
const [command, name] = args;

function help() {
  console.log('Использование: node basic.js <команда> [аргументы]\n  greet <имя>  поприветствовать пользователя\n  info         вывести информацию о группе');
}
function fail(text) {
  console.error('Ошибка: ' + text + '\nДля справки используйте: node basic.js --help');
  process.exitCode = 1;
}
if (!command || command === '--help' || command === '-h') help();
else if (command === 'info' && args.length === 1) {
  console.log('Группа: ' + group + '\nСтудент: Голубович Алиса\nЛабораторная работа: №17\nДата: ' + new Date().toLocaleDateString('ru-RU'));
} else if (command === 'greet' && args.length === 2 && name.trim()) {
  console.log('Привет, ' + name + '! Добро пожаловать в CLI-приложение группы ' + group + '.');
} else if (command === 'greet' || command === 'info') fail('проверьте аргументы команды');
else fail('неизвестная команда "' + command + '"');
