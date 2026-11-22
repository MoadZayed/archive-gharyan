import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import crypto from "node:crypto";
import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { eq } from "drizzle-orm";
import * as schema from "../../drizzle/schema";
import {
  consumeProfessorInviteCodeAtomically,
  extractInviteCodePrefix,
  generateCryptographicInviteCode,
  hashInviteCode,
} from "../inviteCodes";

const MYSQLD_CANDIDATES = [
  process.env.MYSQLD_PATH,
  "C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysqld.exe",
  "C:\\Program Files\\MySQL\\MySQL Server 8.4\\bin\\mysqld.exe",
  "/usr/sbin/mysqld",
  "/usr/bin/mysqld",
].filter(Boolean) as string[];

function findMysqldBinary(): string | null {
  for (const candidate of MYSQLD_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function isLocalHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

/**
 * Strict safety guard for `TEST_DATABASE_URL` (e.g. a temporary TiDB Cloud or MySQL test DB):
 * - Database name in URL pathname MUST be non-empty and MUST contain the word `test` (case-insensitive).
 * - Immediately refuses execution if pointing at any database whose name does not contain `test`.
 */
export function assertSafeTestDatabaseUrl(rawUrl: string): {
  cleanUrl: string;
  dbName: string;
  isLocal: boolean;
} {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Refusing to run integration tests: TEST_DATABASE_URL is not a valid URL");
  }

  const dbName = parsed.pathname.replace(/^\/+/, "").split("/")[0]?.trim() || "";
  if (!dbName || !/test/i.test(dbName)) {
    throw new Error(
      `Refusing to run integration tests against non-test database "${dbName || "(empty)"}": database name MUST contain "test"`
    );
  }

  const cleanUrl = rawUrl
    .trim()
    .replace(/[?&]ssl-mode=[^&]+/g, "")
    .replace(/[?&]ssl=[^&]+/g, "");

  return {
    cleanUrl,
    dbName,
    isLocal: isLocalHost(parsed.hostname),
  };
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForMysqlReady(port: number, timeoutMs = 25_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastErr: unknown = null;
  while (Date.now() < deadline) {
    try {
      const conn = await mysql.createConnection({
        host: "127.0.0.1",
        port,
        user: "root",
        connectTimeout: 2000,
      });
      await conn.query("SELECT 1");
      await conn.end();
      return;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 350));
    }
  }
  throw new Error(`Ephemeral mysqld did not become ready in time: ${String(lastErr)}`);
}

// Always validate TEST_DATABASE_URL safety guard (runs in every environment, including CI)
describe("TEST_DATABASE_URL safety guard", () => {
  it("يرفض أي قاعدة بيانات لا يحوي اسمها كلمة test ويقبل فقط قواعد الاختبار المؤقتة", () => {
    expect(() =>
      assertSafeTestDatabaseUrl("mysql://user:pass@gateway01.eu-central-1.prod.aws.tidbcloud.com:4000/gita_prod")
    ).toThrow(/MUST contain "test"/i);

    expect(() =>
      assertSafeTestDatabaseUrl("mysql://user:pass@gateway01.eu-central-1.prod.aws.tidbcloud.com:4000/archive")
    ).toThrow(/MUST contain "test"/i);

    expect(() =>
      assertSafeTestDatabaseUrl("mysql://user:pass@127.0.0.1:3306/")
    ).toThrow(/MUST contain "test"/i);

    const okTidb = assertSafeTestDatabaseUrl(
      "mysql://user:pass@gateway01.eu-central-1.prod.aws.tidbcloud.com:4000/gita_tidb_test_tmp"
    );
    expect(okTidb.dbName).toBe("gita_tidb_test_tmp");
    expect(okTidb.isLocal).toBe(false);

    const okLocal = assertSafeTestDatabaseUrl("mysql://root@127.0.0.1:3306/my_test_db");
    expect(okLocal.dbName).toBe("my_test_db");
    expect(okLocal.isLocal).toBe(true);
  });
});

