import Router from '@koa/router';
import { actions } from '../controllers/student.js';

export function makeRouter(cache, stats) {
  const router = new Router({ prefix: '/api' });
  router.get('/students', actions.list);
  router.get('/students/stats', actions.stats);
  router.get('/students/search', actions.search);
  router.post('/students/batch', actions.batch);
  router.get('/students/:id', actions.find);
  router.post('/students', actions.create);
  router.put('/students/:id', actions.update);
  router.delete('/students/:id', actions.remove);
  router.get('/metrics', ctx => { ctx.body = { ...stats.stats(), cache: cache.stats() }; });
  return router;
}
