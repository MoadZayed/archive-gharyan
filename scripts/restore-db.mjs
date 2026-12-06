import mysql from "mysql2/promise";
import fs from "node:fs";
import {
  S3Client,
  ListObjectsV2Command,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { restoreSqlDumpToConnection } from "./verify-backup-restore.mjs";

/**
 * Restores the latest (or specified `--key` / `--file`) compressed SQL backup from Backblaze B2
 * into an isolated Staging database (`STAGING_DATABASE_URL` or `TEST_RESTORE_DATABASE_URL`).
 *
 * Examples:
 *   node --env-file=.env scripts/restore-db.mjs --dry-run
 *   node --env-file=.env scripts/restore-db.mjs
 *   node --env-file=.env scripts/restore-db.mjs --key backups/gita-db-2026-12-06T02-00-00-000Z.sql.gz
 *   node --env-file=.env scripts/restore-db.mjs --file backups/local-test.sql.gz
 */

const SAFE_TARGET_TOKENS = new Set(["staging", "stage", "restore", "test", "tmp", "sandbox", "dev"]);
const FORBIDDEN_TARGET_TOKENS = new Set(["prod", "production", "live", "main"]);

function parseDbEndpointIdentity(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid target database URL format (expected mysql://...)");
  }
  const dbName = parsed.pathname.replace(/^\/+/, "").split("/")[0]?.trim() || "";
  const host = parsed.hostname.toLowerCase();
  const port = parsed.port || "3306";
  return { host, port, dbName };
}

/**
 * Strict safety guard ensuring a restore NEVER targets production (`DATABASE_URL`).
 * Never includes credentials in thrown error messages.
 */
export function assertSafeStagingRestoreUrl(targetUrl, prodUrl, options = {}) {
  if (!targetUrl || !targetUrl.trim()) {
    throw new Error(
      "Missing target database URL: set STAGING_DATABASE_URL (or TEST_RESTORE_DATABASE_URL)"
    );
  }

  const targetInfo = parseDbEndpointIdentity(targetUrl);
  if (!targetInfo.dbName) {
    throw new Error("Unsafe restore target: database name is empty in URL path");
  }

  if (prodUrl && prodUrl.trim()) {
    if (targetUrl.trim() === prodUrl.trim()) {
      throw new Error(
        "Safety abort: STAGING_DATABASE_URL must never equal production DATABASE_URL"
      );
    }
    try {
      const prodInfo = parseDbEndpointIdentity(prodUrl);
      if (
        prodInfo.host === targetInfo.host &&
        prodInfo.port === targetInfo.port &&
        prodInfo.dbName.toLowerCase() === targetInfo.dbName.toLowerCase()
      ) {
        throw new Error(
          "Safety abort: STAGING_DATABASE_URL resolves to the exact same host/port/database as DATABASE_URL"
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Safety abort:")) {
        throw err;
      }
    }
  }

  const tokens = targetInfo.dbName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

  if (tokens.some((t) => FORBIDDEN_TARGET_TOKENS.has(t))) {
    throw new Error(
      `Safety abort: refusing to restore onto database "${targetInfo.dbName}" because its name indicates production`
    );
  }

  if (!options.allowCustomStagingName && !tokens.some((t) => SAFE_TARGET_TOKENS.has(t))) {
    throw new Error(
      `Safety abort: target database "${targetInfo.dbName}" must include an explicit non-prod token (staging, restore, test, sandbox, tmp)`
    );
  }

  const cleanUri = targetUrl
    .trim()
    .replace(/[?&]ssl-mode=[^&]+/g, "")
    .replace(/[?&]ssl=[^&]+/g, "");
  const isLocal =
    targetInfo.host === "127.0.0.1" ||
    targetInfo.host === "localhost" ||
    targetInfo.host === "::1";

  return {
    cleanUri,
    dbName: targetInfo.dbName,
    host: targetInfo.host,
    port: targetInfo.port,
    isLocal,
  };
}

/**
 * Picks the most recent `.sql.gz` backup object from a `ListObjectsV2` `Contents` array.
 */
export function pickLatestBackupObject(contents = []) {
  const candidates = contents.filter(
    (obj) =>
      obj &&
      typeof obj.Key === "string" &&
      obj.Key.startsWith("backups/") &&
      obj.Key.endsWith(".sql.gz") &&
      (obj.Size === undefined || obj.Size > 0)
  );

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => {
    const tA = a.LastModified ? new Date(a.LastModified).getTime() : 0;
    const tB = b.LastModified ? new Date(b.LastModified).getTime() : 0;
    if (tB !== tA) return tB - tA;
    return b.Key.localeCompare(a.Key);
  });

  return candidates[0];
}

async function streamToBuffer(body) {
  if (!body) throw new Error("Empty backup body returned from B2");
  if (Buffer.isBuffer(body)) return body;
  if (typeof body.transformToByteArray === "function") {
    const bytes = await body.transformToByteArray();
    return Buffer.from(bytes);
  }
  const chunks = [];
  for await (const chunk of body) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export async function downloadBackupFromB2({ s3Client, bucket, explicitKey }) {
  let targetKey = explicitKey?.trim() || "";

  if (!targetKey) {
    let continuationToken;
    const allObjects = [];
    do {
      const listResp = await s3Client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: "backups/",
          ContinuationToken: continuationToken,
        })
      );
      if (Array.isArray(listResp.Contents)) {
        allObjects.push(...listResp.Contents);
      }
      continuationToken = listResp.IsTruncated ? listResp.NextContinuationToken : undefined;
    } while (continuationToken);

    const latest = pickLatestBackupObject(allObjects);
    if (!latest) {
      throw new Error(`No backup archives (backups/*.sql.gz) found in bucket "${bucket}"`);
    }
    targetKey = latest.Key;
  }

  const getResp = await s3Client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: targetKey,
    })
  );

  const buffer = await streamToBuffer(getResp.Body);
  return {
    key: targetKey,
    buffer,
    sizeBytes: buffer.length,
  };
}

