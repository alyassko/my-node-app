const fs = require('node:fs/promises');
const path = require('node:path');
const { createReadStream, createWriteStream } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { pipeline } = require('node:stream/promises');

const KIB = 1024;
const MIB = 1024 * KIB;

async function statIfExists(name) {
  try {
    return await fs.stat(name);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function* linesFrom(file, highWaterMark = 64 * KIB) {
  const input = createReadStream(file, { encoding: 'utf8', highWaterMark });
  let tail = '';
  for await (const chunk of input) {
    const text = tail + chunk;
    let start = 0;
    let newline = text.indexOf('\n');
    while (newline !== -1) {
      yield text.slice(start, newline + 1);
      start = newline + 1;
      newline = text.indexOf('\n', start);
    }
    tail = text.slice(start);
  }
  if (tail) yield tail;
}

async function atomicStream(file, source) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await pipeline(source, createWriteStream(temp, { flags: 'wx' }));
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true });
  }
}

// Ссылки пропускаются, чтобы обход не зациклился и не ушёл в другую папку.
async function walk(root, excludeDirectories = new Set()) {
  const files = [];
  const directories = [];

  async function visit(relative) {
    const entries = await fs.readdir(path.join(root, relative), { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    for (const entry of entries) {
      const name = path.join(relative, entry.name);
      if (entry.isDirectory() && !excludeDirectories.has(entry.name.toLowerCase())) {
        directories.push(name);
        await visit(name);
      } else if (entry.isFile()) {
        const file = path.join(root, name);
        const { size } = await fs.stat(file);
        files.push({ name, file, size, ext: path.extname(entry.name).toLowerCase() });
      }
    }
  }

  await visit('');
  return { files, directories };
}

module.exports = { KIB, MIB, path, fs, statIfExists, linesFrom, atomicStream, walk };
