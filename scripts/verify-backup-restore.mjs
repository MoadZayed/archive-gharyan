import mysql from "mysql2/promise";
import zlib from "node:zlib";
import fs from "node:fs";

/**
 * Restore verification script onto a test/staging database.
 *
 * Usage:
 *   node --env-file=.env scripts/verify-backup-restore.mjs --file backups/test-backup.sql.gz
 *
 * Required env var:
 *   TEST_RESTORE_DATABASE_URL (must NOT equal DATABASE_URL)
 */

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
  const sql = zlib.gunzipSync(compressed).toString("utf8");

  const cleanUri = testDbUrl.replace(/[?&]ssl-mode=[^&]+/g, "").replace(/[?&]ssl=[^&]+/g, "");
  const isLocal = cleanUri.includes("127.0.0.1") || cleanUri.includes("localhost");

  const conn = await mysql.createConnection({
    uri: cleanUri,
    ssl: isLocal ? undefined : { minVersion: "TLSv1.2", rejectUnauthorized: true },
    multipleStatements: true,
  });

  console.log("[RestoreTest] Executing SQL dump against isolated test database...");
  await conn.query(sql);

  const [tables] = await conn.query(
    `SELECT table_name AS tableName FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name`
  );
  console.log(`[RestoreTest] Restored tables count: ${tables.length}`);
  for (const t of tables) {
    const name = t.tableName || t.TABLE_NAME || Object.values(t)[0];
    const [cnt] = await conn.query(`SELECT COUNT(*) AS c FROM \`${name}\``);
    console.log(`  - ${name}: ${cnt[0].c} rows`);
  }

  await conn.end();
  console.log("[RestoreTest] Restore verification completed successfully.");
}

main().catch((err) => {
  console.error("[RestoreTest] Failed:", err.code || err.message);
  process.exit(1);
});
