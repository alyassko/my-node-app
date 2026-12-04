import Joi from 'joi';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const name = Joi.string().trim().min(2).max(100);
const email = Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(254);
const password = Joi.string().min(8).max(72, 'utf8');
const age = Joi.number().integer().min(16).max(100);
const course = Joi.number().integer().min(1).max(4);
const text = Joi.string().trim().min(1).max(100);
const token = Joi.string().max(8192).required();
const id = Joi.string().hex().length(24).required();
const group = (labGroup) => Joi.alternatives().try(
  Joi.string().valid(labGroup),
  Joi.string().pattern(/^ББМО-\d{2}-\d{2}$/),
);

const profile = (labGroup) => ({
  name: name.required(),
  email: email.required(),
  group_name: group(labGroup).required(),
  age: age.required(),
  course,
});

export function schemas(labGroup) {
  const user = Joi.object(profile(labGroup));
  return {
    user,
    batch: Joi.array().items(user).min(1).max(200).required(),
    id: Joi.object({ id }),
    list: Joi.object({
      page: Joi.number().integer().min(1).max(1000000).default(1),
      limit: Joi.number().integer().min(1).max(100).default(10),
      group_name: group(labGroup),
      course,
      age_min: age,
      age_max: age.when('age_min', { is: Joi.exist(), then: Joi.number().min(Joi.ref('age_min')) }),
      search: text,
      sort: Joi.string().valid('name', '-name', 'age', '-age', 'created_at', '-created_at'),
    }),
    search: Joi.object({ q: text.required() }),
    export: Joi.object({ format: Joi.string().valid('csv', 'json').default('csv') }),
    register: Joi.object({ name: name.required(), email: email.required(), password: password.required() }),
    login: Joi.object({ email: email.required(), password: password.required() }),
    token: Joi.object({ refreshToken: token }),
  };
}

export function validate(schema, value) {
  const result = schema.validate(value, { abortEarly: false, allowUnknown: false });
  if (result.error) {
    throw new HttpError(400, 'Validation failed', result.error.details.map((item) => ({
      field: item.path.join('.'),
      message: item.message,
    })));
  }
  return result.value;
}

export const validationMiddleware = (schema, source = 'body') => async (ctx, next) => {
  const value = source === 'body' ? ctx.request.body : ctx[source];
  ctx.state[source] = validate(schema.required(), value);
  await next();
};
