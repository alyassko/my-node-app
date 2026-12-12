const { EventEmitter } = require('node:events');
const { setImmediate, setTimeout } = require('node:timers/promises');
const group = process.env.LAB_GROUP || '478';
const romanGroup = group.replaceAll('Б', 'B').replaceAll('М', 'M').replaceAll('О', 'O');
const log = (...values) => console.log('[' + romanGroup + ']', ...values);

class PluginManager extends EventEmitter {
  plugins = new Map();

  constructor() {
    super();
    this.on('newListener', (name, listener) => log('[newListener] Подписка:', name, '(' + (listener.name || 'анонимная') + ')'));
    this.on('removeListener', (name, listener) => log('[removeListener] Отписка:', name, '(' + (listener.name || 'анонимная') + ')'));
  }

  register(name, event, listener) {
    if (this.plugins.has(name)) throw new Error('Плагин уже зарегистрирован: ' + name);
    this.on(event, listener);
    this.plugins.set(name, { event, listener });
    this.emit('plugin:registered', name);
  }

  remove(name) {
    const plugin = this.plugins.get(name);
    if (!plugin) return false;
    this.off(plugin.event, plugin.listener);
    this.plugins.delete(name);
    this.emit('plugin:removed', name);
    return true;
  }
}

async function main() {
  console.log('=== Система плагинов ===');
  const manager = new PluginManager();
  manager.on('plugin:registered', (name) => log('[PLUGIN] Зарегистрирован:', name));
  manager.on('plugin:removed', (name) => log('[PLUGIN] Удалён:', name));
  manager.register('LoggerPlugin', 'log', function logger(text) { log(text); });
  manager.register('AlertPlugin', 'alert', function alert(text) { log('Внимание:', text); });
  manager.emit('log', 'Проверка подписки');
  manager.remove('LoggerPlugin');

  console.log('\n=== Накопление слушателей ===');
  const events = new EventEmitter();
  events.setMaxListeners(0);
  const handler = () => {};
  for (let i = 0; i < 10; i++) events.on('data', handler);
  console.log('Слушателей до добавления:', events.listenerCount('data'));
  for (let i = 0; i < 1_000; i++) events.on('data', handler);
  console.log('После добавления:', events.listenerCount('data'));
  for (let i = 0; i < 1_000; i++) events.removeListener('data', handler);
  console.log('После удаления добавленных слушателей:', events.listenerCount('data'));
  events.removeAllListeners('data');
  console.log('После removeAllListeners:', events.listenerCount('data'));

  console.log('\n=== Асинхронные слушатели ===');
  const done = new Promise((resolve) => {
    events.once('work', async () => {
      await setImmediate();
      await setTimeout(100);
      log('Асинхронный слушатель завершён');
      resolve();
    });
  });
  events.emit('work');
  log('emit вернул результат, слушатель ещё работает');
  await done;
}

if (require.main === module) main();
module.exports = PluginManager;
