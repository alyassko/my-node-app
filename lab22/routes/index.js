import Router from '@koa/router';
import { actions } from '../controllers/index.js';

export function makeRouter(cache, metrics) {
  const router = new Router({ prefix: '/api' });
  router.get('/students', actions.list);
  router.get('/students/stats', actions.stats);
  router.post('/students/batch', actions.batch);
  router.get('/students/:id', actions.find);
  router.post('/students', actions.create);
  router.put('/students/:id', actions.update);
  router.delete('/students/:id', actions.remove);
  router.get('/groups', actions.groups);
  router.post('/groups', actions.addGroup);
  router.get('/groups/:id/students', actions.groupStudents);
  router.get('/cache/stats', ctx => { ctx.body = cache.stats(); });
  router.get('/metrics', ctx => { ctx.body = { ...metrics(), cacheHitRate: cache.stats().cacheHitRate }; });
  return router;
}
