import nodemailer from 'nodemailer';
import { User } from '../models/user.js';
import { HttpError } from '../validation.js';

export function publicUser(document) {
  const { owner_id, deleted_at, ...profile } = document;
  return profile;
}

export function mayEdit(document, account) {
  return account.role === 'admin' || String(document.owner_id) === account.userId;
}

export function csvValue(value) {
  let text = String(value ?? '');
  if (/^\s*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export class UserService {
  constructor(db, config, log) {
    this.db = db;
    this.config = config;
    this.log = log;
    this.mail = nodemailer.createTransport(config.smtpUrl || { jsonTransport: true });
  }

  async findById(id) {
    const document = await User.findById(this.db, id);
    if (!document) throw new HttpError(404, 'User not found');
    return document;
  }

  async create(data, account) {
    if (await User.findByEmail(this.db, data.email)) throw new HttpError(409, 'Email already exists');
    const result = await User.create(this.db, data, account.userId, this.config.group);
    this.log.info({ userId: String(result._id) }, 'Профиль создан');
    try {
      await this.mail.sendMail({
        from: this.config.mailFrom, to: result.email, subject: 'Профиль создан',
        text: 'Профиль появился в каталоге группы.',
      });
      this.log.info({ userId: String(result._id), simulated: !this.config.smtpUrl }, 'Уведомление email');
    } catch (error) {
      this.log.warn({ userId: String(result._id), code: error.code }, 'Ошибка отправки email');
    }
    return publicUser(result);
  }

  async update(id, data, account) {
    const original = await this.findById(id);
    if (!mayEdit(original, account)) throw new HttpError(403, 'Forbidden');
    const updated = await User.update(this.db, id, data, this.config.group);
    if (!updated) throw new HttpError(404, 'User not found');
    this.log.info({ userId: id }, 'Профиль обновлён');
    return publicUser(updated);
  }

  async remove(id, account) {
    const original = await this.findById(id);
    if (!mayEdit(original, account)) throw new HttpError(403, 'Forbidden');
    if (!await User.delete(this.db, id)) throw new HttpError(404, 'User not found');
    this.log.info({ userId: id }, 'Профиль скрыт');
  }
}
