import inquirer from 'inquirer';
import { deploy, readConfig } from '../services/project.js';
import { activity, log } from '../utils/output.js';

export async function deployCommand(options) {
  if (!options.force) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Подтвердите действие флагом --force');
    log.warn('Среда развёртывания: ' + options.env);
    const { confirm } = await inquirer.prompt([{ type: 'confirm', name: 'confirm', message: 'Продолжить?', default: false }]);
    if (!confirm) return;
  }
  const config = await readConfig(options.config);
  const path = await activity('Развёртывание…', 'Файл развёрнут', () => deploy(config, options.env));
  console.log('Локальное развёртывание: ' + path);
}
