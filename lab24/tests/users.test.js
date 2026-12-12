import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { ObjectId } from 'mongodb';
import request from 'supertest';
import WebSocket from 'ws';
import { afterAll, beforeAll, expect, jest, test } from '@jest/globals';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config.js';
import { connectDb } from '../src/db.js';
import { createServer } from '../src/server.js';

jest.setTimeout(120000);

let memory;
let db;
let client;
let agent;
let config;
let owner;
let ownerToken;
let strangerToken;
let adminToken;
let profileId;
const account = { name: 'Голубович Алиса', email: 'alice@example.com', password: 'Lab-example-123' };
const profile = { name: 'Голубович Алиса', email: 'student@example.com', group_name: '478', age: 19, course: 2 };

const bearer = (token) => ['Authorization', `Bearer ${token}`];

beforeAll(async () => {
  let uri = process.env.MONGODB_URI;
  if (!uri) {
    memory = await MongoMemoryServer.create({ binary: { version: '7.0.24' } });
    uri = memory.getUri();
  }
  config = readConfig({
    MONGODB_URI: uri, MONGODB_DB: `lab24_test_${randomUUID().replaceAll('-', '')}`,
    JWT_SECRET: randomUUID() + randomUUID(), PORT: '0', LOG_LEVEL: process.env.TEST_LOG_LEVEL || 'silent',
  });
  ({ client, db } = await connectDb(config));
  agent = request(createApp({ db, config }).callback());
  owner = await agent.post('/api/auth/register').send(account).expect(201);
  ownerToken = owner.body.accessToken;
  strangerToken = (await agent.post('/api/auth/register').send({
    ...account, name: 'Второй пользователь', email: 'another@example.com',
  }).expect(201)).body.accessToken;
  await db.collection('accounts').updateOne({ email: 'another@example.com' }, { $set: { role: 'admin' } });
  adminToken = (await agent.post('/api/auth/login').send({
    email: 'another@example.com', password: account.password,
  }).expect(200)).body.accessToken;
  profileId = (await agent.post('/api/users').set(...bearer(ownerToken)).send(profile).expect(201)).body.data._id;
});

afterAll(async () => {
  if (client) {
    await db.dropDatabase();
    await client.close();
  }
  if (memory) await memory.stop();
});

test('регистрация, bcrypt и вход', async () => {
  expect(owner.headers['x-group']).toBe('478');
  expect(owner.body).toMatchObject({ data: { email: account.email }, expiresIn: 900 });
  const stored = await db.collection('accounts').findOne({ email: account.email });
  expect(bcrypt.getRounds(stored.password_hash)).toBe(10);
  expect(await bcrypt.compare(account.password, stored.password_hash)).toBe(true);
  expect(stored.password).toBeUndefined();
  await agent.post('/api/auth/register').send(account).expect(409);
  await agent.post('/api/auth/login').send({ email: account.email, password: account.password }).expect(200);
  await agent.post('/api/auth/login').send({ email: account.email, password: 'wrong-password' }).expect(401);
  await agent.post('/api/auth/login').send({ email: 'absent@example.com', password: account.password }).expect(401);
  const expired = jwt.sign(
    { userId: String(stored._id), role: 'user', email: account.email, tokenType: 'access' },
    config.secret, { expiresIn: -1, algorithm: 'HS256', issuer: 'lab24' },
  );
  const denied = await agent.post('/api/users').set(...bearer(expired)).send(profile).expect(401);
  expect(denied.body.error).toMatch(/expired/);
  await agent.post('/api/users').set(...bearer(owner.body.refreshToken)).send(profile).expect(401);
});

test('ротация refresh token, повтор и выход', async () => {
  const first = owner.body.refreshToken;
  const second = (await agent.post('/api/auth/refresh').send({ refreshToken: first }).expect(200)).body.refreshToken;
  expect(second).not.toBe(first);
  await agent.post('/api/auth/refresh').send({ refreshToken: first }).expect(401);
  await agent.post('/api/auth/logout').send({ refreshToken: second }).expect(204);
  await agent.post('/api/auth/refresh').send({ refreshToken: second }).expect(401);
});

test('CRUD, валидация и права на профили', async () => {
  await agent.get(`/api/users/${profileId}`).expect(200);
  await agent.get('/api/users/999').expect(404);
  await agent.get(`/api/users/${new ObjectId()}`).expect(404);
  await agent.post('/api/users').send(profile).expect(401);
  await agent.get('/api/admin/users').set(...bearer(ownerToken)).expect(403);
  await agent.get('/api/admin/users').set(...bearer(adminToken)).expect(200);
  await agent.post('/api/users').set(...bearer(ownerToken)).send(profile).expect(409);
  const bad = await agent.post('/api/users').set(...bearer(ownerToken)).send({
    name: 'А', email: 'bad', group_name: '123', age: 15,
  }).expect(400);
  expect(bad.body.details).toHaveLength(4);
  await agent.put(`/api/users/${profileId}`).set(...bearer(strangerToken)).send(profile).expect(403);
  const changed = await agent.put(`/api/users/${profileId}`).set(...bearer(ownerToken))
    .send({ ...profile, age: 20 }).expect(200);
  expect(changed.body.data).toMatchObject({ age: 20, group_name: '478' });
  await agent.delete(`/api/users/${profileId}`).set(...bearer(strangerToken)).expect(403);
});

