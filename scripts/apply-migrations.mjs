import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";

/**
 * Safe Ordered SQL Migration Runner for GITA (`0010`, then `0012`..`0018+`, skipping `0011`):
 * - Tracks applied migrations in `_gita_migrations` (`name`, `sha256`, `appliedAt`).
 * - Skips optional contract migration `0011_multi_college_contract_optional.sql` automatically.
 * - Normalizes TiDB-specific `ADD COLUMN IF NOT EXISTS` for MySQL 8.0 compatibility and tolerates
 *   already-existing additive columns/indexes/FKs (`1060`, `1061`, `1826`), while STOPPING IMMEDIATELY
 *   at the very first real SQL/schema/data error (`يتوقف عند أول خطأ`).
 * - Production Protection Guard: refuses to execute against `DATABASE_URL` (or any non-staging target)
 *   without explicit `--confirm-production` (or `--dry-run` for read-only inspection).
 *
 * Usage:
 *   npm run db:migrate:dry
 *   npm run db:migrate:staging
 *   npm run db:migrate -- --confirm-production
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DEFAULT_MIGRATIONS_DIR = path.resolve(
  __dirname,
  "..",
  "drizzle",
  "migrations"
);

const SKIPPED_OPTIONAL_MIGRATIONS = new Set([
  "0011_multi_college_contract_optional.sql",
]);

const FORBIDDEN_STAGING_TOKENS = new Set(["prod", "production", "live", "main"]);

function parseDbUrlMeta(rawUrl) {
  let parsed;
  try {
    parsed = new URL((rawUrl || "").trim());
  } catch {
    throw new Error("Invalid database URL format (expected mysql://...)");
  }
  const dbName = parsed.pathname.replace(/^\/+/, "").split("/")[0]?.trim() || "";
  const host = parsed.hostname.toLowerCase();
  const port = parsed.port || "3306";
  const isLocal =
    host === "127.0.0.1" || host === "localhost" || host === "::1";
  const cleanUri = rawUrl
    .trim()
    .replace(/[?&]ssl-mode=[^&]+/g, "")
    .replace(/[?&]ssl=[^&]+/g, "");
  return { host, port, dbName, isLocal, cleanUri };
}

/**
 * Discovers ordered `.sql` migrations (`0010`, `0012`..`0018`, ...) while skipping `0011`.
 */
export function discoverOrderedMigrations(migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }
  const entries = fs
    .readdirSync(migrationsDir)
    .filter((f) => /^\d{4}_.+\.sql$/i.test(f))
    .sort((a, b) => a.localeCompare(b));

  const runnable = [];
  const skippedOptional = [];
  for (const name of entries) {
    if (SKIPPED_OPTIONAL_MIGRATIONS.has(name)) {
      skippedOptional.push(name);
      continue;
    }
    const fullPath = path.join(migrationsDir, name);
    const sql = fs.readFileSync(fullPath, "utf8");
    const sha256 = crypto.createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");
    runnable.push({ name, fullPath, sql, sha256 });
  }
  return { runnable, skippedOptional };
}

/**
 * Splits a `.sql` migration file into individual executable SQL statements,
 * stripping `--` line comments and `/* ... *\/` block comments safely outside string literals.
 */
