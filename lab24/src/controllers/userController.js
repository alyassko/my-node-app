import { Readable } from 'node:stream';
import { ObjectId } from 'mongodb';
import { User } from '../models/user.js';
import { csvValue, mayEdit, publicUser } from '../services/userService.js';
import { HttpError } from '../validation.js';

/**
 * @openapi
 * components:
 *   securitySchemes:
 *     bearerAuth:
 *       type: http
 *       scheme: bearer
 *       bearerFormat: JWT
 *   schemas:
 *     Profile:
 *       type: object
 *       required: [name, email, group_name, age]
 *       properties:
 *         name: { type: string, example: Голубович Алиса }
 *         email: { type: string, example: alice@example.com }
 *         group_name: { type: string, example: '478' }
 *         age: { type: integer, example: 19 }
 *         course: { type: integer, example: 2 }
 * /api/users:
 *   get:
 *     summary: Список профилей
 *     parameters:
 *       - { name: page, in: query, schema: { type: integer, default: 1 } }
 *       - { name: limit, in: query, schema: { type: integer, default: 10 } }
 *       - { name: group_name, in: query, schema: { type: string } }
 *       - { name: course, in: query, schema: { type: integer } }
 *       - { name: age_min, in: query, schema: { type: integer } }
 *       - { name: age_max, in: query, schema: { type: integer } }
 *       - { name: sort, in: query, schema: { type: string } }
 *       - { name: search, in: query, schema: { type: string } }
 *     responses:
 *       '200': { description: Профили и метаданные пагинации }
 *       '400': { description: Ошибка в параметрах }
 *   post:
 *     summary: Создать профиль
 *     security: [ { bearerAuth: [] } ]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Profile' }
 *     responses:
 *       '201': { description: Профиль создан }
 *       '401': { description: Требуется вход }
 *       '409': { description: Адрес уже занят }
 * /api/users/{id}:
 *   parameters:
 *     - { name: id, in: path, required: true, schema: { type: string } }
 *   get:
 *     summary: Получить профиль
 *     responses:
 *       '200': { description: Профиль }
 *       '404': { description: Профиль отсутствует }
 *   put:
 *     summary: Обновить профиль
 *     security: [ { bearerAuth: [] } ]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Profile' }
 *     responses:
 *       '200': { description: Профиль обновлён }
 *       '403': { description: Требуется роль администратора или владельца }
 *   delete:
 *     summary: Скрыть профиль
 *     security: [ { bearerAuth: [] } ]
 *     responses:
 *       '204': { description: Профиль скрыт }
 *       '403': { description: Требуется роль администратора или владельца }
 * /api/users/search:
 *   get:
 *     summary: Поиск по имени или адресу
 *     parameters:
 *       - { name: q, in: query, required: true, schema: { type: string } }
 *     responses:
 *       '200': { description: Результаты поиска }
 * /api/users/stats:
 *   get:
 *     summary: Статистика по профилям
 *     responses:
 *       '200': { description: Количество, средний возраст, итоги по группам и курсам }
 * /api/users/export:
 *   get:
 *     summary: Скачать список профилей
 *     parameters:
 *       - { name: format, in: query, schema: { type: string, enum: [csv, json] } }
 *     responses:
 *       '200': { description: Файл с данными }
 * /api/users/import:
 *   post:
 *     summary: Импорт профилей из JSON
 *     security: [ { bearerAuth: [] } ]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: array
 *             items: { $ref: '#/components/schemas/Profile' }
 *     responses:
 *       '201': { description: Все профили добавлены }
 *       '207': { description: Часть профилей не добавлена }
 */

export const list = async (ctx) => {
  ctx.body = await User.findAll(ctx.db, ctx.state.query);
};

export const getOne = (service) => async (ctx) => {
  ctx.body = { data: publicUser(await service.findById(ctx.state.params.id)) };
};

export const create = (service, notify) => async (ctx) => {
  const data = await service.create(ctx.state.body, ctx.user);
  notify('created', data._id);
  ctx.status = 201;
  ctx.body = { data };
};

export const update = (service, notify) => async (ctx) => {
  const data = await service.update(ctx.state.params.id, ctx.state.body, ctx.user);
  notify('updated', data._id);
  ctx.body = { data };
};

export const remove = (service, notify) => async (ctx) => {
  const { id } = ctx.state.params;
  await service.remove(id, ctx.user);
  notify('deleted', id);
  ctx.status = 204;
};

export const statistics = async (ctx) => {
  ctx.body = await User.stats(ctx.db);
};

export const search = async (ctx) => {
  const result = await User.findAll(ctx.db, { search: ctx.state.query.q, limit: 100 });
  ctx.body = { found: result.pagination.total, data: result.data };
};

async function* exportContent(cursor, format) {
  const columns = ['_id', 'name', 'email', 'group_name', 'age', 'course', 'created_at'];
  try {
    if (format === 'csv') {
      yield '\ufeff' + columns.join(',') + '\r\n';
      for await (const row of cursor) {
        yield columns.map((key) => csvValue(row[key] instanceof Date ? row[key].toISOString() : row[key])).join(',') + '\r\n';
      }
    } else {
      yield '[';
      let separator = '';
      for await (const row of cursor) {
        yield separator + JSON.stringify(row);
        separator = ',';
      }
      yield ']\n';
    }
  } finally {
    await cursor.close();
  }
}

export const exportProfiles = (ctx) => {
  const { format } = ctx.state.query;
  ctx.attachment(`users.${format}`);
  ctx.type = format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8';
  ctx.body = Readable.from(exportContent(User.exportRows(ctx.db), format));
};

export const importProfiles = (service, notify) => async (ctx) => {
  const data = [];
  const errors = [];
  for (const [index, profile] of ctx.state.body.entries()) {
    try {
      const created = await service.create(profile, ctx.user);
      notify('created', created._id);
      data.push(created);
    } catch (error) {
      const duplicate = error.code === 11000 || error.status === 409;
      if (!duplicate) throw error;
      errors.push({ index, error: 'Email already exists' });
    }
  }
  ctx.status = errors.length ? 207 : 201;
  ctx.body = { data, errors };
};

function isImage({ buffer, mimetype }) {
  if (mimetype === 'image/png') {
    return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (mimetype === 'image/jpeg') return buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  return mimetype === 'image/webp' && buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP';
}

export const putAvatar = (service) => async (ctx) => {
  const { id } = ctx.state.params;
  const profile = await service.findById(id);
  if (!mayEdit(profile, ctx.user)) throw new HttpError(403, 'Forbidden');
  const file = ctx.file;
  if (!file || !isImage(file)) throw new HttpError(400, 'Нужен файл PNG, JPEG или WebP.');
  const key = new ObjectId(id);
  await ctx.db.collection('avatars').replaceOne(
    { _id: key }, { _id: key, type: file.mimetype, bytes: file.buffer }, { upsert: true },
  );
  ctx.body = { data: { url: `/api/users/${id}/avatar` } };
};

export const getAvatar = (service) => async (ctx) => {
  const { id } = ctx.state.params;
  await service.findById(id);
  const avatar = await ctx.db.collection('avatars').findOne({ _id: new ObjectId(id) });
  if (!avatar) throw new HttpError(404, 'Avatar not found');
  ctx.type = avatar.type;
  ctx.body = Buffer.from(avatar.bytes.buffer);
};
