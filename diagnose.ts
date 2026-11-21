import { config } from 'dotenv';
config();
import { getDb } from './server/db.js';
import { academicFiles } from './drizzle/schema.js';

async function run() {
  const db = await getDb();
  if (!db) return;
  const [result] = await db.execute(`
    SELECT status, visibility, COUNT(*) as count
    FROM academicFiles
    WHERE deletedAt IS NULL
    GROUP BY status, visibility
  `);
  console.log('توزيع الملفات:', result);
  process.exit(0);
}
run().catch(console.error);
