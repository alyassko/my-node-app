import { readConfig } from '../src/config.js';
import { connectDb } from '../src/db.js';

try {
  process.loadEnvFile();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const [address, role = 'admin'] = process.argv.slice(2);
if (!address || !['admin', 'moderator', 'user'].includes(role)) {
  console.error('Пример: npm run admin -- alice@example.com admin');
  process.exitCode = 1;
} else {
  const { client, db } = await connectDb(readConfig());
  try {
    const { matchedCount } = await db.collection('accounts')
      .updateOne({ email: address.toLowerCase() }, { $set: { role } });
    if (matchedCount) {
      console.log(`Роль обновлена: ${address} → ${role}. Войдите повторно.`);
    } else {
      console.error('Сначала зарегистрируйте эту учётную запись.');
      process.exitCode = 1;
    }
  } finally {
    await client.close();
  }
}
