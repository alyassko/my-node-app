import { beforeEach, afterEach, describe, it } from 'mocha';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const bin = resolve('bin/my-cli.js');
describe('my-cli', function () {
  this.timeout(20000);
  let dir;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'lab17-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const invoke = (cwd, args, input) => spawnSync(process.execPath, [bin, ...args], { cwd, encoding: 'utf8', input });

  it('выводит справку, версию и возвращает код 1 при ошибке', () => {
    assert.match(invoke(dir, ['--help']).stdout, /generate/);
    assert.match(invoke(dir, ['--version']).stdout, /1\.0\.0/);
    const unknown = invoke(dir, ['unknown']);
    assert.equal(unknown.status, 1);
    assert.match(unknown.stderr, /unknown command/);
  });
  it('не записывает результат в режиме dry-run', () => {
    assert.equal(invoke(dir, ['generate', '--dry-run']).status, 0);
    assert.equal(existsSync(join(dir, 'output.html')), false);
  });
  it('поддерживает stdin и полный локальный цикл с подтверждением', () => {
    assert.equal(invoke(dir, ['init', '--no-interactive'], '').status, 1);
    const start = invoke(dir, ['init', '--no-interactive', '--type', 'cli'], 'my-app');
    assert.equal(start.status, 0, start.stderr);
    const project = join(dir, 'my-app');
    assert.equal(invoke(project, ['build', '--dry-run']).status, 0);
    assert.equal(existsSync(join(project, 'dist')), false);
    assert.equal(invoke(project, ['build']).status, 0);
    assert.match(invoke(project, ['test']).stdout, /2\/2/);
    assert.equal(invoke(project, ['deploy']).status, 1);
    assert.equal(invoke(project, ['deploy', '--env', 'production', '--force']).status, 0);
    assert.ok(existsSync(join(project, '.deploy', 'production', 'my-app.cjs')));
  });
  it('разносит результат и ошибки по потокам', () => {
    const absolute = resolve('samples/a.txt');
    const result = invoke(dir, ['process', '--files', absolute, 'missing.txt']);
    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stdout)[0].lines, 2);
    assert.match(result.stderr, /файл не найден/);
    const silent = invoke(dir, ['process']);
    assert.equal(silent.status, 0);
    assert.equal(silent.stdout + silent.stderr, '');
  });
});