export function splitSqlStatements(sqlText) {
  const statements = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let i = 0;

  while (i < sqlText.length) {
    const ch = sqlText[i];
    const next = sqlText[i + 1];

    if (!inSingle && !inDouble && !inBacktick) {
      if (ch === "-" && next === "-") {
        while (i < sqlText.length && sqlText[i] !== "\n") i++;
        continue;
      }
      if (ch === "/" && next === "*") {
        i += 2;
        while (
          i < sqlText.length &&
          !(sqlText[i] === "*" && sqlText[i + 1] === "/")
        ) {
          i++;
        }
        i += 2;
        continue;
      }
      if (ch === ";") {
        const trimmed = current.trim();
        if (trimmed) statements.push(trimmed);
        current = "";
        i++;
        continue;
      }
    }

    if (ch === "'" && !inDouble && !inBacktick) {
      if (sqlText[i - 1] !== "\\") inSingle = !inSingle;
    } else if (ch === '"' && !inSingle && !inBacktick) {
      if (sqlText[i - 1] !== "\\") inDouble = !inDouble;
    } else if (ch === "`" && !inSingle && !inDouble) {
      inBacktick = !inBacktick;
    }

    current += ch;
    i++;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

/**
 * Normalizes TiDB's `ADD COLUMN IF NOT EXISTS` into standard SQL `ADD COLUMN`
 * so migrations execute cleanly on both TiDB Cloud and MySQL 8.0.
 */
export function normalizeStatementForMysqlAndTidb(stmt) {
  return stmt.replace(/\bADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\b/gi, "ADD COLUMN");
}

async function launchColumnExists(connection, statement) {
  const match = statement.match(/^ALTER\s+TABLE\s+(\w+)\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+(\w+)\s+(TIMESTAMP|VARCHAR\((\d+)\))\s+NULL$/i);
  if (!match) throw new Error("Expected one nullable column in launch migration");
  const [rows] = await connection.query(
    "SELECT DATA_TYPE AS type, CHARACTER_MAXIMUM_LENGTH AS length, IS_NULLABLE AS nullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?",
    [match[1], match[2]]
  );
  const [existing] = rows;
  if (!existing) return false;
  const expectedType = match[4] ? "varchar" : "timestamp";
  if (existing.type.toLowerCase() !== expectedType || existing.nullable !== "YES" || (match[4] && Number(existing.length) !== Number(match[4]))) {
    throw new Error(`Unexpected definition for ${match[1]}.${match[2]}`);
  }
  return true;
}

function isBenignAlreadyExistsDdlError(stmt, err) {
  const errno = Number(err?.errno || 0);
  const code = String(err?.code || "");
  const upper = stmt.trim().toUpperCase();
  const isAdditiveDdl =
    upper.startsWith("ALTER TABLE") ||
    upper.startsWith("CREATE INDEX") ||
    upper.startsWith("CREATE UNIQUE INDEX");
  if (!isAdditiveDdl) return false;

  // 1060 = ER_DUP_FIELDNAME, 1061 = ER_DUP_KEYNAME, 1826 = ER_FK_DUP_NAME, 1022/121 = duplicate FK key
  if (
    errno === 1060 ||
    errno === 1061 ||
    errno === 1826 ||
    code === "ER_DUP_FIELDNAME" ||
    code === "ER_DUP_KEYNAME" ||
    code === "ER_FK_DUP_NAME"
  ) {
    return true;
  }
  if (
    (errno === 1005 || errno === 1022) &&
    /duplicate|already exists/i.test(String(err?.message || ""))
  ) {
    return true;
  }
  return false;
}

/**
 * Enforces production safety guard:
 * - `--dry-run` is always allowed (read-only).
 * - `--staging` uses `STAGING_DATABASE_URL` and verifies it does NOT match `DATABASE_URL` or contain `prod`/`live`/`main`.
 * - Default mode uses `DATABASE_URL` and REQUIRES explicit `--confirm-production` (or `CONFIRM_PRODUCTION_MIGRATION=YES`)
 *   before applying any changes! Never echoes credentials in errors.
 */
export function resolveAndAuthorizeMigrationTarget(options = {}) {
  const {
    env = process.env,
    staging = false,
    dryRun = false,
    confirmProduction = false,
    explicitTargetUrl,
  } = options;

  if (staging) {
    const stagingUrl = (explicitTargetUrl || env.STAGING_DATABASE_URL || "").trim();
    if (!stagingUrl) {
      throw new Error(
        "Missing STAGING_DATABASE_URL: set STAGING_DATABASE_URL to run staging migrations"
      );
    }
    const meta = parseDbUrlMeta(stagingUrl);
    if (!meta.dbName) {
      throw new Error("Invalid STAGING_DATABASE_URL: database name is empty");
    }
    if (env.DATABASE_URL?.trim()) {
      const prodMeta = parseDbUrlMeta(env.DATABASE_URL);
      if (
        prodMeta.host === meta.host &&
        prodMeta.port === meta.port &&
        prodMeta.dbName.toLowerCase() === meta.dbName.toLowerCase()
      ) {
        throw new Error(
          "Safety abort: STAGING_DATABASE_URL points to the exact same database as production DATABASE_URL"
        );
      }
    }
    const nameTokens = meta.dbName
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean);
    if (nameTokens.some((t) => FORBIDDEN_STAGING_TOKENS.has(t))) {
      throw new Error(
        `Safety abort: refusing --staging migration on production-named database "${meta.dbName}"`
      );
    }
    return { ...meta, mode: "staging" };
  }

  const targetUrl = (explicitTargetUrl || env.DATABASE_URL || "").trim();
  if (!targetUrl) {
    throw new Error("Missing DATABASE_URL environment variable");
  }
  const meta = parseDbUrlMeta(targetUrl);
  if (!meta.dbName) {
    throw new Error("Invalid DATABASE_URL: database name is empty");
  }

  const envConfirmed =
    String(env.CONFIRM_PRODUCTION_MIGRATION || "").trim().toUpperCase() === "YES";

  if (!dryRun && !confirmProduction && !envConfirmed) {
    throw new Error(
      `Production protection guard: refusing to apply migrations on database "${meta.dbName}" (${meta.host}) without explicit confirmation. Run with --dry-run first, then pass --confirm-production.`
    );
  }

  return { ...meta, mode: "production" };
}

/**
 * Applies pending migrations in strict order (`0010`, then `0012`..`0018+`, skipping `0011`)
 * and stops immediately on the first error.
 */
export async function applyPendingMigrations({
  connection,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
  migrationsList,
  dryRun = false,
  logger = console,
}) {
  const discovered = migrationsList
    ? { runnable: migrationsList, skippedOptional: [] }
    : discoverOrderedMigrations(migrationsDir);

  if (!dryRun) {
    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`_gita_migrations\` (
        \`name\` VARCHAR(255) NOT NULL PRIMARY KEY,
        \`sha256\` CHAR(64) NOT NULL,
        \`appliedAt\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  let recorded = new Map();
  try {
    const [rows] = await connection.query(
      "SELECT `name`, `sha256` FROM `_gita_migrations`"
    );
    recorded = new Map(rows.map((r) => [r.name, r.sha256]));
  } catch (err) {
    // In `--dry-run` before `_gita_migrations` exists, ER_NO_SUCH_TABLE (1146) means 0 recorded migrations
    if (Number(err?.errno) !== 1146 && err?.code !== "ER_NO_SUCH_TABLE") {
      throw err;
    }
  }

  const alreadyApplied = [];
  const pending = [];
  for (const m of discovered.runnable) {
    if (recorded.has(m.name)) {
      const normalizedSql = m.sql.replace(/\r\n/g, "\n");
      const acceptedHashes = [
        m.sha256,
        crypto.createHash("sha256").update(normalizedSql).digest("hex"),
        crypto.createHash("sha256").update(normalizedSql.replace(/\n/g, "\r\n")).digest("hex"),
      ];
      if (!acceptedHashes.includes(recorded.get(m.name))) {
        throw new Error("Migration checksum mismatch: " + m.name);
      }
      alreadyApplied.push(m.name);
    } else {
      pending.push(m);
    }
  }

  if (dryRun) {
    return {
      dryRun: true,
      skippedOptional: discovered.skippedOptional,
      alreadyApplied,
      pending: pending.map((m) => m.name),
      appliedNow: [],
    };
  }

  const appliedNow = [];
  for (const migration of pending) {
    const statements = splitSqlStatements(migration.sql);
    logger.log(`➡️ Applying ${migration.name} (${statements.length} statements)...`);

    for (let idx = 0; idx < statements.length; idx++) {
      const normalizedStmt = normalizeStatementForMysqlAndTidb(statements[idx]);
      try {
        if (migration.name === "0021_launch_terms_support.sql" && await launchColumnExists(connection, statements[idx])) {
          logger.log(`   ℹ️ [${migration.name} #${idx + 1}] Column already present; skipping ADD.`);
          continue;
        }
        // Legacy 0010 contains backfills. Preserve existing rows under the launch policy.
        const backfill = normalizedStmt.match(/^UPDATE\s+(`\w+`)\s+SET\s+`collegeId`\s*=\s*1\s+WHERE\s+([\s\S]+)$/i);
        if (backfill) {
          const [rows] = await connection.query(`SELECT COUNT(*) AS affected FROM ${backfill[1]} WHERE ${backfill[2]}`);
          if (Number(rows[0].affected) > 0) {
            throw new Error("Legacy college backfill requires a separate data migration decision");
          }
          continue;
        }
        await connection.query(normalizedStmt);
      } catch (err) {
        if (isBenignAlreadyExistsDdlError(normalizedStmt, err) &&
          (migration.name !== "0021_launch_terms_support.sql" || await launchColumnExists(connection, statements[idx]))) {
          logger.log(
            `   ℹ️ [${migration.name} #${idx + 1}] Already exists in schema; continuing.`
          );
          continue;
        }
        // STOP IMMEDIATELY AT THE VERY FIRST ERROR
        const wrapped = new Error(
          `Migration ${migration.name} failed at statement #${idx + 1}: ${
            err?.message || String(err)
          }`
        );
        wrapped.cause = err;
        wrapped.failedMigration = migration.name;
        wrapped.failedStatementIndex = idx + 1;
        wrapped.appliedBeforeFailure = [...appliedNow];
        throw wrapped;
      }
    }

    await connection.query(
      "INSERT INTO `_gita_migrations` (`name`, `sha256`) VALUES (?, ?)",
      [migration.name, migration.sha256]
    );
    appliedNow.push(migration.name);
    logger.log(`✅ Completed ${migration.name}`);
  }

  return {
    dryRun: false,
    skippedOptional: discovered.skippedOptional,
    alreadyApplied,
    pending: pending.map((m) => m.name),
    appliedNow,
  };
}

