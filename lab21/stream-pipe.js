const { createReadStream, createWriteStream } = require('node:fs');
const { mkdir, readFile, rm } = require('node:fs/promises');
const path = require('node:path');
const { Transform, pipeline } = require('node:stream');
const { finished } = require('node:stream/promises');
const { once } = require('node:events');
const { StringDecoder } = require('node:string_decoder');

const outputDir = path.join(__dirname, 'results');
const input = path.join(__dirname, 'input.txt');

function lineTransform(convert) {
  const decoder = new StringDecoder('utf8');
  let remainder = '';
  return new Transform({
    transform(chunk, encoding, callback) {
      const lines = (remainder + decoder.write(chunk)).split(/\r?\n/);
      remainder = lines.pop();
      for (const line of lines) this.push(`${convert(line)}\n`);
      callback();
    },
    flush(callback) {
      const last = remainder + decoder.end();
      if (last) this.push(convert(last));
      callback();
    },
  });
}

function runPipeline(source, target) {
  return new Promise((resolve, reject) => pipeline(source, target, error => error ? reject(error) : resolve()));
}

async function reportCopy(label, destination) {
  const [original, copy] = await Promise.all([readFile(input), readFile(destination)]);
  if (!copy.equals(original)) throw new Error('Копия отличается от оригинала');
  console.log(`${label}: содержимое совпало, ${copy.length} байт (${path.basename(destination)})`);
}

async function main() {
  await mkdir(outputDir, { recursive: true });
  const pipeCopy = path.join(outputDir, 'output-pipe.txt');
  const copySource = createReadStream(input);
  const copyTarget = createWriteStream(pipeCopy);
  copySource.once('error', error => copyTarget.destroy(error));
  copySource.pipe(copyTarget);
  await finished(copyTarget);
  await reportCopy('pipe()', pipeCopy);

  const missing = path.join(outputDir, 'missing.txt');
  const pipeError = path.join(outputDir, 'pipe-error.tmp');
  const brokenSource = createReadStream(missing);
  const openTarget = createWriteStream(pipeError);
  const expectedError = new Promise(resolve => brokenSource.once('error', resolve));
  const openFinished = finished(openTarget).catch(error => {
    if (error.code !== 'ERR_STREAM_PREMATURE_CLOSE') throw error;
  });
  brokenSource.pipe(openTarget);
  const error = await expectedError;
  if (error.code !== 'ENOENT') throw error;
  console.log(`pipe(): ${error.code}, целевой поток закрыт: ${openTarget.destroyed}`);
  openTarget.destroy();
  await openFinished;
  await rm(pipeError, { force: true });

  const pipelineCopy = path.join(outputDir, 'output-pipeline.txt');
  await runPipeline(createReadStream(input), createWriteStream(pipelineCopy));
  await reportCopy('pipeline()', pipelineCopy);

  const pipelineError = path.join(outputDir, 'pipeline-error.tmp');
  const failedSource = createReadStream(missing);
  const closedTarget = createWriteStream(pipelineError);
  try {
    await runPipeline(failedSource, closedTarget);
    throw new Error('Ожидалась ошибка ENOENT');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (!closedTarget.closed) await once(closedTarget, 'close');
    console.log(`pipeline(): ${error.code}, источник закрыт: ${failedSource.closed}, приёмник закрыт: ${closedTarget.closed}`);
  } finally {
    await rm(pipelineError, { force: true });
  }

  const chainOutput = path.join(outputDir, 'output-chain.txt');
  const source = createReadStream(input, { highWaterMark: 12 });
  const uppercase = lineTransform(value => value.toUpperCase());
  const reverse = lineTransform(value => Array.from(value).reverse().join(''));
  const destination = createWriteStream(chainOutput);
  const chain = [source, uppercase, reverse, destination];
  for (const stream of chain) {
    stream.once('error', error => {
      for (const member of chain) member.destroy(error);
    });
  }
  source.pipe(uppercase).pipe(reverse).pipe(destination);
  await finished(destination);
  console.log('Цепочка: input.txt → верхний регистр → обратный порядок символов');
  console.log((await readFile(chainOutput, 'utf8')).trimEnd());
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
