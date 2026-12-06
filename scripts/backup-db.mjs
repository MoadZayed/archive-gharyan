import mysql from "mysql2/promise";
import zlib from "node:zlib";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  S3Client,
  PutObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
  GetBucketAclCommand,
} from "@aws-sdk/client-s3";

const RETENTION_DAYS = 30;

/**
 * All 21 schema tables ordered topologically from parent tables (Tier 0)
 * to dependent child tables (Tier 1 & Tier 2) so CREATE TABLE and INSERT INTO
 * always satisfy Foreign Key constraints, while DROP TABLE runs in reverse order.
 */
export const FK_ORDERED_TABLES = [
  // Tier 0: Independent or self-referential base tables
  "colleges",
  "app_settings",
  "users",
  "students",
  "studentCourses",
  "loginAttempts",
  "semesters",
  "announcements",
  "adminNotifications",
  "adminAuthState",
  // Tier 1: Tables referencing `students`
  "audit_log",
  "professor_subjects",
  "academicFiles",
  "semesterVotes",
  "userCourses",
  "notifications",
  "collections",
  "apiKeys",
  "professorInviteCodes",
  // Tier 2: Tables referencing `academicFiles` / `collections` / `students`
  "takedown_requests",
  "file_downloads",
  "file_views",
  "file_reviews",
  "fileVotes",
  "fileReports",
  "comments",
  "favorites",
  "aiJobs",
  "collectionItems",
  "reviews",
  "citations",
];

export function sortTablesByFkOrder(tableNames) {
  const rank = new Map(FK_ORDERED_TABLES.map((name, idx) => [name, idx]));
  return [...tableNames].sort((a, b) => {
    const rA = rank.has(a) ? rank.get(a) : 999;
    const rB = rank.has(b) ? rank.get(b) : 999;
    if (rA !== rB) return rA - rB;
    return a.localeCompare(b);
  });
}

