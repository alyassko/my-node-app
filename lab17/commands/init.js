import inquirer from 'inquirer';
import { initialize, projectTypes, featureLabels } from '../services/project.js';
import { log } from '../utils/output.js';

async function stdinData() {
  if (process.stdin.isTTY) return {};
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  const raw = text.trim();
  if (!raw) return {};
  return raw.startsWith('{') ? JSON.parse(raw) : { name: raw };
}

export async function init(options) {
  const source = process.stdin.isTTY || (options.name && options.type) ? {} : await stdinData();
  const input = {
    name: options.name ?? source.name, type: options.type ?? source.type,
    git: options.git ?? source.git ?? false, dir: options.dir,
    features: Object.keys(featureLabels).filter((name) => options[name] || source.features?.includes(name)),
  };
  if (!input.name || !input.type) {
    if (!options.interactive || !process.stdin.isTTY || !process.stdout.isTTY) {
      const missing = [!input.name && '--name', !input.type && '--type'].filter(Boolean);
      throw new Error('В неинтерактивном режиме укажите ' + missing.join(' и '));
    }
    const questions = [
      { type: 'input', name: 'name', message: 'Название проекта', default: input.name, validate: (name) => /^[a-z0-9][a-z0-9-]{0,63}$/.test(name) || 'Нужны строчные латинские буквы, цифры и дефисы' },
      { type: 'list', name: 'type', message: 'Тип проекта', default: input.type, choices: Object.entries(projectTypes).map(([value, name]) => ({ name, value })) },
      { type: 'checkbox', name: 'features', message: 'Дополнительные опции', default: input.features, choices: Object.entries(featureLabels).map(([value, name]) => ({ name, value })) },
      { type: 'confirm', name: 'git', message: 'Использовать Git?', default: true },
      { type: 'password', name: 'token', message: 'Учебный токен (можно пропустить)', mask: '*' },
    ];
    const { token, ...answers } = await inquirer.prompt(questions);
    Object.assign(input, answers);
  }
  const result = await initialize(input);
  console.log('Проект "' + input.name + '" создан: ' + result.dir);
  console.log('Тип: ' + projectTypes[input.type]);
  console.log('Опции: ' + (input.features.map((name) => featureLabels[name]).join(', ') || 'нет'));
  console.log('Git: ' + (result.gitReady ? 'да' : 'нет'));
  if (result.warning) log.warn(result.warning);
}
