import { getDb } from "./db";
import { students } from "../drizzle/schema";
import { eq } from "drizzle-orm";

async function runMigration() {
  console.log("🚀 Starting Data Migration for Existing Moderators...");
  try {
    const db = await getDb();
    if (!db) throw new Error("Database connection failed");

    // Get all students where role is 'moderator'
    const legacyModerators = await db.select().from(students).where(eq(students.role, 'moderator'));
    
    console.log(`🔍 Found ${legacyModerators.length} existing moderators.`);

    if (legacyModerators.length > 0) {
      // Update their isModerator flag to true
      await db.update(students)
        .set({ isModerator: true })
        .where(eq(students.role, 'moderator'));
        
      console.log(`✅ Successfully updated ${legacyModerators.length} moderators to have isModerator = true!`);
    } else {
      console.log("✅ No legacy moderators found. Everything is up to date.");
    }
  } catch (error) {
    console.error("❌ Migration failed:", error);
  }
  process.exit(0);
}

runMigration();
