import Router from '@koa/router';
import multer from '@koa/multer';
import { authMiddleware, requireRole } from '../services/auth.js';
import { HttpError, validate, validationMiddleware } from '../validation.js';
import * as users from '../controllers/userController.js';

export function userRoutes({ service, auth, schemas, notify }) {
  const router = new Router({ prefix: '/api' });
  const check = authMiddleware(auth);
  const parseQuery = (schema) => validationMiddleware(schema, 'query');
  const id = async (ctx, next) => {
    try {
      ctx.state.params = validate(schemas.id, ctx.params);
    } catch {
      throw new HttpError(404, 'User not found');
    }
    await next();
  };
  const body = validationMiddleware(schemas.user);
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 1024 * 1024, files: 1, fields: 0 } });

  router.get('/users', parseQuery(schemas.list), users.list);
  router.get('/users/search', parseQuery(schemas.search), users.search);
  router.get('/users/stats', users.statistics);
  router.get('/users/export', parseQuery(schemas.export), users.exportProfiles);
  router.get('/admin/users', check, requireRole('admin'), parseQuery(schemas.list), users.list);
  router.post('/users/import', check, requireRole('admin', 'moderator'), validationMiddleware(schemas.batch), users.importProfiles(service, notify));
  router.post('/users', check, body, users.create(service, notify));
  router.get('/users/:id', id, users.getOne(service));
  router.put('/users/:id', check, id, body, users.update(service, notify));
  router.delete('/users/:id', check, id, users.remove(service, notify));
  router.get('/users/:id/avatar', id, users.getAvatar(service));
  router.post('/users/:id/avatar', check, id, upload.single('avatar'), users.putAvatar(service));
  return router;
}
