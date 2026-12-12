import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { ObjectId } from 'mongodb';
import { HttpError } from '../validation.js';

const accessSeconds = 15 * 60;
const refreshSeconds = 7 * 24 * 60 * 60;
const roles = new Set(['user', 'admin', 'moderator']);

function claims(account, tokenType) {
  return { userId: String(account._id), email: account.email, role: account.role, tokenType };
}

export class AuthService {
  constructor(db, secret, log) {
    this.accounts = db.collection('accounts');
    this.refreshTokens = db.collection('refresh_tokens');
    this.secret = secret;
    this.log = log;
  }

  async issue(account) {
    const jwtid = randomUUID();
    const options = { algorithm: 'HS256', issuer: 'lab24' };
    const accessToken = jwt.sign(claims(account, 'access'), this.secret, { ...options, expiresIn: accessSeconds });
    const refreshToken = jwt.sign(claims(account, 'refresh'), this.secret, { ...options, jwtid, expiresIn: refreshSeconds });
    await this.refreshTokens.insertOne({
      _id: jwtid,
      account: account._id,
      expiresAt: new Date(Date.now() + refreshSeconds * 1000),
    });
    return { accessToken, refreshToken, expiresIn: accessSeconds };
  }

  verify(token, type) {
    try {
      const data = jwt.verify(token, this.secret, { algorithms: ['HS256'], issuer: 'lab24' });
      if (data.tokenType !== type || typeof data.userId !== 'string' ||
          !ObjectId.isValid(data.userId) || !roles.has(data.role)) {
        throw new HttpError(401, 'Unauthorized');
      }
      return data;
    } catch (error) {
      throw new HttpError(401, error.name === 'TokenExpiredError' ? 'Token expired. Refresh the token.' : 'Unauthorized');
    }
  }

  async register({ name, email, password }) {
    const document = {
      name, email, password_hash: await bcrypt.hash(password, 10), role: 'user', created_at: new Date(),
    };
    const { insertedId } = await this.accounts.insertOne(document);
    return {
      data: { userId: String(insertedId), email },
      ...await this.issue({ ...document, _id: insertedId }),
    };
  }

  async login({ email, password }) {
    const account = await this.accounts.findOne({ email });
    const success = account !== null && await bcrypt.compare(password, account.password_hash);
    this.log.info({ email, success }, 'Попытка входа');
    if (!success) throw new HttpError(401, 'Invalid credentials');
    return this.issue(account);
  }

  async refresh(token) {
    const data = this.verify(token, 'refresh');
    const accountId = new ObjectId(data.userId);
    const old = await this.refreshTokens.findOneAndDelete({
      _id: data.jti,
      account: accountId,
      expiresAt: { $gt: new Date() },
    });
    if (!old) throw new HttpError(401, 'Unauthorized');
    const account = await this.accounts.findOne({ _id: accountId });
    if (!account) throw new HttpError(401, 'Unauthorized');
    return this.issue(account);
  }

  async logout(token) {
    const data = this.verify(token, 'refresh');
    await this.refreshTokens.deleteOne({ _id: data.jti, account: new ObjectId(data.userId) });
  }
}

export function authMiddleware(service) {
  return async (ctx, next) => {
    const match = /^Bearer ([^\s]+)$/i.exec(ctx.get('Authorization'));
    if (!match) throw new HttpError(401, 'Unauthorized');
    ctx.user = service.verify(match[1], 'access');
    await next();
  };
}

export const requireRole = (...accepted) => async (ctx, next) => {
  if (!accepted.includes(ctx.user.role)) {
    throw new HttpError(403, `Forbidden: ${accepted.join(' or ')} role required`);
  }
  await next();
};
