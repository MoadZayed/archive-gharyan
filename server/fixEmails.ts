import { config } from "dotenv";
config();
import { getDb } from "./db";
import { students } from "../drizzle/schema";
import { isNull, or, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";

async function run() {
  try {
    const db = await getDb();
    if (!db) throw new Error("DB not found");
    
    // Update users with no email
    await db.execute(sql`UPDATE students SET email = CONCAT('temp_', id, '@gharyan.edu.ly') WHERE email IS NULL OR email = ''`);
      
    console.log("Fixed emails");
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

run();
