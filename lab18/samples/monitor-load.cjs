// Искусственные показания только для проверки порогов и журнала.
const os = require('node:os');
let sample = 0;
const model = os.cpus()[0]?.model || 'Проверочный процессор';
os.cpus = () => {
  sample++;
  return [{ model, speed: 2200, times: { user: 90 * sample, nice: 0, sys: 0, idle: 10 * sample, irq: 0 } }];
};
os.freemem = () => Math.round(os.totalmem() * 0.08);
