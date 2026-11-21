import { config } from 'dotenv';
config();
import { getDb } from './server/db.js';
import { academicFiles } from './drizzle/schema.js';

async function run() {
  const db = await getDb();
  if (!db) return;
  const res = await db.select().from(academicFiles);
  console.log('Total files count:', res.length);
  const seeded = res.filter(f => f.fileKey.startsWith('admin-seed/'));
  console.log('Seeded files count in DB:', seeded.length);
  if (seeded.length > 0) {
    console.log('Sample file:', seeded[0]);
  }
}
run().then(() => process.exit(0)).catch(console.error);