function requireEnv(name) {
  const val = process.env[name]?.trim();
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

/**
 * Computes deterministic row count and SHA-256 content checksum for every table
 * using full UTF-8 (utf8mb4) serialization of all columns and values.
 */
export async function computeDatabaseChecksums(conn) {
  const [tableRows] = await conn.query(
    `SELECT table_name AS tableName FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name`
  );

  const summary = {};
  for (const row of tableRows) {
    const tableName = row.tableName || row.TABLE_NAME || Object.values(row)[0];
    const [rows] = await conn.query(`SELECT * FROM \`${tableName}\` ORDER BY 1`);
    const hash = crypto.createHash("sha256");
    for (const r of rows) {
      const normalized = {};
      for (const k of Object.keys(r).sort()) {
        const v = r[k];
        normalized[k] = v instanceof Date ? v.toISOString() : Buffer.isBuffer(v) ? v.toString("hex") : v;
      }
      hash.update(JSON.stringify(normalized), "utf8");
      hash.update("\n", "utf8");
    }
    summary[tableName] = {
      rowCount: rows.length,
      sha256: hash.digest("hex"),
    };
  }
  return summary;
}

/**
 * Exports all tables and rows from a connection inside a SINGLE consistent snapshot transaction
 * (`REPEATABLE READ` + `START TRANSACTION WITH CONSISTENT SNAPSHOT`) into a UTF-8 (utf8mb4) SQL dump
 * ordered by Foreign Key dependencies and serialized via `mysql.escape()`.
 */
export async function generateSqlDumpFromConnection(conn) {
  await conn.query("SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ");
  await conn.query("START TRANSACTION WITH CONSISTENT SNAPSHOT");

  try {
    const lines = [
      "-- GITA TiDB Cloud Logical Backup (utf8mb4 | Consistent Snapshot | FK-Ordered)",
      `-- Generated at: ${new Date().toISOString()}`,
      "SET NAMES utf8mb4;",
      "SET FOREIGN_KEY_CHECKS = 0;",
      "",
    ];

    const [tableRows] = await conn.query(
      `SELECT table_name AS tableName FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name`
    );

    const rawNames = tableRows.map((row) => row.tableName || row.TABLE_NAME || Object.values(row)[0]);
    const orderedTables = sortTablesByFkOrder(rawNames);
    const reverseDropOrder = [...orderedTables].reverse();

    lines.push("-- Step 1: Drop child tables before parent tables (Reverse FK Topological Order)");
    for (const tableName of reverseDropOrder) {
      lines.push(`DROP TABLE IF EXISTS \`${tableName}\`;`);
    }
    lines.push("");

    lines.push("-- Step 2: Create and populate parent tables before child tables (Forward FK Topological Order)");
    for (const tableName of orderedTables) {
      const [createRows] = await conn.query(`SHOW CREATE TABLE \`${tableName}\``);
      const createSql =
        createRows[0]["Create Table"] ||
        createRows[0]["CREATE TABLE"] ||
        Object.values(createRows[0])[1];

      lines.push(`-- Table: ${tableName}`);
      lines.push(`${createSql};`);

      const [dataRows] = await conn.query(`SELECT * FROM \`${tableName}\` ORDER BY 1`);
      if (dataRows.length > 0) {
        const cols = Object.keys(dataRows[0])
          .map((c) => `\`${c}\``)
          .join(", ");
        const valuesList = dataRows.map(
          (r) => `(${Object.values(r).map((v) => mysql.escape(v)).join(", ")})`
        );
        lines.push(`INSERT INTO \`${tableName}\` (${cols}) VALUES\n${valuesList.join(",\n")};`);
      }
      lines.push("");
    }

    lines.push("SET FOREIGN_KEY_CHECKS = 1;");
    return {
      sql: lines.join("\n"),
      tableCount: orderedTables.length,
      orderedTables,
    };
  } finally {
    await conn.query("COMMIT");
  }
}

export async function generateSqlDump(databaseUrl) {
  const cleanUri = databaseUrl.replace(/[?&]ssl-mode=[^&]+/g, "").replace(/[?&]ssl=[^&]+/g, "");
  const isLocal = cleanUri.includes("127.0.0.1") || cleanUri.includes("localhost");

  const conn = await mysql.createConnection({
    uri: cleanUri,
    charset: "utf8mb4",
    ssl: isLocal ? undefined : { minVersion: "TLSv1.2", rejectUnauthorized: true },
  });

  try {
    return await generateSqlDumpFromConnection(conn);
  } finally {
    await conn.end();
  }
}

async function main() {
  const dbUrl = requireEnv("DATABASE_URL");
  const outLocalIdx = process.argv.indexOf("--out");
  const outLocalPath = outLocalIdx !== -1 ? process.argv[outLocalIdx + 1] : null;

  console.log("[Backup] Starting logical export over TLS (utf8mb4)...");
  const { sql, tableCount } = await generateSqlDump(dbUrl);
  const compressed = zlib.gzipSync(Buffer.from(sql, "utf8"), { level: 9 });
  console.log(`[Backup] Exported ${tableCount} tables (${compressed.length} bytes gzipped).`);

  if (outLocalPath) {
    fs.mkdirSync(path.dirname(path.resolve(outLocalPath)), { recursive: true });
    fs.writeFileSync(outLocalPath, compressed);
    console.log(`[Backup] Saved local archive to: ${outLocalPath}`);
    return;
  }

  const endpoint = requireEnv("B2_BACKUP_ENDPOINT");
  const region = requireEnv("B2_BACKUP_REGION");
  const bucket = requireEnv("B2_BACKUP_BUCKET_NAME");
  const accessKeyId = requireEnv("B2_BACKUP_KEY_ID");
  const secretAccessKey = requireEnv("B2_BACKUP_APPLICATION_KEY");

  if (process.env.B2_BUCKET_NAME && bucket === process.env.B2_BUCKET_NAME) {
    throw new Error("B2_BACKUP_BUCKET_NAME must be a separate private bucket from B2_BUCKET_NAME");
  }

  const s3 = new S3Client({
    endpoint,
    region,
    credentials: { accessKeyId, secretAccessKey },
  });

  // Verify the backup bucket is strictly private before uploading sensitive data (emails + password hashes)
  const acl = await s3.send(new GetBucketAclCommand({ Bucket: bucket }));
  const isPublicAcl = (acl.Grants || []).some((g) => {
    const uri = g.Grantee?.URI || "";
    return uri.includes("AllUsers") || uri.includes("AuthenticatedUsers");
  });
  if (isPublicAcl) {
    throw new Error(`Security abort: B2_BACKUP_BUCKET_NAME (${bucket}) has public ACL grants. Backup bucket MUST be private.`);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const key = `backups/gita-db-${stamp}.sql.gz`;

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: compressed,
      ContentType: "application/gzip",
      ServerSideEncryption: "AES256", // Enforce Server-Side Encryption (SSE-B2 AES-256)
    })
  );
  console.log(`[Backup] Uploaded encrypted (SSE-B2 AES256) archive to private B2 backup bucket under key: ${key}`);

  // Enforce 30-day retention policy
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const listed = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: "backups/" }));
  let pruned = 0;
  for (const obj of listed.Contents || []) {
    if (obj.Key && obj.LastModified && obj.LastModified < cutoff) {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: obj.Key }));
      pruned++;
    }
  }
  console.log(`[Backup] Retention check complete. Pruned ${pruned} backups older than ${RETENTION_DAYS} days.`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  main().catch((err) => {
    console.error("[Backup] Failed:", err.code || err.message);
    process.exit(1);
  });
}
