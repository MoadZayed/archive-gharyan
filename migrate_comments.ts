import { getDb } from './server/db.ts';
import { sql } from 'drizzle-orm';
import * as dotenv from 'dotenv';
dotenv.config();

async function run() {
  const db = await getDb();
  if (!db) throw new Error("No db");
  
  console.log("Starting migration...");
  
  await db.execute(sql`ALTER TABLE \`comments\` RENAME COLUMN \`text\` TO \`content\``);
  await db.execute(sql`ALTER TABLE \`comments\` RENAME COLUMN \`fileID\` TO \`fileId\``);
  await db.execute(sql`ALTER TABLE \`comments\` RENAME COLUMN \`studentID\` TO \`studentId\``);
  await db.execute(sql`ALTER TABLE \`comments\` MODIFY COLUMN \`content\` varchar(500) NOT NULL`);
  await db.execute(sql`ALTER TABLE \`comments\` ADD COLUMN \`parentId\` int`);
  await db.execute(sql`ALTER TABLE \`comments\` ADD COLUMN \`isDeleted\` boolean DEFAULT false NOT NULL`);
  await db.execute(sql`ALTER TABLE \`comments\` ADD COLUMN \`updatedAt\` timestamp DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP NOT NULL`);
  
  await db.execute(sql`ALTER TABLE \`comments\` ADD CONSTRAINT \`comments_parentId_comments_id_fk\` FOREIGN KEY (\`parentId\`) REFERENCES \`comments\`(\`id\`) ON DELETE CASCADE`);
  
  await db.execute(sql`CREATE INDEX \`fileId_idx\` ON \`comments\` (\`fileId\`)`);
  await db.execute(sql`CREATE INDEX \`parentId_idx\` ON \`comments\` (\`parentId\`)`);

  console.log("Migration completed!");
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
