export function readConfig(env = process.env) {
  const secret = env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error('Укажите JWT_SECRET длиной не менее 32 байт в .env.');
  }
  return {
    secret,
    mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017',
    dbName: env.MONGODB_DB || 'lab24_478',
    group: env.LAB_GROUP || '478',
    port: Number(env.PORT ?? 3000),
    host: env.HOST || '127.0.0.1',
    allowedOrigins: (env.CORS_ORIGINS || 'http://127.0.0.1:3000,http://localhost:3000')
      .split(',').map((origin) => origin.trim()).filter(Boolean),
    production: env.NODE_ENV === 'production',
    trustProxy: env.TRUST_PROXY === 'true',
    cert: env.TLS_CERT,
    key: env.TLS_KEY,
    smtpUrl: env.SMTP_URL,
    mailFrom: env.MAIL_FROM || 'lab24@example.com',
    logLevel: env.LOG_LEVEL || 'info',
    rateLimit: 100,
  };
}
