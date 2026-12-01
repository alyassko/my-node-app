import { globSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
import cliProgress from 'cli-progress';
import { activity, log } from '../utils/output.js';

export async function processFiles(patterns) {
  if (!patterns?.length) return;
  const paths = [];
  for (const pattern of patterns) {
    const matches = /[*?\[\]{}]/.test(pattern) ? globSync(pattern) : [];
    for (const path of matches.length ? matches : [pattern]) {
      if (!paths.includes(path)) paths.push(path);
    }
  }
  const tty = Boolean(process.stdout.isTTY && process.stderr.isTTY);
  const progress = tty ? new cliProgress.SingleBar({
    stream: process.stderr, hideCursor: true, format: '[{bar}] {percentage}% | {value}/{total} | ETA: {eta_formatted}',
  }, cliProgress.Presets.shades_classic) : null;
  await activity('Подготовка обработки…', 'Файлов для обработки: ' + paths.length, async () => {
    if (tty) await setTimeout(300);
  });
  const results = [];
  const errors = [];
  progress?.start(paths.length, 0);
  try {
    for (const path of paths) {
      try {
        const contents = await readFile(path);
        const text = contents.toString('utf8');
        const lines = text ? text.split(/\r?\n/).length - (text.endsWith('\n') ? 1 : 0) : 0;
        results.push({ path, bytes: contents.length, lines });
      } catch (error) {
        errors.push(path + ': ' + (error.code === 'ENOENT' ? 'файл не найден' : error.message));
      }
      if (tty) await setTimeout(90);
      progress?.increment();
    }
  } finally {
    progress?.stop();
  }
  if (tty && results.length) log.ok('Обработано файлов: ' + results.length);
  for (const error of errors) log.error(error);
  if (errors.length) {
    log.warn('Пропущено файлов: ' + errors.length);
    process.exitCode = 1;
  }
  if (results.length) process.stdout.write(JSON.stringify(results, null, 2) + '\n');
}