const rawExternalTestUrl = process.env.TEST_DATABASE_URL?.trim();
// Enforce safety guard immediately at module load if TEST_DATABASE_URL was provided!
const validatedExternalTestDb = rawExternalTestUrl
  ? assertSafeTestDatabaseUrl(rawExternalTestUrl)
  : null;

const mysqldPath = findMysqldBinary();
const canRunRealMysql = Boolean(validatedExternalTestDb || mysqldPath);

describe.skipIf(!canRunRealMysql)("Real MySQL / TiDB Integration Tests (drizzle-kit push, concurrency & unique constraints)", () => {
  let mysqldProc: ChildProcess | null = null;
  let tempDataDir: string | null = null;
  let pool: mysql.Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let testDbUrl = "";
  let isRemoteSsl = false;
  let pushedTables: string[] = [];
  const runTag = crypto.randomBytes(4).toString("hex");

  beforeAll(async () => {
    if (validatedExternalTestDb) {
      // Safe temporary TiDB Cloud or external MySQL test database (name guaranteed to contain "test")
      testDbUrl = validatedExternalTestDb.cleanUrl;
      isRemoteSsl = !validatedExternalTestDb.isLocal;
    } else if (mysqldPath) {
      const dbName = `gita_test_${runTag}`;
      const port = await getFreePort();
      tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "gita-mysql-it-"));
      const dataSubdir = path.join(tempDataDir, "data");
      fs.mkdirSync(dataSubdir, { recursive: true });

      // Initialize a brand-new isolated MySQL 8 data directory (zero impact on host MySQL80 service)
      execFileSync(
        mysqldPath,
        [
          "--initialize-insecure",
          `--datadir=${dataSubdir}`,
          "--console",
        ],
        { stdio: "pipe", timeout: 30_000 }
      );

      mysqldProc = spawn(
        mysqldPath,
        [
          `--datadir=${dataSubdir}`,
          `--port=${port}`,
          "--bind-address=127.0.0.1",
          "--mysqlx=0",
          "--skip-networking=0",
          "--innodb-flush-log-at-trx-commit=2",
        ],
        { stdio: "pipe" }
      );

      await waitForMysqlReady(port);

      const adminConn = await mysql.createConnection({
        host: "127.0.0.1",
        port,
        user: "root",
      });
      await adminConn.query(`CREATE DATABASE \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await adminConn.end();

      testDbUrl = `mysql://root@127.0.0.1:${port}/${dbName}`;
      isRemoteSsl = false;
    }

    // Push Drizzle schema from `drizzle/schema.ts` onto the temporary test database ONLY
    const drizzleBin = path.resolve(
      process.cwd(),
      "node_modules",
      ".bin",
      process.platform === "win32" ? "drizzle-kit.cmd" : "drizzle-kit"
    );
    execFileSync(drizzleBin, ["push", "--force"], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: testDbUrl },
      stdio: "pipe",
      timeout: 60_000,
      shell: process.platform === "win32",
    });

    pool = mysql.createPool({
      uri: testDbUrl,
      connectionLimit: 20,
      waitForConnections: true,
      ...(isRemoteSsl
        ? { ssl: { minVersion: "TLSv1.2", rejectUnauthorized: true } }
        : {}),
    });
    db = drizzle(pool as any, { schema, mode: "default" });

    const [rows] = (await pool.query("SHOW TABLES")) as any;
    pushedTables = rows.map((r: Record<string, string>) => Object.values(r)[0]).sort();
    console.log(`[Real MySQL] drizzle-kit push created ${pushedTables.length} tables:`, pushedTables.join(", "));
  }, 90_000);

  afterAll(async () => {
    try {
      if (pool) await pool.end();
    } catch {}
    if (mysqldProc && !mysqldProc.killed) {
      mysqldProc.kill();
      await new Promise((r) => setTimeout(r, 800));
    }
    if (tempDataDir) {
      try {
        fs.rmSync(tempDataDir, { recursive: true, force: true });
      } catch {}
    }
  }, 30_000);

  it("1) يطبّق drizzle-kit push بنجاح على قاعدة MySQL فاضية وينشئ كامل جداول schema.ts الـ 22", () => {
    const lowerTables = pushedTables.map((t) => t.toLowerCase());
    expect(lowerTables.length).toBe(22);
    for (const expected of [
      "users",
      "students",
      "academicfiles",
      "filevotes",
      "comments",
      "favorites",
      "semestervotes",
      "usercourses",
      "studentcourses",
      "loginattempts",
      "semesters",
      "notifications",
      "announcements",
      "aijobs",
      "adminnotifications",
      "collections",
      "collectionitems",
      "reviews",
      "citations",
      "apikeys",
      "professorinvitecodes",
      "adminauthstate",
    ]) {
      expect(lowerTables).toContain(expected);
    }
  });

  it("2) يستهلك كود دعوة الأستاذ بشكل ذري تحت التزامن الحقيقي في MySQL (10 طلبات متزامنة = فائز واحد فقط)", async () => {
    const rawCode = generateCryptographicInviteCode();
    const codeHash = hashInviteCode(rawCode);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await db.insert(schema.professorInviteCodes).values({
      code: null,
      codeHash,
      codePrefix: extractInviteCodePrefix(rawCode),
      status: "active",
      expiresAt,
      createdByAdmin: "mysql-it-admin",
    });

    const results = await Promise.all(
      Array.from({ length: 10 }, () => consumeProfessorInviteCodeAtomically(db, rawCode))
    );

    const winners = results.filter((r) => r.consumed);
    const losers = results.filter((r) => !r.consumed);
    expect(winners.length).toBe(1);
    expect(losers.length).toBe(9);

    const [row] = await db
      .select()
      .from(schema.professorInviteCodes)
      .where(eq(schema.professorInviteCodes.codeHash, codeHash))
      .limit(1);
    expect(row.status).toBe("used");
    expect(row.usedAt).not.toBeNull();
  });

  it("3) يفرض قيود التفرد الحقيقية في MySQL ويسمح بتعدد NULL للأساتذة بلا بريد أو رقم قيد", async () => {
    const u1 = `dr.mysql_1_${runTag}`;
    const u2 = `dr.mysql_2_${runTag}`;
    const sid1 = `20${Math.floor(100000 + Math.random() * 899999)}`;
    const sid2 = `21${Math.floor(100000 + Math.random() * 899999)}`;
    const email1 = `dup.${runTag}@gu.edu.ly`;

    await db.insert(schema.students).values({
      studentID: null,
      teacherUsername: u1,
      email: null,
      fullName: "د. أول",
      role: "professor",
      passwordHash: "hash1",
      verificationStatus: "VERIFIED",
      registrationStatus: "approved",
      isApproved: true,
    });
    await db.insert(schema.students).values({
      studentID: null,
      teacherUsername: u2,
      email: null,
      fullName: "د. ثاني",
      role: "professor",
      passwordHash: "hash2",
      verificationStatus: "VERIFIED",
      registrationStatus: "approved",
      isApproved: true,
    });

    await expect(
      db.insert(schema.students).values({
        studentID: null,
        teacherUsername: u1,
        email: null,
        fullName: "د. مكرر",
        role: "professor",
        passwordHash: "hash3",
      })
    ).rejects.toThrow();

    await db.insert(schema.students).values({
      studentID: sid1,
      teacherUsername: null,
      email: email1,
      fullName: "طالب أول",
      role: "student",
      passwordHash: "hash4",
    });

    await expect(
      db.insert(schema.students).values({
        studentID: sid1,
        teacherUsername: null,
        email: `other.${runTag}@gu.edu.ly`,
        fullName: "طالب مكرر",
        role: "student",
        passwordHash: "hash5",
      })
    ).rejects.toThrow();

    await expect(
      db.insert(schema.students).values({
        studentID: sid2,
        teacherUsername: null,
        email: email1,
        fullName: "طالب ببريد مكرر",
        role: "student",
        passwordHash: "hash6",
      })
    ).rejects.toThrow();
  });

  it("4) يحرّر رقم القيد والبريد في MySQL الحقيقي عند رفض أو حذف طالب، ويخزّن التعليقات الخام وpasswordChangedAt بدقة", async () => {
    const reusableId = `22${Math.floor(100000 + Math.random() * 899999)}`;
    const reusableEmail = `freed.${runTag}@gu.edu.ly`;

    const [ins1] = await db.insert(schema.students).values({
      studentID: reusableId,
      email: reusableEmail,
      fullName: "طالب معلّق سيُرفض",
      role: "student",
      passwordHash: "hashA",
      registrationStatus: "pending",
      verificationStatus: "PENDING",
      isApproved: false,
    });
    const firstId = Number((ins1 as any).insertId);

    await db
      .update(schema.students)
      .set({
        archivedStudentID: reusableId,
        archivedEmail: reusableEmail,
        studentID: null,
        email: null,
        registrationStatus: "rejected",
        verificationStatus: "REJECTED",
        isApproved: false,
        rejectionReason: "بيانات غير صحيحة",
      })
      .where(eq(schema.students.id, firstId));

    const [ins2] = await db.insert(schema.students).values({
      studentID: reusableId,
      email: reusableEmail,
      fullName: "طالب ثانٍ بنفس الرقم",
      role: "student",
      passwordHash: "hashB",
      registrationStatus: "pending",
      verificationStatus: "PENDING",
      isApproved: false,
    });
    const secondId = Number((ins2 as any).insertId);
    expect(secondId).toBeGreaterThan(firstId);

    const changedAt = new Date();
    await db
      .update(schema.students)
      .set({
        archivedStudentID: reusableId,
        archivedEmail: reusableEmail,
        studentID: null,
        email: null,
        deletedAt: new Date(),
        passwordChangedAt: changedAt,
      })
      .where(eq(schema.students.id, secondId));

    const [storedSecond] = await db
      .select({ passwordChangedAt: schema.students.passwordChangedAt })
      .from(schema.students)
      .where(eq(schema.students.id, secondId))
      .limit(1);
    expect(storedSecond.passwordChangedAt).toBeInstanceOf(Date);

    const [ins3] = await db.insert(schema.students).values({
      studentID: reusableId,
      email: reusableEmail,
      fullName: "طالب ثالث بعد الحذف الناعم",
      role: "student",
      passwordHash: "hashC",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
    });
    const thirdId = Number((ins3 as any).insertId);
    expect(thirdId).toBeGreaterThan(secondId);

    const [fileIns] = await db.insert(schema.academicFiles).values({
      fileName: "test.pdf",
      fileType: "summary",
      subject: "CS101",
      year: 2026,
      uploadedByStudentID: thirdId,
      fileKey: `uploads/test-${runTag}.pdf`,
      fileUrl: "https://example.test/test.pdf",
      fileHash: crypto.createHash("sha256").update(`mysql-it-file-${runTag}`).digest("hex"),
      fileSize: 1024,
      mimeType: "application/pdf",
      isApproved: true,
      status: "approved",
    });
    const fileId = Number((fileIns as any).insertId);

    const rawComments = ["a & b", "x < y", "<b>hi</b><script>alert(1)</script>"];
    for (const content of rawComments) {
      await db.insert(schema.comments).values({
        fileId,
        studentId: thirdId,
        content,
      });
    }
    const storedComments = await db
      .select({ content: schema.comments.content })
      .from(schema.comments)
      .where(eq(schema.comments.fileId, fileId));

    expect(storedComments.map((c) => c.content)).toEqual(rawComments);
  });
});
