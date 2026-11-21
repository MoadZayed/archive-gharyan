import { getDb } from './server/db.ts';
import { sql } from 'drizzle-orm';
import * as dotenv from 'dotenv';
dotenv.config();

async function run() {
  const db = await getDb();
  if (!db) throw new Error("No db");
  
  console.log("Starting professor migration...");
  
  try {
    await db.execute(sql`ALTER TABLE \`students\` ADD COLUMN \`professorName\` varchar(255) NULL`);
    await db.execute(sql`ALTER TABLE \`students\` ADD COLUMN \`professorSubjects\` text NULL`);
    await db.execute(sql`ALTER TABLE \`students\` ADD COLUMN \`professorOnboardingCompleted\` boolean DEFAULT false NOT NULL`);
    
    await db.execute(sql`ALTER TABLE \`academicFiles\` ADD COLUMN \`source\` enum('student','professor') DEFAULT 'student' NOT NULL`);
    
    await db.execute(sql`CREATE INDEX \`source_idx\` ON \`academicFiles\` (\`source\`)`);
    await db.execute(sql`CREATE INDEX \`professor_name_idx\` ON \`students\` (\`professorName\`)`);

    console.log("Migration completed!");
  } catch (err) {
    console.error("Migration failed:", err);
  }
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
