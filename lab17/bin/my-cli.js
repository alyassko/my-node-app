#!/usr/bin/env node
import { Command } from 'commander';
import { init } from '../commands/init.js';
import { buildCommand } from '../commands/build.js';
import { testCommand } from '../commands/test.js';
import { deployCommand } from '../commands/deploy.js';
import { processFiles } from '../services/files.js';
import { generate, convert } from '../services/reports.js';
import { log, reportError } from '../utils/output.js';

const program = new Command();
program.name('my-cli').description('CLI для лабораторной работы №17').version('1.0.0').option('-v, --verbose', 'подробный вывод').exitOverride();
const formatOptions = (command) => command
  .option('-t, --type <type>', 'формат: html, pdf, json, csv', 'html')
  .option('-o, --output <path>', 'путь к результату')
  .option('-f, --force', 'перезаписать файл')
  .option('--dry-run', 'проверить без записи');
const projectOptions = (command) => command.option('-c, --config <path>', 'путь к конфигурации', 'config.json');

formatOptions(program.command('generate').description('сгенерировать отчёт')).action(async (options) => {
  if (program.opts().verbose) log.info('Формат отчёта: ' + options.type);
  const output = await generate(options);
  console.log(options.dryRun ? 'Проверка: отчёт будет сохранён в ' + output : 'Отчёт сохранён: ' + output);
});
formatOptions(program.command('convert <input>').description('преобразовать JSON в отчёт')).action(async (input, options) => {
  const output = await convert(input, options);
  console.log(options.dryRun ? 'Проверка: результат будет записан в ' + output : 'Файл сохранён: ' + output);
});

program.command('init').description('создать проект')
  .option('-n, --name <name>', 'имя проекта').option('-t, --type <type>', 'тип: web, cli, lib, service')
  .option('--dir <path>', 'папка проекта').option('--no-interactive', 'отключить вопросы')
  .option('--typescript', 'выбрать TypeScript').option('--eslint', 'выбрать ESLint')
  .option('--prettier', 'выбрать Prettier').option('--jest', 'выбрать Jest')
  .option('--git', 'инициализировать Git').option('--no-git', 'пропустить Git').action(init);

program.command('process').description('посчитать размер и строки файлов')
  .option('--files <paths...>', 'файлы или шаблон').action(({ files }) => processFiles(files));
projectOptions(program.command('build').description('собрать проект'))
  .option('-o, --output <path>', 'путь к файлу сборки').option('-p, --port <port>', 'порт для проверки настроек', '3000')
  .option('--dry-run', 'проверить без записи').action(buildCommand);
projectOptions(program.command('test').description('проверить проект')).action(testCommand);
projectOptions(program.command('deploy').description('локально развернуть сборку'))
  .option('-e, --env <environment>', 'среда развёртывания', 'staging')
  .option('-f, --force', 'подтвердить без вопроса').action(deployCommand);

process.on('uncaughtException', reportError);
process.on('unhandledRejection', reportError);
if (process.argv.length <= 2) program.outputHelp();
else program.parseAsync().catch(reportError);
