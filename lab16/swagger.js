const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');
const { genres } = require('./books');

const ref = (name) => ({ $ref: '#/components/schemas/' + name });
const list = (schema) => ({ type: 'array', items: schema });
const string = { type: 'string' };
const integer = { type: 'integer' };
const bookFields = {
  title: { ...string, example: 'Мастер и Маргарита' },
  author: { ...string, example: 'Михаил Булгаков' },
  year: { ...integer, example: 1967 },
  genre: { ...string, enum: genres, example: 'роман' },
  isbn: { ...string, pattern: '^\\d{13}$', example: '9780141180144' },
  available: { type: 'boolean', default: true },
};
const param = (name, schema = string, required = false, location = 'query') => ({ name, in: location, required, schema });
const id = param('id', integer, true, 'path');
const json = (schema) => ({ 'application/json': { schema } });
const html = (schema) => ({ 'text/html': { schema } });
const body = (schema) => ({ required: true, content: json(schema) });
const response = (description, content) => ({ description, ...(content ? { content } : {}) });

function operation(summary, { auth = false, admin = false, parameters = [], requestBody, status = 200, schema = { type: 'object' }, content, errors = [] } = {}) {
  const statusText = { 200: 'Успешный запрос', 201: 'Запись создана', 400: 'Ошибка в данных', 401: 'Нужен действующий JWT', 403: 'Недостаточно прав', 404: 'Запись не найдена', 409: 'Запись уже существует', 429: 'Превышен лимит запросов', 500: 'Проверочная ошибка' };
  const responses = { [status]: response(statusText[status], content ?? json(schema)) };
  for (const code of new Set([...(auth ? [401] : []), ...(admin ? [403] : []), ...errors, 429])) {
    responses[code] = response(statusText[code], json(ref('Error')));
  }
  return {
    summary, ...(admin ? { description: 'Требуется роль администратора.' } : {}),
    parameters, ...(requestBody ? { requestBody } : {}),
    responses, ...(auth ? { security: [{ bearerAuth: [] }] } : {}),
  };
}
const secured = (summary, options) => operation(summary, { auth: true, ...options });
function exampleError(summary) {
  const item = operation(summary, { errors: [500] });
  delete item.responses[200];
  return item;
}
const paths = {
  '/': { get: operation('Главная страница', { content: html(string) }) },
  '/about': { get: operation('О разработчике', { content: html(string) }) },
  '/contacts': { get: operation('Контакты', { content: html(string) }) },
  '/error': { get: exampleError('Синхронная ошибка') },
  '/async-error': { get: exampleError('Асинхронная ошибка') },
  '/api-docs/': { get: operation('Интерактивная справка Swagger', { content: html(string) }) },
  '/auth/register': { post: operation('Регистрация читателя', { requestBody: body(ref('Registration')), status: 201, errors: [400, 409] }) },
  '/auth/login': { post: operation('Получить JWT', { requestBody: body(ref('Credentials')), schema: { type: 'object', properties: { token: string } }, errors: [400, 401] }) },
  '/api/admin': { get: secured('Сведения для администратора', { admin: true }) },
  '/api/books': {
    get: secured('Список и фильтрация книг', { parameters: [
      param('author'), param('year', integer), param('yearFrom', integer), param('yearTo', integer), param('search'),
      param('page', integer), param('limit', integer), param('sort', { ...string, enum: ['title', '-title', 'author', '-author', 'year', '-year'] }),
    ], schema: list(ref('Book')), errors: [400] }),
    post: secured('Добавить книгу', { admin: true, status: 201, requestBody: body(ref('NewBook')), schema: ref('Book'), errors: [400, 409] }),
  },
  '/api/books/search': { get: secured('Книги по автору', { parameters: [param('author', string, true)], schema: list(ref('Book')), errors: [400] }) },
  '/api/books/stats': { get: secured('Статистика по каталогу') },
  '/api/books/available': { get: secured('Книги в наличии', { schema: list(ref('Book')) }) },
  '/api/books/recommendations': { get: secured('Рекомендации по жанру', { parameters: [param('genre', bookFields.genre, true), param('limit', integer)], schema: list(ref('Book')), errors: [400] }) },
  '/api/books/export': { get: secured('Экспорт каталога', { parameters: [param('format', { ...string, enum: ['json', 'csv'] })],
    content: { ...json(list(ref('Book'))), 'text/csv': { schema: string } }, errors: [400] }) },
  '/api/books/import': { post: secured('Импорт CSV', { admin: true, status: 201, errors: [400, 409], requestBody: {
    required: true,
    content: { 'multipart/form-data': { schema: { type: 'object', properties: { file: { ...string, format: 'binary' } }, required: ['file'] } },
      'text/csv': { schema: string } },
  } }) },
  '/api/books/{id}': {
    get: secured('Книга и отзывы', { parameters: [id], schema: ref('Book'), errors: [400, 404] }),
    put: secured('Изменить книгу', { parameters: [id], requestBody: body(ref('BookUpdate')), schema: ref('Book'), errors: [400, 403, 404, 409] }),
    delete: secured('Удалить книгу', { admin: true, parameters: [id], errors: [400, 404] }),
  },
  '/api/books/{id}/reviews': { post: secured('Оставить отзыв', { parameters: [id], requestBody: body(ref('Review')), status: 201, errors: [400, 404] }) },
};
const credentials = { email: { ...string, format: 'email' }, password: { ...string, minLength: 8 } };
const definition = {
  openapi: '3.0.3',
  info: { title: 'Библиотека', version: '1.0.0', description: 'Лабораторная работа №16. Голубович Алиса.' },
  servers: [{ url: '/' }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Book: { type: 'object', properties: { id: integer, ...bookFields, reviews: list({ type: 'object' }) } },
      NewBook: { type: 'object', required: ['title', 'author', 'year'], properties: bookFields },
      BookUpdate: { type: 'object', minProperties: 1, properties: bookFields },
      Credentials: { type: 'object', required: ['email', 'password'], properties: credentials },
      Registration: { type: 'object', required: ['email', 'password', 'name'], properties: { ...credentials, name: string } },
      Review: { type: 'object', required: ['text', 'rating'], properties: { text: string, rating: { ...integer, minimum: 1, maximum: 5 } } },
      Error: { type: 'object', properties: { error: string, status: integer } },
    },
  },
  paths,
};

function installDocs(app) {
  const specification = swaggerJsdoc({ definition, apis: [] });
  app.get('/api-docs/openapi.json', (_req, res) => res.json(specification));
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(specification));
}

module.exports = { installDocs };
