import mysql from "mysql2/promise";
import zlib from "node:zlib";
import fs from "node:fs";
import { computeDatabaseChecksums } from "./backup-db.mjs";

/**
 * Restore verification script onto a test/staging database.
 *
 * Usage:
 *   node --env-file=.env scripts/verify-backup-restore.mjs --file backups/test-backup.sql.gz
 *
 * Required env var:
 *   TEST_RESTORE_DATABASE_URL (must NOT equal DATABASE_URL)
 */

export async function restoreSqlDumpToConnection(conn, compressedBuffer) {
  const sql = zlib.gunzipSync(compressedBuffer).toString("utf8");
  const withoutCommentLines = sql
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");

  const statements = withoutCommentLines
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const stmt of statements) {
    await conn.query(stmt);
  }
  return await computeDatabaseChecksums(conn);
}

async function main() {
  const fileIdx = process.argv.indexOf("--file");
  const filePath = fileIdx !== -1 ? process.argv[fileIdx + 1] : null;
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error("Usage: node scripts/verify-backup-restore.mjs --file <path-to-backup.sql.gz>");
  }

  const testDbUrl = process.env.TEST_RESTORE_DATABASE_URL?.trim();
  const prodDbUrl = process.env.DATABASE_URL?.trim();

  if (!testDbUrl) {
    throw new Error("TEST_RESTORE_DATABASE_URL environment variable is required");
  }
  if (prodDbUrl && testDbUrl === prodDbUrl) {
    throw new Error("Safety abort: TEST_RESTORE_DATABASE_URL must never equal production DATABASE_URL");
  }

  const compressed = fs.readFileSync(filePath);
  const cleanUri = testDbUrl.replace(/[?&]ssl-mode=[^&]+/g, "").replace(/[?&]ssl=[^&]+/g, "");
  const isLocal = cleanUri.includes("127.0.0.1") || cleanUri.includes("localhost");

  const conn = await mysql.createConnection({
    uri: cleanUri,
    charset: "utf8mb4",
    ssl: isLocal ? undefined : { minVersion: "TLSv1.2", rejectUnauthorized: true },
    multipleStatements: true,
  });

  console.log("[RestoreTest] Executing SQL dump against isolated test database...");
  const checksums = await restoreSqlDumpToConnection(conn, compressed);

  console.log(`[RestoreTest] Restored tables count: ${Object.keys(checksums).length}`);
  for (const [tableName, info] of Object.entries(checksums)) {
    console.log(`  - ${tableName}: ${info.rowCount} rows | sha256=${info.sha256}`);
  }

  await conn.end();
  console.log("[RestoreTest] Restore verification completed successfully.");
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  main().catch((err) => {
    console.error("[RestoreTest] Failed:", err.code || err.message);
    process.exit(1);
  });
}
