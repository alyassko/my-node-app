import { build, readConfig } from '../services/project.js';
import { activity } from '../utils/output.js';

export async function buildCommand(options) {
  const config = await readConfig(options.config);
  const port = Number(options.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Порт должен быть целым числом от 1 до 65535');
  const path = await activity('Сборка проекта…', 'Сборка завершена', () => build(config, options));
  if (options.dryRun) console.log('Проверка: сборка сохранится в ' + path + ', порт ' + port);
  else console.log('Результат: ' + path);
}
