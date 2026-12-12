const { group, networkInfo } = require('./system');

const { interfaces, primary, user, root } = networkInfo();
console.log('=== Сетевые интерфейсы ===');
for (const { name, addresses } of interfaces) {
  console.log('Интерфейс: ' + name);
  for (const { family, address, mac, internal } of addresses) {
    console.log('  ' + family + ': ' + address + ' | MAC: ' + mac + ' | Внутренний: ' + (internal ? 'да' : 'нет'));
  }
}
console.log('Всего интерфейсов: ' + interfaces.length);
console.log('Основной интерфейс: ' + (primary ? primary.name + ' (' + primary.address + ')' : 'отсутствует'));
console.log('\n=== Информация о пользователе ===');
console.log('Имя пользователя: ' + user.username);
console.log('UID: ' + (user.uid < 0 ? 'недоступен в Windows' : user.uid));
console.log('GID: ' + (user.gid < 0 ? 'недоступен в Windows' : user.gid));
console.log('Домашняя директория: ' + user.homedir);
console.log('Оболочка: ' + (user.shell || 'недоступна в Windows'));
console.log('Группа: ' + group);
console.log('Проверка root: ' + (root ? 'да' : 'нет'));
