import { Chalk } from 'chalk';
import ora from 'ora';

const interactive = Boolean(process.stdout.isTTY && process.stderr.isTTY);
const color = new Chalk({ level: interactive ? 1 : 0 });
export const log = {
  info: (message) => console.error(color.blue(message)),
  ok: (message) => console.error(color.green('✔ ' + message)),
  warn: (message) => console.error(color.yellow('⚠ ' + message)),
  error: (message) => console.error(color.red('✖ ' + message)),
};

export function reportError(error) {
  if (error?.code === 'commander.helpDisplayed' || error?.code === 'commander.version') return;
  if (!String(error?.code).startsWith('commander.')) {
    log.error('Ошибка: ' + (process.env.NODE_ENV === 'development' ? error?.stack ?? String(error) : error?.message ?? String(error)));
  }
  process.exitCode = 1;
}

export async function activity(label, success, task) {
  const spinner = interactive ? ora({ text: label, stream: process.stderr }).start() : null;
  try {
    const value = await task();
    spinner?.succeed(color.green(success));
    return value;
  } catch (error) {
    spinner?.fail(color.red(label + ': ошибка'));
    throw error;
  }
}
