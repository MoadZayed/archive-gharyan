import "dotenv/config";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { s3Client } from "../storage";
import { getDb } from "../db";
import { academicFiles } from "../../drizzle/schema";
import { eq, and, lt, isNotNull } from "drizzle-orm";

const BUCKET_NAME = process.env.B2_BUCKET_NAME!;
const DRY_RUN = process.env.DRY_RUN === "true";

async function main() {
  console.log(`[${new Date().toISOString()}] 🧹 Starting Rejected Files Cleanup Job...`);
  if (DRY_RUN) console.log("⚠️ DRY_RUN MODE ACTIVE. No files will actually be deleted.");

  const db = await getDb();
  if (!db) {
    console.error("🚫 Cannot connect to Database.");
    process.exit(1);
  }

  // 30 days ago
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const rejectedFiles = await db.select()
    .from(academicFiles)
    .where(and(
      eq(academicFiles.status, "rejected"),
      isNotNull(academicFiles.rejectedAt),
      lt(academicFiles.rejectedAt, thirtyDaysAgo)
    ));

  console.log(`Found ${rejectedFiles.length} rejected files older than 30 days.`);

  if (rejectedFiles.length === 0) {
    console.log("No old rejected files found. Exiting.");
    process.exit(0);
  }

  let deletedCount = 0;
  let failedCount = 0;

  for (const file of rejectedFiles) {
    if (DRY_RUN) {
      console.log(`[DRY RUN] Would delete from B2 and DB: ${file.fileKey}`);
      deletedCount++;
    } else {
      try {
        await s3Client.send(new DeleteObjectCommand({
          Bucket: BUCKET_NAME,
          Key: file.fileKey,
        }));
        await db.delete(academicFiles).where(eq(academicFiles.id, file.id));
        console.log(`[DELETED] ${file.fileKey}`);
        deletedCount++;
      } catch (err: any) {
        console.error(`[FAILED] Failed to delete ${file.fileKey}: ${err.message}`);
        failedCount++;
      }
    }
  }

  console.log("=========================================");
  console.log("📋 Cleanup Summary:");
  console.log(`- Successfully Deleted: ${deletedCount}`);
  console.log(`- Failed to Delete: ${failedCount}`);
  console.log("=========================================");

  process.exit(0);
}

main().catch(error => {
  console.error("❌ Fatal Error in cleanRejectedFiles job:", error);
  process.exit(1);
});
