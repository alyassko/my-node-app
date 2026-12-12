import { studentService } from '../services/student.js';

const service = ctx => studentService(ctx.db, ctx.mongoClient);
export const actions = {
  list: async ctx => { ctx.body = await service(ctx).list(ctx.query); },
  stats: async ctx => { ctx.body = await service(ctx).stats(); },
  search: async ctx => { ctx.body = await service(ctx).search(ctx.query.q); },
  batch: async ctx => { ctx.body = await service(ctx).batch(ctx.request.body); ctx.status = 201; },
  find: async ctx => { ctx.body = { data: await service(ctx).find(ctx.params.id) }; },
  create: async ctx => { ctx.body = { data: await service(ctx).create(ctx.request.body) }; ctx.status = 201; },
  update: async ctx => { ctx.body = { data: await service(ctx).update(ctx.params.id, ctx.request.body) }; },
  remove: async ctx => { await service(ctx).remove(ctx.params.id); ctx.status = 204; },
};