function requireEnv(name) {
  const val = process.env[name]?.trim();
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

function parseCliArgs(argv) {
  const args = {
    dryRun: argv.includes("--dry-run"),
    key: null,
    file: null,
    allowCustomStagingName: argv.includes("--allow-custom-staging-name"),
  };
  const keyIdx = argv.indexOf("--key");
  if (keyIdx !== -1 && argv[keyIdx + 1]) {
    args.key = argv[keyIdx + 1];
  }
  const fileIdx = argv.indexOf("--file");
  if (fileIdx !== -1 && argv[fileIdx + 1]) {
    args.file = argv[fileIdx + 1];
  }
  return args;
}

async function runCli() {
  const args = parseCliArgs(process.argv.slice(2));
  const rawTargetUrl =
    process.env.STAGING_DATABASE_URL?.trim() ||
    process.env.TEST_RESTORE_DATABASE_URL?.trim() ||
    "";
  const prodUrl = process.env.DATABASE_URL?.trim() || "";

  const target = assertSafeStagingRestoreUrl(rawTargetUrl, prodUrl, {
    allowCustomStagingName: args.allowCustomStagingName,
  });
  console.log(
    `[Restore] Target verified: host=${target.host}:${target.port} db=${target.dbName} (TLS=${!target.isLocal})`
  );

  let archiveBuffer;
  let sourceLabel;

  if (args.file) {
    if (!fs.existsSync(args.file)) {
      throw new Error(`Local backup file not found: ${args.file}`);
    }
    archiveBuffer = fs.readFileSync(args.file);
    sourceLabel = `local:${args.file}`;
  } else {
    const endpoint = requireEnv("B2_BACKUP_ENDPOINT");
    const region = requireEnv("B2_BACKUP_REGION");
    const bucket = requireEnv("B2_BACKUP_BUCKET_NAME");
    const accessKeyId = requireEnv("B2_BACKUP_KEY_ID");
    const secretAccessKey = requireEnv("B2_BACKUP_APPLICATION_KEY");

    const normalizedEndpoint = endpoint.startsWith("http") ? endpoint : `https://${endpoint}`;
    const s3 = new S3Client({
      region,
      endpoint: normalizedEndpoint,
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: true,
    });

    if (args.dryRun && !args.key) {
      const listResp = await s3.send(
        new ListObjectsV2Command({ Bucket: bucket, Prefix: "backups/" })
      );
      const latest = pickLatestBackupObject(listResp.Contents || []);
      if (!latest) {
        throw new Error(`No backup archives found in B2 bucket "${bucket}"`);
      }
      console.log(
        `[Restore][DryRun] Latest B2 backup ready: key=${latest.Key} (${latest.Size ?? "?"} bytes). Skipping SQL execution.`
      );
      return;
    }

    const downloaded = await downloadBackupFromB2({
      s3Client: s3,
      bucket,
      explicitKey: args.key,
    });
    archiveBuffer = downloaded.buffer;
    sourceLabel = `b2://${bucket}/${downloaded.key}`;
  }

  console.log(`[Restore] Loaded archive from ${sourceLabel} (${archiveBuffer.length} bytes)`);

  if (args.dryRun) {
    console.log("[Restore][DryRun] Dry-run enabled; skipping SQL execution on target database.");
    return;
  }

  const conn = await mysql.createConnection({
    uri: target.cleanUri,
    charset: "utf8mb4",
    ssl: target.isLocal ? undefined : { minVersion: "TLSv1.2", rejectUnauthorized: true },
    multipleStatements: false,
  });

  try {
    console.log(`[Restore] Restoring SQL dump into "${target.dbName}"...`);
    const checksums = await restoreSqlDumpToConnection(conn, archiveBuffer);
    const tableNames = Object.keys(checksums);
    console.log(`[Restore] Successfully restored ${tableNames.length} tables:`);
    for (const [tableName, info] of Object.entries(checksums)) {
      console.log(`  - ${tableName}: ${info.rowCount} rows | sha256=${info.sha256}`);
    }
  } finally {
    await conn.end();
  }

  console.log("[Restore] Staging restore completed and verified successfully.");
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/")}`) {
  runCli().catch((err) => {
    console.error("[Restore] Failed:", err?.code || err?.message || "Unknown error");
    process.exit(1);
  });
}
