const { appendFileSync } = require('node:fs');
const { group, gb, snapshot, cpuTimes, cpuUsage, warnings } = require('./system');

const args = process.argv.slice(2);
const maxSamples = args[0] === '--samples' ? Number(args[1]) : Infinity;
if (args.length && (args.length !== 2 || !Number.isInteger(maxSamples) || maxSamples < 1)) {
  console.error('Использование: node os-monitor.js [--samples <число обновлений>]');
  process.exitCode = 1;
} else {
  monitor(maxSamples);
}

function monitor(limit) {
  const initial = snapshot();
  console.log('Первичный снимок: ' + initial.timestamp + ', группа ' + initial.group);
  console.log(JSON.stringify(initial, null, 2));
  console.log('Мониторинг. Ctrl+C для выхода.');
  let previous = cpuTimes();
  let samples = 0;
  let warningCount = 0;
  const interval = setInterval(update, 2000);
  process.once('SIGINT', stop);

  function update() {
    const current = cpuTimes();
    const info = snapshot();
    const cpu = cpuUsage(previous, current);
    previous = current;
    const memory = info.resources.memory;
    const notices = warnings(cpu, memory.freePercent);
    const prefix = '[' + info.timestamp.slice(0, 19).replace('T', ' ') + '] [' + group + '] Предупреждение: ';
    for (const notice of notices) {
      try {
        appendFileSync('monitor.log', prefix + notice + '\n', 'utf8');
      } catch (error) {
        console.error('Не удалось записать monitor.log: ' + error.message);
      }
    }
    warningCount += notices.length;
    const line = 'CPU: ' + cpu.toFixed(1) + '% | RAM: ' + (100 - memory.freePercent).toFixed(1)
      + '% (' + gb(memory.free) + ' ГБ свободно)' + (notices.length ? ' | ' + notices.join('; ') : '');
    if (process.stdout.isTTY) {
      process.stdout.clearLine(0);
      process.stdout.write('\r' + line);
    } else {
      console.log(line);
    }
    if (++samples >= limit) stop();
  }
  function stop() {
    clearInterval(interval);
    process.removeListener('SIGINT', stop);
    console.log((process.stdout.isTTY ? '\n' : '') + 'Мониторинг остановлен. Предупреждений: ' + warningCount);
  }
}