function parseCliArgs(argv) {
  const expected = argv.find(arg => arg.startsWith("--expect-pending="));
  return {
    dryRun: argv.includes("--dry-run"),
    staging: argv.includes("--staging"),
    confirmProduction: argv.includes("--confirm-production"),
    expectPending: expected?.slice("--expect-pending=".length).split(","),
  };
}

async function runCli() {
  const args = parseCliArgs(process.argv.slice(2));
  const target = resolveAndAuthorizeMigrationTarget(args);

  const conn = await mysql.createConnection({
    uri: target.cleanUri,
    multipleStatements: false,
    ...(target.isLocal
      ? {}
      : { ssl: { minVersion: "TLSv1.2", rejectUnauthorized: true } }),
  });

  try {
    if (args.expectPending && !args.dryRun) {
      const inspection = await applyPendingMigrations({ connection: conn, dryRun: true });
      if (inspection.pending.join(",") !== args.expectPending.join(",")) {
        throw new Error("Pending migration list differs from the reviewed list");
      }
    }
    const result = await applyPendingMigrations({
      connection: conn,
      dryRun: args.dryRun,
    });

    if (args.dryRun) {
      console.log(
        `🔍 [Dry-Run] Target=${target.mode} (${target.dbName}) | Recorded=${result.alreadyApplied.length} | Pending=${result.pending.length} | SkippedOptional=${result.skippedOptional.join(",") || "none"}`
      );
      for (const name of result.pending) {
        console.log(`   • Pending: ${name}`);
      }
      for (const name of result.alreadyApplied) console.log(`   • Recorded: ${name}`);
    } else {
      console.log(
        `🎉 Migrations complete on ${target.mode} (${target.dbName}): newly applied ${result.appliedNow.length}, previously applied ${result.alreadyApplied.length}, skipped optional: ${result.skippedOptional.join(",") || "none"}`
      );
    }
  } finally {
    await conn.end();
  }
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  runCli().catch((err) => {
    // Driver messages can contain connection identities or SQL data. Never print them.
    console.error(`❌ [db:migrate] Failed${err?.failedMigration ? ` at ${err.failedMigration} statement #${err.failedStatementIndex}` : ""}; code=${/^[A-Z0-9_]+$/.test(err?.code || "") ? err.code : "MIGRATION_CHECK_FAILED"}`);
    process.exit(1);
  });
}
