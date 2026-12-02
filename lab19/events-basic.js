const { EventEmitter } = require('node:events');
const group = process.env.LAB_GROUP || '478';
const events = new EventEmitter();

console.log('=== Демонстрация EventEmitter ===');
events.on('greet', (name) => console.log('[greet] Привет, ' + name + '!'));
events.on('info', () => console.log('[info] Группа: ' + group));
events.on('bye', () => console.log('[bye] До свидания!'));

const greeted = events.emit('greet', 'Иван');
events.emit('info');
events.emit('bye');
console.log('Событие unknown без слушателей:', events.emit('unknown'));
console.log('Событие greet со слушателями:', greeted);
