import { describe, expect, jest, test } from '@jest/globals';
import { UserService, csvValue, mayEdit, publicUser } from '../src/services/userService.js';
import { limitRequests } from '../src/middleware.js';
import { readConfig } from '../src/config.js';
import { schemas, validate } from '../src/validation.js';

describe('сервисы и проверка данных', () => {
  test('CSV экранирует кавычки, пустые значения и начало формулы', () => {
    expect(csvValue(null)).toBe('""');
    expect(csvValue('Иван "Ваня"')).toBe('"Иван ""Ваня"""');
    expect(csvValue('=1+1')).toBe('"\'=1+1"');
  });

  test('приватные поля и проверка владельца', () => {
    const original = { owner_id: 1, deleted_at: null, id: 2 };
    expect(publicUser(original)).toEqual({ id: 2 });
    expect(mayEdit(original, { role: 'admin', userId: '3' })).toBe(true);
    expect(mayEdit(original, { role: 'user', userId: '1' })).toBe(true);
    expect(mayEdit(original, { role: 'user', userId: '3' })).toBe(false);
  });

  test('сервис возвращает 404 для отсутствующего профиля', async () => {
    const db = { collection: () => ({ findOne: jest.fn(async () => null) }) };
    const service = new UserService(db, {}, {});
    await expect(service.findById('111111111111111111111111')).rejects.toMatchObject({ status: 404 });
  });

  test('номер группы 478 и формат из методички', () => {
    const schema = schemas('478').list;
    expect(validate(schema, { group_name: '478' })).toEqual({ group_name: '478', page: 1, limit: 10 });
    expect(validate(schema, { group_name: 'ББМО-01-23' }).group_name).toBe('ББМО-01-23');
    expect(() => validate(schema, { fake: 'value' })).toThrow('Validation failed');
    expect(() => readConfig({ JWT_SECRET: 'short' })).toThrow('JWT_SECRET');
  });

  test('лимит рассчитан отдельно по каждому IP и сбрасывается в следующую минуту', async () => {
    let now = 5000;
    const next = jest.fn(async () => {});
    const limit = limitRequests(1, () => now);
    const context = (ip) => ({ ip, set: jest.fn() });
    await limit(context('127.0.0.1'), next);
    await expect(limit(context('127.0.0.1'), next)).rejects.toMatchObject({ status: 429 });
    await limit(context('127.0.0.2'), next);
    now = 65000;
    await limit(context('127.0.0.1'), next);
    expect(next).toHaveBeenCalledTimes(3);
  });
});
