import { ObjectId } from 'mongodb';

const groupPattern = /^ББМО-\d{2}-\d{2}$/;
export const invalid = (message, status = 400) => Object.assign(new Error(message), { status });

export function asInt(value, min, max, field) {
  if (!['number', 'string'].includes(typeof value) || !/^\d+$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value)) || Number(value) < min || Number(value) > max) {
    throw invalid(field + ' должно быть целым числом от ' + min + ' до ' + max);
  }
  return Number(value);
}

export function groupName(value) {
  if (typeof value !== 'string' || !groupPattern.test(value)) throw invalid('group_name должен иметь формат ББМО-XX-XX');
  return value;
}

export function grade(value) {
  if (!['string', 'number'].includes(typeof value) || !/^\d+(\.\d+)?$/.test(String(value)) ||
      Number(value) > 5) throw invalid('grade должен быть числом от 0 до 5');
  return Number(value);
}

export function searchTerm(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 100) throw invalid('Введите часть имени');
  return value.trim();
}

export function studentId(id) {
  if (id instanceof ObjectId) return id;
  if (typeof id !== 'string' || !/^[a-f\d]{24}$/i.test(id)) throw invalid('Запись не найдена', 404);
  return new ObjectId(id);
}

export function studentData(data, partial = false) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw invalid('Передайте данные студента');
  const result = {};
  if (!partial || Object.hasOwn(data, 'name')) {
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    if (name.length < 2 || name.length > 100) throw invalid('name должен содержать от 2 до 100 символов');
    result.name = name;
  }
  if (!partial || Object.hasOwn(data, 'group_name')) result.group_name = groupName(data.group_name);
  if (!partial || Object.hasOwn(data, 'course')) result.course = asInt(data.course, 1, 4, 'course');
  if (!partial || Object.hasOwn(data, 'grade')) result.grade = data.grade == null ? null : grade(data.grade);
  if (Object.hasOwn(data, 'email')) {
    if (typeof data.email !== 'string' || data.email.length > 254 || !/^\S+@\S+\.\S+$/.test(data.email)) throw invalid('Некорректный email');
    result.email = data.email.trim().toLowerCase();
  }
  if (partial && !Object.keys(result).length) throw invalid('Нужны поля для обновления');
  return result;
}

export const validator = {
  $jsonSchema: {
    bsonType: 'object', required: ['name', 'group_name', 'course', 'grade', 'created_at'],
    properties: {
      name: { bsonType: 'string', minLength: 2, maxLength: 100 },
      group_name: { bsonType: 'string', pattern: groupPattern.source },
      course: { bsonType: 'int', minimum: 1, maximum: 4 },
      grade: { bsonType: ['int', 'double', 'decimal', 'null'], minimum: 0, maximum: 5 },
      email: { bsonType: 'string' },
      created_at: { bsonType: 'date' },
    },
  },
};

export async function ensureCollection(db) {
  try {
    await db.createCollection('students', { validator });
  } catch (error) {
    if (error.codeName !== 'NamespaceExists') throw error;
    await db.command({ collMod: 'students', validator });
  }
  const collection = db.collection('students');
  await collection.createIndex({ group_name: 1 });
  await collection.createIndex({ group_name: 1, grade: -1 });
  await collection.createIndex({ email: 1 }, { unique: true, sparse: true });
  await collection.createIndex({ name: 'text' }, { default_language: 'russian' });
  return collection;
}
