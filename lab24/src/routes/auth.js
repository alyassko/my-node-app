import Router from '@koa/router';
import { login, logout, refresh, register } from '../controllers/authController.js';
import { validationMiddleware } from '../validation.js';

export function authRoutes(auth, schemas) {
  const router = new Router({ prefix: '/api/auth' });
  router.post('/register', validationMiddleware(schemas.register), register(auth));
  router.post('/login', validationMiddleware(schemas.login), login(auth));
  router.post('/refresh', validationMiddleware(schemas.token), refresh(auth));
  router.post('/logout', validationMiddleware(schemas.token), logout(auth));
  return router;
}
