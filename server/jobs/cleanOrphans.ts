import "dotenv/config";
import { ListObjectsV2Command, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { s3Client } from "../storage";
import { getDb } from "../db";
import { academicFiles } from "../../drizzle/schema";

const BUCKET_NAME = process.env.B2_BUCKET_NAME!;
const DRY_RUN = process.env.DRY_RUN === "true";
const STORAGE_LIMIT_GB = Number(process.env.B2_STORAGE_LIMIT_GB || 10);
const WARN_THRESHOLD_PCT = 70;
const CRITICAL_THRESHOLD_PCT = 85;
const ALLOWED_ORPHAN_PREFIX = "uploads/";

async function checkBucketStorageQuota() {
  let totalBytes = 0;
  let totalObjects = 0;
  let token: string | undefined = undefined;
  do {
    const resp: any = await s3Client.send(new ListObjectsV2Command({
      Bucket: BUCKET_NAME,
      ContinuationToken: token,
    }));
    for (const obj of resp.Contents || []) {
      totalBytes += Number(obj.Size || 0);
      totalObjects += 1;
    }
    token = resp.NextContinuationToken;
  } while (token);

  const usedGb = totalBytes / (1024 ** 3);
  const pct = STORAGE_LIMIT_GB > 0 ? (usedGb / STORAGE_LIMIT_GB) * 100 : 0;
  console.log(`📊 [B2 Quota] Objects: ${totalObjects} | Used: ${usedGb.toFixed(3)} GB / ${STORAGE_LIMIT_GB} GB (${pct.toFixed(1)}%)`);
  if (pct >= CRITICAL_THRESHOLD_PCT) {
    console.error(`🚨 [B2 Quota CRITICAL] Bucket usage reached ${pct.toFixed(1)}% (>= ${CRITICAL_THRESHOLD_PCT}%). Expand storage plan or prune old versions/orphans immediately!`);
  } else if (pct >= WARN_THRESHOLD_PCT) {
    console.warn(`⚠️ [B2 Quota WARNING] Bucket usage reached ${pct.toFixed(1)}% (>= ${WARN_THRESHOLD_PCT}%). Monitor uploads, versions, and backups.`);
  }
}

async function main() {
  console.log(`[${new Date().toISOString()}] 🧹 Starting Orphan Files Cleanup Job...`);
  if (DRY_RUN) console.log("⚠️ DRY_RUN MODE ACTIVE. No files will actually be deleted.");

  // ==========================
  // 1) SAFETY CHECKS
  // ==========================
  
  // A) Check time
  const now = new Date();
  const day = now.getDay(); // 0 = Sunday, 1 = Monday
  const hour = now.getHours();
  // Don't run on Mondays between 8am and 10am
  if (day === 1 && hour >= 8 && hour < 10) {
    console.error("🚫 Safe guard: Cannot run during Monday peak hours (8am - 10am). Exiting.");
    process.exit(0);
  }

  // B) Check DB connection
  let db;
  try {
    db = await getDb();
    if (!db) throw new Error("DB instance is null");
  } catch (error: any) {
    console.error("🚫 Safety check failed: Cannot connect to Database.", error.message);
    process.exit(1);
  }

  // C) Check B2 connection
  try {
    await s3Client.send(new ListObjectsV2Command({ Bucket: BUCKET_NAME, MaxKeys: 1 }));
  } catch (error: any) {
    console.error("🚫 Safety check failed: Cannot connect to Backblaze B2.", error.message);
    process.exit(1);
  }

  console.log("✅ Safety checks passed.");

  // Check overall bucket usage against B2 quota before cleanup
  await checkBucketStorageQuota();

  // ==========================
  // 2) Fetch files from B2 (STRICTLY scoped to `uploads/` prefix ONLY)
  // ==========================
  console.log(`[${new Date().toISOString()}] 📥 Fetching objects under "${ALLOWED_ORPHAN_PREFIX}" from B2...`);
  const b2Objects: string[] = [];
  let continuationToken: string | undefined = undefined;

  // 24 hours ago (never delete in-flight uploads)
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  do {
    const response: any = await s3Client.send(new ListObjectsV2Command({
      Bucket: BUCKET_NAME,
      Prefix: ALLOWED_ORPHAN_PREFIX,
      ContinuationToken: continuationToken,
    }));

    if (response.Contents) {
      for (const obj of response.Contents) {
        if (!obj.Key || !obj.LastModified) continue;
        
        // Hard safety invariant: NEVER touch anything outside `uploads/` (e.g. backups/, admin-seed/)
        if (!obj.Key.startsWith(ALLOWED_ORPHAN_PREFIX)) continue;
        if (obj.Key.startsWith("admin-seed/") || obj.Key.startsWith("backups/")) continue;
        
        if (obj.LastModified < twentyFourHoursAgo) {
          b2Objects.push(obj.Key);
        }
      }
    }
    continuationToken = response.NextContinuationToken;
  } while (continuationToken);

  console.log(`Found ${b2Objects.length} objects in B2 under "${ALLOWED_ORPHAN_PREFIX}" older than 24 hours.`);

  if (b2Objects.length === 0) {
    console.log("No old objects found. Exiting gracefully.");
    process.exit(0);
  }

  // ==========================
  // 3) Compare with DB (NEVER delete if DB unexpectedly appears empty)
  // ==========================
  console.log(`[${new Date().toISOString()}] 🔍 Fetching academicFiles from Database...`);
  const dbFiles = await db.select({ fileKey: academicFiles.fileKey }).from(academicFiles);
  if (dbFiles.length === 0 && process.env.ALLOW_EMPTY_DB_CLEANUP !== "true") {
    console.error("🚫 Safety abort: academicFiles table returned 0 rows while B2 has objects. Refusing to delete without ALLOW_EMPTY_DB_CLEANUP=true.");
    process.exit(1);
  }
  const dbKeysSet = new Set(dbFiles.map(f => f.fileKey));

  const orphanKeys: string[] = [];
  for (const b2Key of b2Objects) {
    if (!dbKeysSet.has(b2Key)) {
      orphanKeys.push(b2Key);
    }
  }

  console.log(`Found ${orphanKeys.length} orphan objects in B2.`);

  if (orphanKeys.length === 0) {
    console.log("No orphan files to clean. Exiting.");
    process.exit(0);
  }

  // ==========================
  // 4) Safe Deletion
  // ==========================
  const MAX_DELETES = 100;
  const toDelete = orphanKeys.slice(0, MAX_DELETES);
  console.log(`[${new Date().toISOString()}] 🗑️ Proceeding to delete ${toDelete.length} orphan objects...`);

  let deletedCount = 0;
  let failedCount = 0;

  for (const key of toDelete) {
    if (DRY_RUN) {
      console.log(`[DRY RUN] Would delete: ${key}`);
      deletedCount++;
    } else {
      try {
        await s3Client.send(new DeleteObjectCommand({
          Bucket: BUCKET_NAME,
          Key: key,
        }));
        console.log(`[DELETED] ${key}`);
        deletedCount++;
      } catch (err: any) {
        console.error(`[FAILED] Failed to delete ${key}: ${err.message}`);
        failedCount++;
      }
    }
  }

  // Summary
  console.log("=========================================");
  console.log("📋 Cleanup Summary:");
  console.log(`- Total Orphans Found: ${orphanKeys.length}`);
  console.log(`- Attempted to Delete: ${toDelete.length}`);
  console.log(`- Successfully Deleted: ${deletedCount}`);
  console.log(`- Failed to Delete: ${failedCount}`);
  console.log(`- Ignored (Over max limit): ${orphanKeys.length - toDelete.length}`);
  console.log("=========================================");

  console.log(`[${new Date().toISOString()}] ✅ Cleanup Job finished successfully.`);
  process.exit(0);
}

main().catch(error => {
  console.error("❌ Fatal Error in cleanOrphans job:", error);
  process.exit(1);
});
