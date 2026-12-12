const { EventEmitter } = require('node:events');
const group = process.env.LAB_GROUP || '478';
const events = new EventEmitter();
let regularCount = 0;
let onceCount = 0;

events.on('tick', (i) => {
  regularCount++;
  console.log('[tick #' + i + '] on-слушатель');
});
events.once('tick', (i) => {
  onceCount++;
  console.log('[tick #' + i + '] once-слушатель');
});
console.log('=== Сравнение on и once ===');
for (let i = 1; i <= 3; i++) events.emit('tick', i);
console.log('Вызовов через on: ' + regularCount + ', через once: ' + onceCount);

function first() { console.log('1. Первый слушатель (группа ' + group + ')'); }
function second() { console.log('2. Второй слушатель'); }
function third() { console.log('3. Третий слушатель'); }

events.addListener('order', first);
events.on('order', second);
events.on('order', third);
console.log('\n=== Порядок подписки ===');
events.emit('order');
console.log('Список слушателей:', events.listeners('order').map((listener) => listener.name).join(', '));
console.log('До удаления:', events.listenerCount('order'));
events.removeListener('order', second);
console.log('После removeListener:', events.listenerCount('order'));
events.removeAllListeners('order');
console.log('После removeAllListeners:', events.listenerCount('order'));
