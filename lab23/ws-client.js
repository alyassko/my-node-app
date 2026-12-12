import { existsSync } from 'node:fs';
import { WebSocket } from 'ws';

if (existsSync('.env')) process.loadEnvFile('.env');
const ws = new WebSocket(process.argv[2] || 'ws://127.0.0.1:' + (process.env.WS_PORT || 3001));
ws.on('open', () => console.log('Подключено, жду изменений'));
ws.on('message', data => console.log('[WS]', JSON.parse(data)));
ws.on('error', error => { console.error(error.message); process.exitCode = 1; });
process.once('SIGINT', () => ws.close());
