import { reviewPendingStudents } from "../studentReview";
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
import { permanentlyDeleteAcademicFile } from "../_core/fileStorageCleanup";
import {
  assertCanManagePersonAccount,
  getPersonDeletionSummary,
  permanentlyDeletePerson,
  setPersonTemporarilyDisabled,
} from "../_core/personDeletion";
import { applyPendingMigrations } from "../../scripts/apply-migrations.mjs";
import type { StudentSessionContext } from "../_core/procedures";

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
 * Strict multi-layer safety guard for `TEST_DATABASE_URL`:
 * 1. Never logs or echoes credentials/URLs in error messages.
 * 2. Database name MUST explicitly use a dedicated test prefix/suffix (`test_*`, `*_test`, `*_test_*`)
 *    — accidental substrings like `contest` or `attest` are REJECTED.
 * 3. Database names containing `prod`, `production`, `live`, or `main` are ALWAYS REJECTED.
 * 4. Must NEVER match the host+database of `DATABASE_URL` (production/dev primary DB).
 * 5. Non-local hosts (`!isLocalHost`) are REFUSED unless `ALLOW_REMOTE_TEST_DB=true` is explicitly set.
 */
export function assertSafeTestDatabaseUrl(
  rawUrl: string,
  env: { DATABASE_URL?: string; ALLOW_REMOTE_TEST_DB?: string } = process.env
): {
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
  const isDedicatedTestName = /^(?:test_[a-z0-9_]+|[a-z0-9_]+_test(?:_[a-z0-9_]+)?)$/i.test(dbName);
  const hasForbiddenProdToken = /(?:^|_|-)(?:prod|production|live|main)(?:$|_|-)/i.test(dbName);

  if (!dbName || !isDedicatedTestName || hasForbiddenProdToken) {
    throw new Error(
      `Refusing to run integration tests against unsafe database name "${dbName || "(empty)"}": name MUST match test_* or *_test and MUST NOT contain prod/live/main`
    );
  }

  if (env.DATABASE_URL?.trim()) {
    try {
      const primary = new URL(env.DATABASE_URL.trim());
      const primaryDb = primary.pathname.replace(/^\/+/, "").split("/")[0]?.trim().toLowerCase() || "";
      if (
        primary.hostname.toLowerCase() === parsed.hostname.toLowerCase() &&
        (primary.port || "3306") === (parsed.port || "3306") &&
        primaryDb === dbName.toLowerCase()
      ) {
        throw new Error(
          "Refusing to run integration tests: TEST_DATABASE_URL points to the exact same database as DATABASE_URL"
        );
      }
    } catch (e: any) {
      if (e?.message?.includes("same database as DATABASE_URL")) throw e;
    }
  }

  const isLocal = isLocalHost(parsed.hostname);
  const allowRemote = (env.ALLOW_REMOTE_TEST_DB || "").trim().toLowerCase() === "true";
  if (!isLocal && !allowRemote) {
    throw new Error(
      "Refusing to connect integration tests to a non-local database host without explicit ALLOW_REMOTE_TEST_DB=true"
    );
  }

  const cleanUrl = rawUrl
    .trim()
    .replace(/[?&]ssl-mode=[^&]+/g, "")
    .replace(/[?&]ssl=[^&]+/g, "");

  return {
    cleanUrl,
    dbName,
    isLocal,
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
  it("يرفض القواعد غير المخصصة للاختبار، والأسماء المضللة (contest/prod_test)، والمضيف الخارجي دون ALLOW_REMOTE_TEST_DB=true، ولا يكشف كلمات المرور", () => {
    expect(() =>
      assertSafeTestDatabaseUrl("mysql://user:TopSecretPass!@gateway01.eu-central-1.prod.aws.tidbcloud.com:4000/gita_prod", {})
    ).toThrow(/unsafe database name/i);

    // Substring "test" inside "contest" MUST be rejected
    expect(() =>
      assertSafeTestDatabaseUrl("mysql://root:TopSecretPass!@127.0.0.1:3306/student_contest", {})
    ).toThrow(/unsafe database name/i);

    // "prod" token combined with "_test" MUST be rejected
    expect(() =>
      assertSafeTestDatabaseUrl("mysql://root@127.0.0.1:3306/gita_prod_test", {})
    ).toThrow(/unsafe database name/i);

    expect(() =>
      assertSafeTestDatabaseUrl("mysql://user:pass@127.0.0.1:3306/", {})
    ).toThrow(/unsafe database name/i);

    // Remote host WITHOUT ALLOW_REMOTE_TEST_DB=true MUST be rejected and MUST NOT leak password
    let caughtRemoteErr = "";
    try {
      assertSafeTestDatabaseUrl(
        "mysql://user:MySuperSecret99@gateway01.eu-central-1.prod.aws.tidbcloud.com:4000/gita_tidb_test_tmp",
        {}
      );
    } catch (e: any) {
      caughtRemoteErr = e.message;
    }
    expect(caughtRemoteErr).toMatch(/ALLOW_REMOTE_TEST_DB=true/);
    expect(caughtRemoteErr).not.toContain("MySuperSecret99");
    expect(caughtRemoteErr).not.toContain("gateway01");

    // Matching primary DATABASE_URL MUST be rejected
    expect(() =>
      assertSafeTestDatabaseUrl("mysql://root@127.0.0.1:3306/my_test_db", {
        DATABASE_URL: "mysql://root@127.0.0.1:3306/my_test_db",
      })
    ).toThrow(/same database as DATABASE_URL/i);

    // Remote host WITH explicit ALLOW_REMOTE_TEST_DB=true succeeds
    const okTidb = assertSafeTestDatabaseUrl(
      "mysql://user:pass@gateway01.eu-central-1.prod.aws.tidbcloud.com:4000/gita_tidb_test_tmp",
      { ALLOW_REMOTE_TEST_DB: "true" }
    );
    expect(okTidb.dbName).toBe("gita_tidb_test_tmp");
    expect(okTidb.isLocal).toBe(false);

    const okLocal = assertSafeTestDatabaseUrl("mysql://root@127.0.0.1:3306/my_test", {});
    expect(okLocal.dbName).toBe("my_test");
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

    // Seed foundational college (Faculty of IT - Gharyan, id=1) just like Migration 0010
    await db
      .insert(schema.colleges)
      .values({ ...schema.DEFAULT_COLLEGE_SEED })
      .onDuplicateKeyUpdate({ set: { nameAr: schema.DEFAULT_COLLEGE_SEED.nameAr } });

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

  it("bulk approval handles 600 students once, rejects atomically, and excludes other roles", async () => {
    const ids: number[] = [];
    for (let i = 0; i < 600; i++) {
      const [result] = await db.insert(schema.students).values({ studentID: `bulk_${runTag}_${i}`, fullName: "Bulk test", role: "student", registrationStatus: "pending", verificationStatus: "PENDING" });
      ids.push(Number(result.insertId));
    }
    const [prof] = await db.insert(schema.students).values({ fullName: "Professor", role: "professor", registrationStatus: "pending" });
    const result = await reviewPendingStudents(db as any, { ids: [...ids, Number(prof.insertId)], action: "approve" }, -1);
    expect(result.changedIds).toHaveLength(600);
    expect(result.skipped).toBe(1);
    expect((await reviewPendingStudents(db as any, { ids, action: "approve" }, -1)).changedIds).toEqual([]);
    const [pending] = await db.insert(schema.students).values({ fullName: "Reject test", studentID: `reject_${runTag}`, email: `reject_${runTag}@example.invalid`, role: "student", registrationStatus: "pending" });
    const id = Number(pending.insertId);
    await pool.query("CREATE TRIGGER fail_bulk_audit BEFORE INSERT ON audit_log FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'test audit rollback'");
    try {
      await expect(reviewPendingStudents(db as any, { ids: [id], action: "reject", reason: "test rejection" }, -1)).rejects.toThrow();
      const [row] = await db.select().from(schema.students).where(eq(schema.students.id, id));
      expect(row.registrationStatus).toBe("pending");
      expect(row.studentID).toBe(`reject_${runTag}`);
    } finally { await pool.query("DROP TRIGGER fail_bulk_audit"); }
    const raced = await Promise.all([
      reviewPendingStudents(db as any, { ids: [id], action: "reject", reason: "test rejection" }, -1),
      reviewPendingStudents(db as any, { ids: [id], action: "approve" }, -1),
    ]);
    expect(raced.reduce((sum, r) => sum + r.changedIds.length, 0)).toBe(1);
    const [row] = await db.select().from(schema.students).where(eq(schema.students.id, id));
    if (row.registrationStatus === "rejected") {
      expect(row.studentID).toBeNull(); expect(row.archivedStudentID).toBe(`reject_${runTag}`);
      expect(row.email).toBeNull(); expect(row.archivedEmail).toBe(`reject_${runTag}@example.invalid`);
    }
    const [logs] = await pool.query("SELECT COUNT(*) AS n FROM audit_log WHERE entityType = 'student' AND entityId = ?", [String(id)]) as any;
    expect(Number(logs[0].n)).toBe(1);
  });

  it("1) يطبّق drizzle-kit push بنجاح على قاعدة MySQL فاضية وينشئ كامل جداول schema.ts الـ 31 (شاملة colleges وapp_settings وtakedown_requests وaudit_log وprofessor_subjects وfile_downloads وfile_views وfile_reviews)", () => {
    const lowerTables = pushedTables.map((t) => t.toLowerCase());
    expect(lowerTables.length).toBe(31);
    for (const expected of [
      "colleges",
      "app_settings",
      "takedown_requests",
      "audit_log",
      "professor_subjects",
      "file_downloads",
      "file_views",
      "file_reviews",
      "users",
      "students",
      "academicfiles",
      "filevotes",
      "filereports",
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

  it("5) يدعم التوسع لعدة كليات بقيد فريد مركّب (collegeId, studentID) مع عزل الكليات", async () => {
    const sharedStudentId = `25${Math.floor(100000 + Math.random() * 899999)}`;
    const [col2Res] = await db.insert(schema.colleges).values({
      slug: `eng-gharyan-${runTag}`,
      code: `ENG-${runTag.toUpperCase()}`,
      nameAr: "كلية الهندسة - غريان",
      nameEn: "Faculty of Engineering - Gharyan",
      isActive: true,
    });
    const college2Id = Number((col2Res as any).insertId);
    expect(college2Id).toBeGreaterThan(1);

    // Same studentID in College 1 (IT Gharyan)
    await db.insert(schema.students).values({
      collegeId: schema.DEFAULT_COLLEGE_ID,
      studentID: sharedStudentId,
      email: `it.${runTag}@gu.edu.ly`,
      fullName: "طالب تقنية معلومات",
      role: "student",
      passwordHash: "hashIt",
    });

    // Duplicate studentID in the SAME college MUST fail
    await expect(
      db.insert(schema.students).values({
        collegeId: schema.DEFAULT_COLLEGE_ID,
        studentID: sharedStudentId,
        email: `it2.${runTag}@gu.edu.ly`,
        fullName: "طالب مكرر في نفس الكلية",
        role: "student",
        passwordHash: "hashIt2",
      })
    ).rejects.toThrow();

    // Same studentID in College 2 MUST succeed (isolated per college)
    await db.insert(schema.students).values({
      collegeId: college2Id,
      studentID: sharedStudentId,
      email: `eng.${runTag}@gu.edu.ly`,
      fullName: "طالب هندسة",
      role: "student",
      passwordHash: "hashEng",
    });
  });

  it("6) يتحقق من الإخفاء المؤقت والاستعادة والحذف النهائي بلا يتامى وحماية آخر مدير وعزل الكليات في MySQL الحقيقي", async () => {
    const superAdmin: StudentSessionContext = {
      collegeId: schema.DEFAULT_COLLEGE_ID,
      studentID: "superadmin",
      studentDbId: -1,
      role: "admin",
      verificationStatus: "VERIFIED",
      isOAuth: false,
      isAdmin: true,
      isModerator: false,
      moderatorPermissions: null,
    };

    // 1. Create sole DB admin account -> must block deleting/disabling last active admin & self-delete
    const [admIns] = await db.insert(schema.students).values({
      collegeId: schema.DEFAULT_COLLEGE_ID,
      studentID: `99${Math.floor(100000 + Math.random() * 899999)}`,
      email: `sole.admin.${runTag}@gu.edu.ly`,
      fullName: "المدير الوحيد",
      role: "admin",
      passwordHash: "hashAdmin",
      verificationStatus: "VERIFIED",
      registrationStatus: "approved",
      isApproved: true,
    });
    const soleAdminId = Number((admIns as any).insertId);

    const lastAdminCheck = await assertCanManagePersonAccount(
      db,
      superAdmin,
      { id: soleAdminId, role: "admin", collegeId: 1 },
      "hard_delete"
    );
    expect(lastAdminCheck.allowed).toBe(false);

    const selfCheck = await assertCanManagePersonAccount(
      db,
      { ...superAdmin, studentDbId: soleAdminId },
      { id: soleAdminId, role: "admin", collegeId: 1 },
      "hard_delete"
    );
    expect(selfCheck.allowed).toBe(false);

    // 2. Create a student in College 1 with dependent files, comments, courses, apiKeys, announcements, loginAttempts
    const targetSid = `28${Math.floor(100000 + Math.random() * 899999)}`;
    const targetEmail = `erase.me.${runTag}@gu.edu.ly`;
    const [stuIns] = await db.insert(schema.students).values({
      collegeId: schema.DEFAULT_COLLEGE_ID,
      studentID: targetSid,
      email: targetEmail,
      fullName: "طالب للاختبار والحذف",
      role: "student",
      passwordHash: "hashStu",
      verificationStatus: "VERIFIED",
      registrationStatus: "approved",
      isApproved: true,
    });
    const stuId = Number((stuIns as any).insertId);

    // Cross-college moderator (College 2) MUST be blocked from managing College 1 student
    const college2Mod: StudentSessionContext = {
      collegeId: 2,
      studentID: "29000001",
      studentDbId: 9999,
      role: "moderator",
      verificationStatus: "VERIFIED",
      isOAuth: false,
      isAdmin: false,
      isModerator: true,
      moderatorPermissions: JSON.stringify({ can_delete_files: true }),
    };
    const crossCollegeCheck = await assertCanManagePersonAccount(
      db,
      college2Mod,
      { id: stuId, role: "student", collegeId: 1 },
      "hard_delete"
    );
    expect(crossCollegeCheck.allowed).toBe(false);

    // Temporary disable + restore
    const disabledRes = await setPersonTemporarilyDisabled(db, superAdmin, stuId, true);
    expect(disabledRes.isDisabled).toBe(true);
    const [afterDisable] = await db.select().from(schema.students).where(eq(schema.students.id, stuId)).limit(1);
    expect(afterDisable.isAccountLocked).toBe(true);
    expect(afterDisable.registrationStatus).toBe("suspended");
    expect(afterDisable.passwordChangedAt).not.toBeNull();

    const restoredRes = await setPersonTemporarilyDisabled(db, superAdmin, stuId, false);
    expect(restoredRes.isDisabled).toBe(false);
    const [afterRestore] = await db.select().from(schema.students).where(eq(schema.students.id, stuId)).limit(1);
    expect(afterRestore.isAccountLocked).toBe(false);
    expect(afterRestore.registrationStatus).toBe("approved");

    // Seed dependent records (shared public file + private file + comment + studentCourses + apiKey + announcement + loginAttempts)
    const [pubFileIns] = await db.insert(schema.academicFiles).values({
      collegeId: 1,
      fileName: "shared-notes.pdf",
      fileType: "summary",
      subject: "CS101",
      year: 2026,
      uploadedByStudentID: stuId,
      fileKey: `uploads/${stuId}/shared-${runTag}.pdf`,
      fileUrl: `https://gita-test-bucket.s3.us-west-004.backblazeb2.com/uploads/${stuId}/shared-${runTag}.pdf`,
      fileHash: crypto.createHash("sha256").update(`pub-${runTag}`).digest("hex"),
      fileSize: 2048,
      mimeType: "application/pdf",
      visibility: "public",
      isApproved: true,
      status: "approved",
    });
    const pubFileId = Number((pubFileIns as any).insertId);

    await db.insert(schema.academicFiles).values({
      collegeId: 1,
      fileName: "my-private.pdf",
      fileType: "summary",
      subject: "CS101",
      year: 2026,
      uploadedByStudentID: stuId,
      fileKey: `uploads/${stuId}/priv-${runTag}.pdf`,
      fileUrl: `https://gita-test-bucket.s3.us-west-004.backblazeb2.com/uploads/${stuId}/priv-${runTag}.pdf`,
      fileHash: crypto.createHash("sha256").update(`priv-${runTag}`).digest("hex"),
      fileSize: 1024,
      mimeType: "application/pdf",
      visibility: "private",
      isApproved: true,
      status: "approved",
    });
    await db.insert(schema.comments).values({ fileId: pubFileId, studentId: stuId, content: "تعليق اختبار" });
    await db.insert(schema.studentCourses).values({ collegeId: 1, studentId: String(stuId), courseId: "CS101" });
    await db.insert(schema.apiKeys).values({ studentId: stuId, keyHash: `keyhash-${runTag}`, name: "CLI" });
    await db.insert(schema.announcements).values({
      collegeId: 1,
      title: "إعلان مؤقت",
      content: "نص اختباري",
      createdBy: stuId,
      isActive: true,
      targetAudience: "all",
      tone: "sage",
      sticker: "📢",
    });
    await db.insert(schema.loginAttempts).values({ email: targetEmail, ipAddress: "127.0.0.1", wasSuccessful: true });

    // Summary reflects accurate counts
    const summary = await getPersonDeletionSummary(db, superAdmin, stuId);
    expect(summary.canDelete).toBe(true);
    expect(summary.counts.publicFilesCount).toBe(1);
    expect(summary.counts.privateFilesCount).toBe(1);
    expect(summary.counts.totalFilesCount).toBe(2);
    expect(summary.counts.commentsCount).toBe(1);
    expect(summary.counts.coursesCount).toBe(1);
    expect(summary.counts.apiKeysCount).toBe(1);
    expect(summary.counts.announcementsCount).toBe(1);

    // Must refuse deleting person silently without explicit deleteOwnedFiles=true
    await expect(
      permanentlyDeletePerson(db, superAdmin, stuId, { deleteOwnedFiles: false })
    ).rejects.toThrow();

    // Must abort and keep DB intact if physical storage delete fails
    await expect(
      permanentlyDeletePerson(
        db,
        superAdmin,
        stuId,
        { deleteOwnedFiles: true },
        { localFileExists: () => false, deleteB2Object: async () => ({ deleted: false, error: "B2_DOWN" }) }
      )
    ).rejects.toThrow(/B2_DOWN/);

    const stillExists = await db.select().from(schema.students).where(eq(schema.students.id, stuId));
    expect(stillExists.length).toBe(1);

    // Now succeed with working storage delete -> ZERO orphan rows across all tables
    const removedB2Keys: string[] = [];
    const hardRes = await permanentlyDeletePerson(
      db,
      superAdmin,
      stuId,
      { deleteOwnedFiles: true },
      {
        localFileExists: () => false,
        deleteB2Object: async (k) => {
          removedB2Keys.push(k);
          return { deleted: true };
        },
      }
    );
    expect(hardRes).toEqual({ success: true, deletedFilesCount: 2 });
    expect(removedB2Keys.length).toBe(2);

    // Verify zero orphans remain
    expect((await db.select().from(schema.students).where(eq(schema.students.id, stuId))).length).toBe(0);
    expect((await db.select().from(schema.academicFiles).where(eq(schema.academicFiles.uploadedByStudentID, stuId))).length).toBe(0);
    expect((await db.select().from(schema.comments).where(eq(schema.comments.studentId, stuId))).length).toBe(0);
    expect((await db.select().from(schema.studentCourses).where(eq(schema.studentCourses.studentId, String(stuId)))).length).toBe(0);
    expect((await db.select().from(schema.apiKeys).where(eq(schema.apiKeys.studentId, stuId))).length).toBe(0);
    expect((await db.select().from(schema.announcements).where(eq(schema.announcements.createdBy, stuId))).length).toBe(0);
    expect((await db.select().from(schema.loginAttempts).where(eq(schema.loginAttempts.email, targetEmail))).length).toBe(0);

    // Idempotent repeat delete succeeds safely
    const repeatRes = await permanentlyDeletePerson(db, superAdmin, stuId, { deleteOwnedFiles: true });
    expect(repeatRes).toMatchObject({ success: true, alreadyDeleted: true, deletedFilesCount: 0 });

    // Standalone file permanent delete with real DB row + B2 check
    const [extraFileIns] = await db.insert(schema.academicFiles).values({
      collegeId: 1,
      fileName: "standalone.pdf",
      fileType: "summary",
      subject: "CS102",
      year: 2026,
      uploadedByStudentID: soleAdminId,
      fileKey: `uploads/standalone-${runTag}.pdf`,
      fileUrl: `https://gita-test-bucket.s3.us-west-004.backblazeb2.com/uploads/standalone-${runTag}.pdf`,
      fileHash: crypto.createHash("sha256").update(`standalone-${runTag}`).digest("hex"),
      fileSize: 512,
      mimeType: "application/pdf",
      visibility: "public",
      isApproved: true,
      status: "approved",
    });
    const extraFileId = Number((extraFileIns as any).insertId);
    const failedFileDel = await permanentlyDeleteAcademicFile(db, extraFileId, {
      localFileExists: () => false,
      deleteB2Object: async () => ({ deleted: false, error: "503" }),
    });
    expect(failedFileDel.success).toBe(false);
    expect((await db.select().from(schema.academicFiles).where(eq(schema.academicFiles.id, extraFileId))).length).toBe(1);

    const okFileDel = await permanentlyDeleteAcademicFile(db, extraFileId, {
      localFileExists: () => false,
      deleteB2Object: async () => ({ deleted: true }),
    });
    expect(okFileDel.success).toBe(true);
    expect((await db.select().from(schema.academicFiles).where(eq(schema.academicFiles.id, extraFileId))).length).toBe(0);
  });

  it("7) يمنع ذرياً إعادة استخدام رمز TOTP والرمز الاحتياطي للأدمن تحت الضغط المتزامن (Compare-And-Set)", async () => {
    const { generateAdminTotpSecret, generateAdminTotpCode, verifyAdminTotpOrBackupCode } = await import("../auth");
    const { and, sql } = await import("drizzle-orm");

    const secret = generateAdminTotpSecret();
    const fixedNowMs = 1_790_000_100_000;
    const validTotp = generateAdminTotpCode(secret, fixedNowMs);

    const backupPlain = "BKUP-2026-ONCE";
    const backupHash = crypto.createHash("sha256").update(backupPlain.toUpperCase()).digest("hex");

    const totpKey = `totp:last_accepted_timestep:${runTag}`;
    const backupPrefix = `backup_code_used:${runTag}:`;

    // Real MySQL compare-and-set store backed by `adminAuthState`
    const realMysqlStore = {
      getLastAcceptedTimeStep: async () => {
        const rows = await db
          .select()
          .from(schema.adminAuthState)
          .where(eq(schema.adminAuthState.stateKey, totpKey))
          .limit(1);
        if (!rows.length) return -1;
        return Number.parseInt(rows[0].stateValue, 10);
      },
      setLastAcceptedTimeStep: async () => {},
      claimTimeStep: async (timeStep: number) => {
        await db
          .insert(schema.adminAuthState)
          .values({ stateKey: totpKey, stateValue: "-1" })
          .onDuplicateKeyUpdate({ set: { stateKey: totpKey } });

        const res = await db
          .update(schema.adminAuthState)
          .set({ stateValue: String(timeStep), updatedAt: new Date() })
          .where(
            and(
              eq(schema.adminAuthState.stateKey, totpKey),
              sql`CAST(${schema.adminAuthState.stateValue} AS SIGNED) < ${timeStep}`
            )
          );
        const affected = Number((res as any)?.[0]?.affectedRows ?? 0);
        return affected === 1;
      },
      isBackupCodeUsed: async (h: string) => {
        const rows = await db
          .select({ id: schema.adminAuthState.id })
          .from(schema.adminAuthState)
          .where(eq(schema.adminAuthState.stateKey, `${backupPrefix}${h.toLowerCase()}`))
          .limit(1);
        return rows.length > 0;
      },
      markBackupCodeUsed: async (h: string) => {
        try {
          const res = await db.insert(schema.adminAuthState).values({
            stateKey: `${backupPrefix}${h.toLowerCase()}`,
            stateValue: new Date().toISOString(),
          });
          return Number((res as any)?.[0]?.affectedRows ?? 1) === 1;
        } catch (err: any) {
          if (err?.code === "ER_DUP_ENTRY" || err?.cause?.code === "ER_DUP_ENTRY") return false;
          throw err;
        }
      },
    };

    // Fire 6 simultaneous TOTP verifications with the exact same code
    const totpOutcomes = await Promise.all(
      Array.from({ length: 6 }, () =>
        verifyAdminTotpOrBackupCode(validTotp, secret, {
          timestampMs: fixedNowMs,
          stateStore: realMysqlStore,
        })
      )
    );
    expect(totpOutcomes.filter(Boolean).length).toBe(1);
    expect(totpOutcomes.filter((x) => !x).length).toBe(5);

    // Fire 6 simultaneous single-use backup code verifications
    const backupOutcomes = await Promise.all(
      Array.from({ length: 6 }, () =>
        verifyAdminTotpOrBackupCode(backupPlain, secret, {
          backupHashesCsv: backupHash,
          timestampMs: fixedNowMs,
          stateStore: realMysqlStore,
        })
      )
    );
    expect(backupOutcomes.filter(Boolean).length).toBe(1);
    expect(backupOutcomes.filter((x) => !x).length).toBe(5);
  });

  it("8) يمنع إغراق البلاغات عبر القيد الفريد (fileReports)، ويحفظ مصدر الحذف، ويمنع عامل AI من معالجة الملفات الخاصة أو المحذوفة", async () => {
    const { sql } = await import("drizzle-orm");
    const { processNextJob } = await import("../worker");
    const { evaluateFileRestorePolicy } = await import("../_core/procedures");

    // Seed uploader + two verified student reporters
    const [profIns] = await db.insert(schema.students).values({
      collegeId: 1,
      teacherUsername: `prof.rep.${runTag}`,
      fullName: "أستاذ صاحب الملف",
      role: "professor",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
    });
    const profId = Number((profIns as any).insertId);

    const [rep1Ins] = await db.insert(schema.students).values({
      collegeId: 1,
      studentID: "88000001",
      fullName: "طالب مبلّغ 1",
      role: "student",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
    });
    const rep1Id = Number((rep1Ins as any).insertId);

    const [rep2Ins] = await db.insert(schema.students).values({
      collegeId: 1,
      studentID: "88000002",
      fullName: "طالب مبلّغ 2",
      role: "student",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
    });
    const rep2Id = Number((rep2Ins as any).insertId);

    const [pubFileIns] = await db.insert(schema.academicFiles).values({
      collegeId: 1,
      fileName: "lecture-report-target.pdf",
      fileType: "summary",
      subject: "ITGS111",
      year: 2026,
      uploadedByStudentID: profId,
      fileKey: `uploads/${profId}/rep-${runTag}.pdf`,
      fileUrl: `https://example.invalid/uploads/${profId}/rep-${runTag}.pdf`,
      fileHash: crypto.createHash("sha256").update(`rep-pub-${runTag}`).digest("hex"),
      fileSize: 2048,
      mimeType: "application/pdf",
      visibility: "public",
      source: "professor",
      isApproved: true,
      status: "approved",
    });
    const pubFileId = Number((pubFileIns as any).insertId);

    // Helper mirroring reportAcademicFileByStudent (`INSERT IGNORE` + conditional increment) against isolated test `db`
    const reportOnce = async (studentId: number) => {
      const insRes = await db.execute(
        sql`INSERT IGNORE INTO \`fileReports\` (\`fileId\`, \`studentId\`, \`reason\`) VALUES (${pubFileId}, ${studentId}, ${"بلاغ تجريبي"})`
      );
      const affected = Number((insRes as any)?.[0]?.affectedRows ?? 0);
      if (affected === 0) {
        return { reported: false, alreadyReported: true };
      }
      await db
        .update(schema.academicFiles)
        .set({ reportsCount: sql`${schema.academicFiles.reportsCount} + 1` } as any)
        .where(eq(schema.academicFiles.id, pubFileId));
      return { reported: true, alreadyReported: false };
    };

    // 5 concurrent reports from reporter #1 -> ONLY 1 increments reportsCount!
    const rep1Results = await Promise.all(Array.from({ length: 5 }, () => reportOnce(rep1Id)));
    expect(rep1Results.filter((r) => r.reported).length).toBe(1);
    expect(rep1Results.filter((r) => r.alreadyReported).length).toBe(4);

    // Reporter #2 adds 1 distinct report -> reportsCount becomes 2
    const rep2Res = await reportOnce(rep2Id);
    expect(rep2Res.reported).toBe(true);

    const [afterReports] = await db
      .select({ reportsCount: schema.academicFiles.reportsCount })
      .from(schema.academicFiles)
      .where(eq(schema.academicFiles.id, pubFileId));
    expect(afterReports.reportsCount).toBe(2);

    // Admin/Moderator soft-delete provenance stored in DB blocks professor restore
    await db
      .update(schema.academicFiles)
      .set({
        deletedAt: new Date(),
        deletedBy: null,
        deletedByRole: "admin",
        deletionReason: "مخالفة حقوق نشر",
      })
      .where(eq(schema.academicFiles.id, pubFileId));

    const [hiddenFile] = await db
      .select()
      .from(schema.academicFiles)
      .where(eq(schema.academicFiles.id, pubFileId));

    const profActor: StudentSessionContext = {
      collegeId: 1,
      studentID: `prof.rep.${runTag}`,
      studentDbId: profId,
      role: "professor",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isOAuth: false,
      isAdmin: false,
    };
    expect(evaluateFileRestorePolicy(hiddenFile, profActor).allowed).toBe(false);

    // AI Worker against real MySQL: skips soft-deleted and private files WITHOUT calling S3/LLM
    const [privFileIns] = await db.insert(schema.academicFiles).values({
      collegeId: 1,
      fileName: "secret-notes.pdf",
      fileType: "summary",
      subject: "ITGS111",
      year: 2026,
      uploadedByStudentID: rep1Id,
      fileKey: `uploads/${rep1Id}/priv-${runTag}.pdf`,
      fileUrl: `https://example.invalid/uploads/${rep1Id}/priv-${runTag}.pdf`,
      fileHash: crypto.createHash("sha256").update(`priv-ai-${runTag}`).digest("hex"),
      fileSize: 1024,
      mimeType: "application/pdf",
      visibility: "private",
      isApproved: true,
      status: "approved",
    });
    const privFileId = Number((privFileIns as any).insertId);

    await db.insert(schema.aiJobs).values([
      { fileId: pubFileId, status: "pending" }, // pubFileId is currently soft-deleted!
      { fileId: privFileId, status: "pending" }, // privFileId is private!
    ]);

    let llmCalls = 0;
    let signCalls = 0;
    const job1Out = await processNextJob({
      db,
      isConfigured: () => true,
      getSignedUrl: async () => {
        signCalls++;
        return "https://example.invalid/signed";
      },
      callLLM: async () => {
        llmCalls++;
        throw new Error("Should not be called");
      },
    });
    const job2Out = await processNextJob({
      db,
      isConfigured: () => true,
      getSignedUrl: async () => {
        signCalls++;
        return "https://example.invalid/signed";
      },
      callLLM: async () => {
        llmCalls++;
        throw new Error("Should not be called");
      },
    });

    expect(job1Out.status).toBe("skipped");
    expect(job2Out.status).toBe("skipped");
    expect(signCalls).toBe(0);
    expect(llmCalls).toBe(0);
  });

  it("9) يتحقق في MySQL الحقيقي من قيد فرادة app_settings لكل كلية وسلوك ON DELETE SET NULL في takedown_requests واسترجاع النسخة المضغوطة", async () => {
    // Upsert app_settings for college 1
    await db
      .insert(schema.appSettings)
      .values({
        collegeId: 1,
        currentAcademicYear: "2025-2026",
        currentTerm: "Spring",
        allowCurrentTermExams: false,
        updatedBy: "superadmin",
      })
      .onDuplicateKeyUpdate({
        set: {
          currentAcademicYear: "2025-2026",
          currentTerm: "Spring",
          allowCurrentTermExams: false,
        },
      });

    // Direct duplicate insert for collegeId=1 MUST fail unique constraint `app_settings_college_uq`
    await expect(
      db.insert(schema.appSettings).values({
        collegeId: 1,
        currentAcademicYear: "2026-2027",
        currentTerm: "Fall",
        allowCurrentTermExams: true,
      })
    ).rejects.toThrow();

    // Seed a temporary file + takedown request referencing it, then delete the file -> fileId becomes NULL (no orphan crash, takedown preserved!)
    const [uploaderRows] = await db.select({ id: schema.students.id }).from(schema.students).limit(1);
    const uploaderId = uploaderRows.id;

    const [tmpFileIns] = await db.insert(schema.academicFiles).values({
      collegeId: 1,
      fileName: "takedown-target.pdf",
      fileType: "exam_mid",
      subject: "ITDB201",
      year: 2024,
      semester: "Fall",
      academicYear: "2024-2025",
      uploadedByStudentID: uploaderId,
      fileKey: `uploads/${uploaderId}/td-${runTag}.pdf`,
      fileUrl: `https://example.invalid/uploads/${uploaderId}/td-${runTag}.pdf`,
      fileHash: crypto.createHash("sha256").update(`td-file-${runTag}`).digest("hex"),
      fileSize: 1024,
      mimeType: "application/pdf",
      visibility: "public",
      isApproved: true,
      status: "approved",
    });
    const tmpFileId = Number((tmpFileIns as any).insertId);

    const [tdIns] = await db.insert(schema.takedownRequests).values({
      collegeId: 1,
      requesterName: "د. خالد الزنتاني",
      requesterRole: "professor",
      targetReference: "ITDB201 - امتحان نصفي",
      fileId: tmpFileId,
      reason: "يرجى إزالة النموذج المحلول بناءً على طلب القسم العلمي",
      contactInfo: "khalid@gu.edu.ly",
      status: "new",
    });
    const tdId = Number((tdIns as any).insertId);

    await db.delete(schema.academicFiles).where(eq(schema.academicFiles.id, tmpFileId));

    const [preservedTd] = await db
      .select()
      .from(schema.takedownRequests)
      .where(eq(schema.takedownRequests.id, tdId));
    expect(preservedTd).toBeDefined();
    expect(preservedTd.fileId).toBeNull();
    expect(preservedTd.requesterName).toBe("د. خالد الزنتاني");

    // Verify `audit_log` FK `ON DELETE SET NULL` when actor student row is removed, plus structured `fileReports.reasonCategory`
    const [tempActorIns] = await db.insert(schema.students).values({
      collegeId: 1,
      studentID: "88990011",
      fullName: "مشرف مؤقت للسجل",
      role: "moderator",
      isModerator: true,
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
    });
    const tempActorId = Number((tempActorIns as any).insertId);

    const [auditIns] = await db.insert(schema.auditLog).values({
      collegeId: 1,
      actorId: tempActorId,
      action: "file.approve",
      entityType: "file",
      entityId: "500",
      meta: JSON.stringify({ actorLabel: "مشرف مؤقت للسجل", fileName: "sheet1.pdf" }),
    });
    const auditId = Number((auditIns as any).insertId);

    await db.delete(schema.students).where(eq(schema.students.id, tempActorId));
    const [preservedAudit] = await db
      .select()
      .from(schema.auditLog)
      .where(eq(schema.auditLog.id, auditId));
    expect(preservedAudit).toBeDefined();
    expect(preservedAudit.actorId).toBeNull();
    expect(preservedAudit.action).toBe("file.approve");

    // Verify Phase 2 `professor_subjects` & `file_downloads` unique constraints and ON DELETE CASCADE
    const [profRowIns] = await db.insert(schema.students).values({
      collegeId: 1,
      teacherUsername: `dr.p2.${runTag}`,
      fullName: "د. اختبار المرحلة الثانية",
      role: "professor",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
    });
    const p2ProfId = Number((profRowIns as any).insertId);

    await db.insert(schema.professorSubjects).values({
      collegeId: 1,
      professorId: p2ProfId,
      subjectId: "ITOS301 - نظم التشغيل",
    });
    await expect(
      db.insert(schema.professorSubjects).values({
        collegeId: 1,
        professorId: p2ProfId,
        subjectId: "ITOS301 - نظم التشغيل",
      })
    ).rejects.toThrow();

    const [vidIns] = await db.insert(schema.academicFiles).values({
      collegeId: 1,
      fileName: "محاضرة 1",
      title: "محاضرة 1",
      fileType: "summary",
      subject: "ITOS301 - نظم التشغيل",
      year: 2025,
      uploadedByStudentID: p2ProfId,
      fileKey: `youtube:dQw4w9WgXcQ:${runTag}`,
      fileUrl: "",
      fileSize: 0,
      mimeType: "video/youtube",
      visibility: "public",
      source: "professor",
      uploaderRole: "professor",
      kind: "video",
      youtubeId: "dQw4w9WgXcQ",
      professorNote: "يرجى التركيز على القسم الثاني",
      professorNoteVersion: 1,
      isApproved: true,
      status: "approved",
    });
    const vidFileId = Number((vidIns as any).insertId);

    await db.insert(schema.fileDownloads).values({
      userId: uploaderId,
      fileId: vidFileId,
      seenNoteVersion: 1,
    });
    await expect(
      db.insert(schema.fileDownloads).values({
        userId: uploaderId,
        fileId: vidFileId,
        seenNoteVersion: 1,
      })
    ).rejects.toThrow();

    // Verify Phase 3 `file_views` & `file_reviews` unique constraints (no duplicate course tables created!)
    await db.insert(schema.fileViews).values({
      collegeId: 1,
      userId: uploaderId,
      fileId: vidFileId,
      openCount: 1,
    });
    await expect(
      db.insert(schema.fileViews).values({
        collegeId: 1,
        userId: uploaderId,
        fileId: vidFileId,
        openCount: 1,
      })
    ).rejects.toThrow();

    await db.insert(schema.fileReviews).values({
      collegeId: 1,
      userId: uploaderId,
      fileId: vidFileId,
    });
    await expect(
      db.insert(schema.fileReviews).values({
        collegeId: 1,
        userId: uploaderId,
        fileId: vidFileId,
      })
    ).rejects.toThrow();

    // Verify `applyPendingMigrations` runs 0010 + 0012..0019 (skipping 0011) cleanly on real MySQL 8 and is idempotent on re-run
    const conn = await pool.getConnection();
    try {
      // Only on the disposable local schema, simulate a partially upgraded dev database.
      if (tempDataDir) await conn.query("ALTER TABLE app_settings DROP COLUMN supportContact");
      const run1 = await applyPendingMigrations({
        connection: conn,
        logger: { log: () => {} },
      });
      expect(run1.skippedOptional).toEqual([
        "0011_multi_college_contract_optional.sql",
      ]);
      expect(run1.appliedNow.length).toBe(11);

      const run2 = await applyPendingMigrations({
        connection: conn,
        logger: { log: () => {} },
      });
      expect(run2.alreadyApplied.length).toBe(11);
      expect(run2.appliedNow.length).toBe(0);
      const [settings] = await db.select({ contact: schema.appSettings.supportContact }).from(schema.appSettings).limit(1);
      expect(settings.contact).toBeNull();
      const [systemUploader] = await db.select().from(schema.students).where(eq(schema.students.id, -1));
      expect(systemUploader.isAccountLocked).toBe(true);
      expect(systemUploader.passwordHash).toBeNull();
      expect(systemUploader.registrationStatus).toBe("suspended");
      await db.insert(schema.academicFiles).values({
        collegeId: 1, uploadedByStudentID: -1, fileName: "system-test.pdf",
        fileType: "summary", subject: "System test", year: 2026,
        fileKey: "test-system-uploader.pdf", fileUrl: "https://example.invalid/file",
        fileSize: 16, mimeType: "application/pdf",
      });

    } finally {
      conn.release();
    }
  });
});
