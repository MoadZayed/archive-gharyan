import { config } from 'dotenv';
config();
import { getDb } from './server/db.js';
import { academicFiles } from './drizzle/schema.js';
import { eq } from 'drizzle-orm';

async function run() {
  const db = await getDb();
  if (!db) return;
  const res = await db.select().from(academicFiles).where(eq(academicFiles.uploadedByStudentID, -1));
  console.log('Admin files count:', res.length);
  if (res.length > 0) {
    console.log('Sample file:', { isApproved: res[0].isApproved, status: res[0].status, visibility: res[0].visibility });
  }
}
run().then(() => process.exit(0)).catch(console.error);
