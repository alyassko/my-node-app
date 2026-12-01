const { group, systemInfo } = require('./system');

const info = systemInfo();
const hours = Math.floor(info.uptime / 3600);
const minutes = Math.floor(info.uptime / 60) % 60;
const seconds = info.uptime % 60;

console.log('=== Информация о системе. Группа ' + group + ' ===');
console.log('Платформа:     ' + info.platform);
console.log('Тип ОС:        ' + info.type);
console.log('Архитектура:   ' + info.arch);
console.log('Версия ОС:     ' + info.release);
console.log('Имя хоста:     ' + info.hostname);
console.log('Время работы:  ' + hours + ' ч ' + minutes + ' мин ' + seconds + ' сек (' + info.uptime + ' сек)');
console.log(info.platformMessage);
