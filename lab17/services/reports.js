import { readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';

export const types = ['html', 'pdf', 'json', 'csv'];
export const group = process.env.LAB_GROUP || '478';

function htmlEscape(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function csvRow(values) {
  return values.map((value) => '"' + String(value).replaceAll('"', '""') + '"').join(',');
}

function pdf(rows) {
  const safe = (value) => String(value).replace(/[^ -~]/g, '?').replace(/[\\()]/g, '\\$&');
  const stream = 'BT /F1 12 Tf 45 790 Td 18 TL ' + rows.map((line, i) => (i ? 'T* ' : '') + '(' + safe(line) + ') Tj').join(' ') + ' ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + Buffer.byteLength(stream) + ' >>\nstream\n' + stream + '\nendstream',
  ];
  let result = '%PDF-1.4\n';
  const offsets = [];
  for (const [i, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(result));
    result += (i + 1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  const xref = Buffer.byteLength(result);
  result += 'xref\n0 6\n0000000000 65535 f \n' + offsets.map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n').join('');
  result += 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(result);
}

export function render(data, type) {
  const values = Object.entries(data);
  switch (type) {
    case 'json': return JSON.stringify(data, null, 2) + '\n';
    case 'csv': return csvRow(values.map(([key]) => key)) + '\n' + csvRow(values.map(([, value]) => value)) + '\n';
    case 'html': return '<!doctype html><html lang="ru"><meta charset="utf-8"><title>Отчёт</title><h1>Отчёт</h1><dl>' + values.map(([key, value]) => '<dt>' + htmlEscape(key) + '</dt><dd>' + htmlEscape(value) + '</dd>').join('') + '</dl></html>\n';
    case 'pdf': return pdf(['Laboratory work 17', ...values.map(([key, value]) => key + ': ' + value)]);
    default: throw new Error('Недопустимый тип отчёта "' + type + '". Допустимо: ' + types.join(', '));
  }
}

export async function generate(options) {
  const { type, output = './output.' + type, force, dryRun } = options;
  if (!types.includes(type)) render({}, type);
  if (!dryRun) {
    const data = { student: type === 'pdf' ? 'Alisa Golubovich' : 'Голубович Алиса', group, lab: 17, date: new Date().toISOString().slice(0, 10) };
    await save(output, render(data, type), force);
  }
  return output;
}

async function save(output, value, force) {
  try { await writeFile(output, value, { flag: force ? 'w' : 'wx' }); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error('Файл уже есть: ' + output + '. Для перезаписи добавьте --force.', { cause: error });
    throw error;
  }
}

export async function convert(input, { type, output = './converted.' + type, force, dryRun }) {
  if (!types.includes(type)) render({}, type);
  if (extname(input).toLowerCase() !== '.json') throw new Error('Для преобразования укажите JSON-файл');
  const sample = JSON.parse(await readFile(input, 'utf8'));
  if (!sample || typeof sample !== 'object' || Array.isArray(sample)) throw new Error('Ожидается объект в JSON');
  if (!dryRun) await save(output, render(sample, type), force);
  return output;
}
