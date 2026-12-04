import http from 'node:http';
import https from 'node:https';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { WebSocket, WebSocketServer } from 'ws';
import { createApp } from './app.js';

export async function createServer({ db, config, log }) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const notify = (action, id) => {
    const data = JSON.stringify({ event: `user:${action}`, id: String(id) });
    for (const socket of sockets.clients) {
      if (socket.readyState === WebSocket.OPEN) socket.send(data);
    }
  };
  const app = createApp({ db, config, notify, log });
  let server;
  if (config.cert && config.key) {
    const [cert, key] = await Promise.all([readFile(config.cert), readFile(config.key)]);
    server = https.createServer({ cert, key }, app.callback());
  } else {
    if (config.production && !config.trustProxy) {
      throw new Error('В production нужны TLS_CERT и TLS_KEY или HTTPS-прокси с TRUST_PROXY=true.');
    }
    server = http.createServer(app.callback());
  }

  server.on('upgrade', (request, socket, head) => {
    const origin = request.headers.origin;
    const sameOrigin = origin === `http://${request.headers.host}` || origin === `https://${request.headers.host}`;
    if (request.url !== '/ws' || (origin && !sameOrigin && !config.allowedOrigins.includes(origin))) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    if (sockets.clients.size >= 100) {
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(request, socket, head, (client) => {
      client.on('error', (err) => log?.warn({ err }, 'Ошибка WebSocket'));
      sockets.emit('connection', client, request);
    });
  });
  server.listen(config.port, config.host);
  await once(server, 'listening');

  async function close() {
    for (const client of sockets.clients) client.terminate();
    const done = once(server, 'close');
    server.close();
    sockets.close();
    await done;
  }

  return { server, close };
}
