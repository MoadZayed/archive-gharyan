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

const mysqldPath = findMysqldBinary();
const externalTestUrl = process.env.MYSQL_TEST_URL?.trim();
const canRunRealMysql = Boolean(externalTestUrl || mysqldPath);

describe.skipIf(!canRunRealMysql)("Real Local MySQL 8 Integration Tests (drizzle-kit push, concurrency & unique constraints)", () => {
  let mysqldProc: ChildProcess | null = null;
  let tempDataDir: string | null = null;
  let pool: mysql.Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let testDbUrl = "";
  let pushedTables: string[] = [];

  beforeAll(async () => {
    const dbName = `gita_it_${crypto.randomBytes(4).toString("hex")}`;

    if (externalTestUrl) {
      const parsed = new URL(externalTestUrl);
      const adminConn = await mysql.createConnection({
        host: parsed.hostname,
        port: Number(parsed.port || 3306),
        user: decodeURIComponent(parsed.username),
        password: decodeURIComponent(parsed.password),
      });
      await adminConn.query(`CREATE DATABASE \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await adminConn.end();
      parsed.pathname = `/${dbName}`;
      testDbUrl = parsed.toString();
    } else if (mysqldPath) {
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
    }

    // Push Drizzle schema from `drizzle/schema.ts` onto the completely empty real MySQL database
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

  it("1) يطبّق drizzle-kit push بنجاح على قاعدة MySQL محلية فاضية وينشئ كامل جداول schema.ts", () => {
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

    // Fire 10 simultaneous atomic consumption queries across pooled InnoDB connections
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
    // Two professors with studentID=NULL and email=NULL must BOTH succeed
    await db.insert(schema.students).values({
      studentID: null,
      teacherUsername: "dr.mysql_one",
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
      teacherUsername: "dr.mysql_two",
      email: null,
      fullName: "د. ثاني",
      role: "professor",
      passwordHash: "hash2",
      verificationStatus: "VERIFIED",
      registrationStatus: "approved",
      isApproved: true,
    });

    // Duplicate teacherUsername must fail with MySQL ER_DUP_ENTRY
    await expect(
      db.insert(schema.students).values({
        studentID: null,
        teacherUsername: "dr.mysql_one",
        email: null,
        fullName: "د. مكرر",
        role: "professor",
        passwordHash: "hash3",
      })
    ).rejects.toThrow();

    // Duplicate studentID must fail with MySQL ER_DUP_ENTRY
    await db.insert(schema.students).values({
      studentID: "20261111",
      teacherUsername: null,
      email: "dup.check@gu.edu.ly",
      fullName: "طالب أول",
      role: "student",
      passwordHash: "hash4",
    });

    await expect(
      db.insert(schema.students).values({
        studentID: "20261111",
        teacherUsername: null,
        email: "other@gu.edu.ly",
        fullName: "طالب مكرر",
        role: "student",
        passwordHash: "hash5",
      })
    ).rejects.toThrow();

    // Duplicate email must fail with MySQL ER_DUP_ENTRY
    await expect(
      db.insert(schema.students).values({
        studentID: "20261112",
        teacherUsername: null,
        email: "dup.check@gu.edu.ly",
        fullName: "طالب ببريد مكرر",
        role: "student",
        passwordHash: "hash6",
      })
    ).rejects.toThrow();
  });

  it("4) يحرّر رقم القيد والبريد في MySQL الحقيقي عند رفض أو حذف طالب ليتمكن طالب آخر من التسجيل بنفس الرقم", async () => {
    // 4a. Insert pending student
    const [ins1] = await db.insert(schema.students).values({
      studentID: "20265544",
      email: "freed.id@gu.edu.ly",
      fullName: "طالب معلّق سيُرفض",
      role: "student",
      passwordHash: "hashA",
      registrationStatus: "pending",
      verificationStatus: "PENDING",
      isApproved: false,
    });
    const firstId = Number((ins1 as any).insertId);

    // 4b. Reject student -> archive studentID/email and set UNIQUE columns to NULL
    await db
      .update(schema.students)
      .set({
        archivedStudentID: "20265544",
        archivedEmail: "freed.id@gu.edu.ly",
        studentID: null,
        email: null,
        registrationStatus: "rejected",
        verificationStatus: "REJECTED",
        isApproved: false,
        rejectionReason: "بيانات غير صحيحة",
      })
      .where(eq(schema.students.id, firstId));

    // 4c. Second student registers with the EXACT SAME studentID & email -> succeeds on real MySQL!
    const [ins2] = await db.insert(schema.students).values({
      studentID: "20265544",
      email: "freed.id@gu.edu.ly",
      fullName: "طالب ثانٍ بنفس الرقم",
      role: "student",
      passwordHash: "hashB",
      registrationStatus: "pending",
      verificationStatus: "PENDING",
      isApproved: false,
    });
    const secondId = Number((ins2 as any).insertId);
    expect(secondId).toBeGreaterThan(firstId);

    // 4d. Soft-delete second student -> archive & null unique columns -> third registration succeeds!
    await db
      .update(schema.students)
      .set({
        archivedStudentID: "20265544",
        archivedEmail: "freed.id@gu.edu.ly",
        studentID: null,
        email: null,
        deletedAt: new Date(),
      })
      .where(eq(schema.students.id, secondId));

    const [ins3] = await db.insert(schema.students).values({
      studentID: "20265544",
      email: "freed.id@gu.edu.ly",
      fullName: "طالب ثالث بعد الحذف الناعم",
      role: "student",
      passwordHash: "hashC",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
    });
    const thirdId = Number((ins3 as any).insertId);
    expect(thirdId).toBeGreaterThan(secondId);

    // 4e. Also verify plain-text comments round-trip verbatim in real MySQL
    const [fileIns] = await db.insert(schema.academicFiles).values({
      fileName: "test.pdf",
      fileType: "summary",
      subject: "CS101",
      year: 2026,
      uploadedByStudentID: thirdId,
      fileKey: "uploads/test.pdf",
      fileUrl: "https://example.test/test.pdf",
      fileHash: crypto.createHash("sha256").update("mysql-it-file").digest("hex"),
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
