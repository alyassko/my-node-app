const { createHash } = require('node:crypto');

const firstNames = [
  'Александр', 'Алексей', 'Андрей', 'Анна', 'Валерия',
  'Даниил', 'Екатерина', 'Елена', 'Иван', 'Мария',
  'Михаил', 'Никита', 'Ольга', 'Софья', 'Татьяна',
];
const surnames = [
  'Белов', 'Волков', 'Громов', 'Иванов', 'Ковалёв', 'Морозов',
  'Орлов', 'Петров', 'Романов', 'Соколов', 'Фёдоров', 'Шубин',
];

function makeStudents(group) {
  const seed = createHash('sha256').update(group).digest().readUInt32LE();
  const offset = seed % (firstNames.length * surnames.length);
  return Array.from({ length: 50 }, (_, index) => {
    const choice = (offset + index * 17) % (firstNames.length * surnames.length);
    const first = firstNames[choice % firstNames.length];
    const surname = surnames[Math.floor(choice / firstNames.length)];
    const female = ['Анна', 'Валерия', 'Екатерина', 'Елена', 'Мария', 'Ольга', 'Софья', 'Татьяна'].includes(first);
    return {
      id: index + 1,
      name: `${first} ${surname}${female ? 'а' : ''}`,
      group: index % 3 === 0 ? 'ББМО-02-23' : index % 3 === 1 ? group : 'ББМО-03-23',
      course: ((seed + index) % 4) + 1,
    };
  });
}

function listStudents(ctx, students) {
  const { group, search, sort, limit = '10', offset = '0' } = ctx.query;
  const validString = (value) => value === undefined || (typeof value === 'string' && value.trim().length > 0);
  ctx.assert(validString(group) && validString(search), 400, 'group и search должны быть строками');
  ctx.assert(sort === undefined || ['name', '-name', 'course'].includes(sort), 400, 'Некорректная сортировка');
  const toInteger = (value) => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  const pageSize = toInteger(limit);
  const skip = toInteger(offset);
  ctx.assert(Number.isSafeInteger(pageSize) && pageSize >= 1 && pageSize <= 100, 400, 'limit должен быть от 1 до 100');
  ctx.assert(Number.isSafeInteger(skip) && skip >= 0, 400, 'offset должен быть неотрицательным целым');
  const needle = search?.trim().toLocaleLowerCase('ru-RU');
  const data = [...students.values()].filter((student) => {
    return (!group || student.group === group.trim()) &&
      (!needle || student.name.toLocaleLowerCase('ru-RU').includes(needle));
  });
  if (sort === 'course') data.sort((left, right) => left.course - right.course || left.id - right.id);
  if (sort === 'name' || sort === '-name') {
    const direction = sort === 'name' ? 1 : -1;
    data.sort((left, right) => direction * left.name.localeCompare(right.name, 'ru-RU') || left.id - right.id);
  }
  ctx.body = { total: data.length, limit: pageSize, offset: skip, data: data.slice(skip, skip + pageSize) };
}

module.exports = { makeStudents, listStudents };
