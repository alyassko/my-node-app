import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerDist from 'swagger-ui-dist';

const assetsDir = swaggerDist.getAbsoluteFSPath();
const controllerFiles = fileURLToPath(new URL('./controllers/*.js', import.meta.url)).split(path.sep).join('/');
const spec = swaggerJsdoc({
  failOnErrors: true,
  definition: {
    openapi: '3.0.3',
    info: { title: 'Пользователи группы', version: '1.0.0' },
  },
  apis: [controllerFiles],
});

export function documentation(router) {
  router.get('/openapi.json', (ctx) => { ctx.body = spec; });
  router.redirect('/api-docs', '/api-docs/');
  router.get('/api-docs/', (ctx) => {
    ctx.type = 'html';
    ctx.body = `<!doctype html>
<html lang="ru">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Пользователи группы</title><link rel="stylesheet" href="/swagger-assets/swagger-ui.css"></head>
<body><div id="swagger-ui"></div>
<script src="/swagger-assets/swagger-ui-bundle.js"></script>
<script src="/swagger-assets/init.js"></script>
</body></html>`;
  });
  router.get('/swagger-assets/swagger-ui.css', (ctx) => {
    ctx.type = 'css';
    ctx.body = createReadStream(path.join(assetsDir, 'swagger-ui.css'));
  });
  router.get('/swagger-assets/swagger-ui-bundle.js', (ctx) => {
    ctx.type = 'js';
    ctx.body = createReadStream(path.join(assetsDir, 'swagger-ui-bundle.js'));
  });
  router.get('/swagger-assets/init.js', (ctx) => {
    ctx.type = 'js';
    ctx.body = "window.addEventListener('DOMContentLoaded', () => SwaggerUIBundle({ url: '/openapi.json', dom_id: '#swagger-ui', validatorUrl: null }));";
  });
}
