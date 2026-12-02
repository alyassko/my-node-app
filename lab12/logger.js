const fs = require('node:fs/promises');
const path = require('node:path');

function setupLogger(app, file = path.join(__dirname, 'logs.txt')) {
  let pending = Promise.resolve();
  const events = {
    'server:started': (port) => `порт ${port}`,
    'request:received': ({ method, url }) => `${method} ${url}`,
    'server:stopped': () => 'сервер остановлен',
  };

  for (const [event, format] of Object.entries(events)) {
    app.on(event, (data) => {
      const line = `[${new Date().toISOString()}] ${event}: ${format(data)}\n`;
      // Записываем события по очереди, даже если запросы приходят одновременно.
      pending = pending.then(() => fs.appendFile(file, line, 'utf8')).catch((error) => {
        console.error(`Ошибка записи журнала: ${error.message}`);
        process.exitCode = 1;
      });
    });
  }

  return () => pending;
}

module.exports = { setupLogger };
