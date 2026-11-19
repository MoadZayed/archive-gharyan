import mysql from "mysql2/promise";
import zlib from "node:zlib";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { S3Client, PutObjectCommand, ListObjectsV2Command, DeleteObjectCommand } from "@aws-sdk/client-s3";

const RETENTION_DAYS = 30;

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
 * Exports all tables and rows from a connection into a UTF-8 (utf8mb4) SQL dump
 * using mysql2's official `mysql.escape()` serializer so Arabic text, single/double quotes,
 * backslashes, 4-byte emojis, NULLs, and multi-kilobyte texts round-trip losslessly.
 */
export async function generateSqlDumpFromConnection(conn) {
  const lines = [
    "-- GITA TiDB Cloud Logical Backup (utf8mb4)",
    `-- Generated at: ${new Date().toISOString()}`,
    "SET NAMES utf8mb4;",
    "SET FOREIGN_KEY_CHECKS = 0;",
    "",
  ];

  const [tableRows] = await conn.query(
    `SELECT table_name AS tableName FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name`
  );

  for (const row of tableRows) {
    const tableName = row.tableName || row.TABLE_NAME || Object.values(row)[0];
    const [createRows] = await conn.query(`SHOW CREATE TABLE \`${tableName}\``);
    const createSql =
      createRows[0]["Create Table"] ||
      createRows[0]["CREATE TABLE"] ||
      Object.values(createRows[0])[1];

    lines.push(`-- Table: ${tableName}`);
    lines.push(`DROP TABLE IF EXISTS \`${tableName}\`;`);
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
    tableCount: tableRows.length,
  };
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

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const key = `backups/gita-db-${stamp}.sql.gz`;

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: compressed,
      ContentType: "application/gzip",
    })
  );
  console.log(`[Backup] Uploaded to B2 backup bucket under key: ${key}`);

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
