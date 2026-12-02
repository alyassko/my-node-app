import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';

export const projectTypes = { web: 'Веб-приложение', cli: 'CLI-утилита', lib: 'Библиотека', service: 'Микросервис' };
export const featureLabels = { typescript: 'TypeScript', eslint: 'ESLint', prettier: 'Prettier', jest: 'Jest' };

export function validateName(name) {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) throw new Error('В названии проекта допустимы латинские строчные буквы, цифры и дефисы');
  return name;
}

function validateConfig({ name, type }) {
  validateName(name);
  if (!Object.hasOwn(projectTypes, type)) throw new Error('Тип проекта: web, cli, lib или service');
}

export async function initialize(config) {
  validateConfig(config);
  const dir = resolve(config.dir || config.name);
  await mkdir(dir);
  const data = { name: config.name, type: config.type, features: config.features ?? [], git: Boolean(config.git), input: 'src/main.cjs' };
  await mkdir(join(dir, 'src'));
  await writeFile(join(dir, 'config.json'), JSON.stringify(data, null, 2) + '\n');
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: config.name, version: '1.0.0', private: true, scripts: { test: 'node --test' } }, null, 2) + '\n');
  await writeFile(join(dir, 'src', 'main.cjs'), "function greet(name) { return 'Привет, ' + name + '!'; }\nmodule.exports = { greet };\nif (require.main === module) console.log(greet(process.argv[2] || 'мир'));\n");
  await writeFile(join(dir, 'project.test.cjs'), "const assert = require('node:assert/strict');\nconst { test } = require('node:test');\nconst { greet } = require('./src/main.cjs');\ntest('приветствие', () => assert.equal(greet('Алиса'), 'Привет, Алиса!'));\n");
  await writeFile(join(dir, 'checks.json'), JSON.stringify([{ input: 'Алиса', expected: 'Привет, Алиса!' }, { input: 'мир', expected: 'Привет, мир!' }], null, 2) + '\n');
  await writeFile(join(dir, '.gitignore'), 'node_modules/\ndist/\n.deploy/\n');
  const gitResult = config.git ? spawnSync('git', ['init', '--quiet'], { cwd: dir, windowsHide: true, encoding: 'utf8' }) : null;
  return { dir, gitReady: gitResult?.status === 0, warning: gitResult && gitResult.status !== 0 ? 'Git не инициализирован. Проверьте, установлен ли git.' : null };
}

export async function readConfig(file = 'config.json') {
  const absolute = resolve(file);
  let raw;
  try { raw = await readFile(absolute, 'utf8'); }
  catch (error) {
    if (error.code === 'ENOENT') throw new Error('Файл конфигурации не найден. Укажите путь через --config: ' + basename(file), { cause: error });
    throw error;
  }
  const config = JSON.parse(raw);
  validateConfig(config);
  if (typeof config.input !== 'string' || !config.input.trim()) throw new Error('Укажите входной файл в поле input');
  return { ...config, root: dirname(absolute) };
}

export async function build(config, options = {}) {
  const input = resolve(config.root, config.input);
  const output = resolve(config.root, options.output || join('dist', config.name + '.cjs'));
  await readFile(input);
  if (!options.dryRun) {
    await mkdir(dirname(output), { recursive: true });
    await copyFile(input, output);
  }
  return output;
}

export async function testProject(config) {
  const cases = JSON.parse(await readFile(join(config.root, 'checks.json'), 'utf8'));
  if (!Array.isArray(cases) || !cases.length) throw new Error('В checks.json нужен список проверок');
  const projectRequire = createRequire(join(config.root, 'package.json'));
  const { greet } = projectRequire(resolve(config.root, config.input));
  if (typeof greet !== 'function') throw new Error('Модуль проекта должен экспортировать функцию greet');
  const failed = cases.filter((item) => greet(item.input) !== item.expected);
  return { total: cases.length, passed: cases.length - failed.length, failed };
}

export async function deploy(config, environment) {
  if (!['development', 'staging', 'production'].includes(environment)) throw new Error('Среда: development, staging или production');
  const input = resolve(config.root, 'dist', config.name + '.cjs');
  const target = resolve(config.root, '.deploy', environment, config.name + '.cjs');
  try { await readFile(input); }
  catch (error) {
    if (error.code === 'ENOENT') throw new Error('Сначала запустите build с путём по умолчанию', { cause: error });
    throw error;
  }
  await mkdir(dirname(target), { recursive: true });
  await copyFile(input, target);
  return target;
}
