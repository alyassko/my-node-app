/**
 * @openapi
 * components:
 *   schemas:
 *     Registration:
 *       type: object
 *       properties:
 *         name: { type: string }
 *         email: { type: string, format: email }
 *         password: { type: string, minLength: 8 }
 *       required: [name, email, password]
 *     Login:
 *       type: object
 *       properties:
 *         email: { type: string, format: email }
 *         password: { type: string, minLength: 8 }
 *       required: [email, password]
 *     Refresh:
 *       type: object
 *       properties:
 *         refreshToken: { type: string }
 *       required: [refreshToken]
 * /api/auth/register:
 *   post:
 *     summary: Регистрация
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Registration' }
 *     responses:
 *       '201': { description: Учётная запись и токены }
 * /api/auth/login:
 *   post:
 *     summary: Вход
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Login' }
 *     responses:
 *       '200': { description: Токены }
 *       '401': { description: Ошибка входа }
 * /api/auth/refresh:
 *   post:
 *     summary: Обновить пару токенов
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Refresh' }
 *     responses:
 *       '200': { description: Новая пара токенов }
 *       '401': { description: Ошибка обновления }
 * /api/auth/logout:
 *   post:
 *     summary: Отозвать refresh token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Refresh' }
 *     responses:
 *       '204': { description: Токен отозван }
 */

export const register = (auth) => async (ctx) => {
  ctx.body = await auth.register(ctx.state.body);
  ctx.status = 201;
};
export const login = (auth) => async (ctx) => {
  ctx.body = await auth.login(ctx.state.body);
};
export const refresh = (auth) => async (ctx) => {
  ctx.body = await auth.refresh(ctx.state.body.refreshToken);
};
export const logout = (auth) => async (ctx) => {
  await auth.logout(ctx.state.body.refreshToken);
  ctx.status = 204;
};
