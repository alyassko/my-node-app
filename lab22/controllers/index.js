import { addGroup, findGroup, getGroups } from '../models/group.js';
import { asInt, invalid, StudentDAO } from '../models/student.js';
import { batchCreate } from '../services/students.js';

const student = ctx => new StudentDAO(ctx.db);
function found(value) {
  if (!value) throw invalid('Запись не найдена', 404);
  return value;
}

export const actions = {
  list: async ctx => { ctx.body = await student(ctx).findAll(ctx.query); },
  stats: async ctx => { ctx.body = await student(ctx).getStats(); },
  find: async ctx => { ctx.body = { data: found(await student(ctx).findById(ctx.params.id)) }; },
  create: async ctx => {
    ctx.body = { data: await student(ctx).create(ctx.request.body) };
    ctx.status = 201;
  },
  update: async ctx => { ctx.body = { data: found(await student(ctx).update(ctx.params.id, ctx.request.body)) }; },
  remove: async ctx => { found(await student(ctx).delete(ctx.params.id)); ctx.status = 204; },
  batch: async ctx => { ctx.body = await batchCreate(ctx.db, ctx.request.body); ctx.status = 201; },
  groups: async ctx => { ctx.body = { data: await getGroups(ctx.db) }; },
  addGroup: async ctx => { ctx.body = { data: await addGroup(ctx.db, ctx.request.body) }; ctx.status = 201; },
  groupStudents: async ctx => {
    const group = found(await findGroup(ctx.db, asInt(ctx.params.id, 1, 2147483647, 'id')));
    ctx.body = await student(ctx).findAll({ ...ctx.query, group_name: group.group_name });
  },
};
