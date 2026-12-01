import { readConfig, testProject } from '../services/project.js';
import { activity } from '../utils/output.js';

export async function testCommand(options) {
  const config = await readConfig(options.config);
  const result = await activity('Запуск проверок…', 'Проверки завершены', () => testProject(config));
  console.log('Пройдено: ' + result.passed + '/' + result.total);
  if (result.failed.length) throw new Error('Не прошли проверки для: ' + result.failed.map(({ input }) => input).join(', '));
}
