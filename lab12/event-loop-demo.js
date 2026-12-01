setTimeout(() => console.log('1. setTimeout'), 0);
setImmediate(() => console.log('2. setImmediate'));
process.nextTick(() => console.log('3. process.nextTick'));
Promise.resolve().then(() => console.log('4. Promise.then'));
console.log('5. Синхронный код');

// Сначала завершается синхронный код. В CommonJS Node.js затем обрабатывает
// очередь nextTick, а сразу за ней микрозадачи Promise.
// setTimeout выполняется в фазе timers, а setImmediate — в фазе check.
// В главном модуле их взаимный порядок зависит от готовности таймера.
