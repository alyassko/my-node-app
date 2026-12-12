const { group, gb, resourcesInfo } = require('./system');

const info = resourcesInfo();
const memory = info.memory;
console.log('=== Информация о процессоре ===');
console.log('Логических ядер: ' + info.cores);
console.log('Модель: ' + info.model);
console.log('Частота по ядрам: ' + info.speeds.join(', ') + ' МГц');
console.log('Средняя частота: ' + info.averageSpeed.toFixed(1) + ' МГц');

console.log('\n=== Информация о памяти ===');
console.log('Общий объём: ' + gb(memory.total) + ' ГБ');
console.log('Свободно: ' + gb(memory.free) + ' ГБ');
console.log('Использовано: ' + gb(memory.used) + ' ГБ (' + (100 - memory.freePercent).toFixed(1) + '%)');
console.log('Средняя загрузка за 1, 5 и 15 минут: ' + (info.load ? info.load.map((value) => value.toFixed(2)).join(', ') : 'недоступна в Windows'));
console.log('Группа: ' + group);
console.log(memory.freePercent < 20 ? 'Предупреждение: свободно менее 20% памяти' : 'Память в норме');