test('поиск, фильтрация, пагинация, сортировка, групповая статистика и экспорт', async () => {
  const second = { ...profile, name: 'Александра', email: 'second@example.com', group_name: 'ББМО-01-23', age: 22 };
  await agent.post('/api/users').set(...bearer(ownerToken)).send(second).expect(201);
  const list = await agent.get('/api/users').query({ page: 1, limit: 1, age_min: 16, age_max: 25, sort: '-age' }).expect(200);
  expect(list.body.pagination).toEqual({ total: 2, page: 1, limit: 1, pages: 2 });
  expect(list.body.data[0].name).toBe(second.name);
  const filtered = await agent.get('/api/users').query({ group_name: '478', course: 2 }).expect(200);
  expect(filtered.body.pagination.total).toBe(1);
  await agent.get('/api/users?page=0').expect(400);
  await agent.get('/api/users?age_min=22&age_max=18').expect(400);
  const search = await agent.get('/api/users/search').query({ q: 'Алиса' }).expect(200);
  expect(search.body).toMatchObject({ found: 1, data: [{ name: profile.name, score: expect.any(Number) }] });
  const standardSearch = await agent.get('/api/users').query({ search: 'Александра' }).expect(200);
  expect(standardSearch.body.pagination.total).toBe(1);
  const stats = await agent.get('/api/users/stats').expect(200);
  expect(stats.body).toMatchObject({ total: 2, averageAge: 21, byGroup: { 478: 1 }, byCourse: { 2: 2 } });
  const csv = await agent.get('/api/users/export').expect(200).expect('Content-Type', /csv/);
  expect(csv.text).toContain('student@example.com');
  const json = await agent.get('/api/users/export?format=json').expect(200);
  expect(json.body).toHaveLength(2);
});

test('импорт, аватар и мягкое удаление', async () => {
  const newProfile = { ...profile, email: 'import@example.com' };
  await agent.post('/api/users/import').set(...bearer(ownerToken)).send([newProfile]).expect(403);
  await agent.post('/api/users/import').set(...bearer(adminToken)).send([profile, newProfile]).expect(207);
  await agent.post('/api/users/import').set(...bearer(adminToken)).send([{ ...newProfile, email: 'import2@example.com' }]).expect(201);
  await agent.get(`/api/users/${profileId}/avatar`).expect(404);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lwSrrQAAAABJRU5ErkJggg==', 'base64');
  await agent.post(`/api/users/${profileId}/avatar`).set(...bearer(strangerToken))
    .attach('avatar', png, 'sample.png').expect(403);
  await agent.post(`/api/users/${profileId}/avatar`).set(...bearer(ownerToken))
    .attach('avatar', Buffer.from('sample'), 'sample.png').expect(400);
  await agent.post(`/api/users/${profileId}/avatar`).set(...bearer(ownerToken))
    .attach('avatar', Buffer.alloc(1024 * 1024 + 1), 'sample.png').expect(413);
  await agent.post(`/api/users/${profileId}/avatar`).set(...bearer(ownerToken))
    .attach('avatar', png, 'sample.png').expect(200);
  const avatar = await agent.get(`/api/users/${profileId}/avatar`).expect(200).expect('Content-Type', 'image/png');
  expect(avatar.body).toEqual(png);
  await agent.delete(`/api/users/${profileId}`).set(...bearer(ownerToken)).expect(204);
  await agent.get(`/api/users/${profileId}`).expect(404);
  expect((await db.collection('users').findOne({ _id: new ObjectId(profileId) })).deleted_at).toBeInstanceOf(Date);
});

test('Swagger, метрики, проверка состояния, CORS и ограничения запросов', async () => {
  await agent.get('/health').expect(200).expect(({ body }) => expect(body.db).toBe('connected'));
  await agent.get('/ready').expect(200);
  await agent.get('/metrics').expect(200).expect(({ text }) => expect(text).toMatch(/http_requests_total/));
  await agent.get('/api-docs').expect(301);
  await agent.get('/api-docs/').expect(200).expect(({ text }) => expect(text).toMatch(/swagger-ui/));
  await agent.get('/swagger-assets/init.js').expect(200);
  await agent.get('/swagger-assets/swagger-ui.css').expect(200);
  await agent.get('/openapi.json').expect(200).expect(({ body }) => {
    expect(Object.keys(body.paths)).toContain('/api/users');
    expect(Object.keys(body.paths)).toContain('/api/auth/login');
  });
  await agent.get('/api/users').set('Origin', config.allowedOrigins[0]).expect('Access-Control-Allow-Origin', config.allowedOrigins[0]);
  await agent.get('/not-found').expect(404);
  const limited = request(createApp({ db, config: { ...config, rateLimit: 1 } }).callback());
  await limited.get('/health').expect(200);
  await limited.get('/health').expect(429).expect('Retry-After', /\d+/);
});

test('WebSocket получает событие создания профиля', async () => {
  const running = await createServer({ db, config });
  const port = running.server.address().port;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  try {
    await once(socket, 'open');
    const incoming = once(socket, 'message');
    const result = await request(running.server).post('/api/users').set(...bearer(ownerToken))
      .send({ ...profile, email: 'socket@example.com' }).expect(201);
    const [message] = await incoming;
    expect(JSON.parse(message)).toEqual({ event: 'user:created', id: result.body.data._id });
  } finally {
    socket.terminate();
    await running.close();
  }
});
