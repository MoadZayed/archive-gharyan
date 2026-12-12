import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import crypto from "node:crypto";
import { createExpressMiddleware } from "@trpc/server/adapters/express";

// Ensure deterministic test env vars BEFORE importing server modules
process.env.JWT_SECRET = "vitest-student-jwt-secret-key-at-least-32-chars";
process.env.ADMIN_JWT_SECRET = "vitest-admin-jwt-secret-key-isolated-32-chars";
process.env.FRONTEND_URL = "https://archive.gharyan.edu.ly";
process.env.GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
process.env.GOOGLE_REDIRECT_URI = "http://127.0.0.1/api/auth/google/callback";
process.env.B2_BUCKET_NAME = "gita-test-bucket";
process.env.B2_REGION = "us-west-004";
process.env.B2_ENDPOINT = "https://s3.us-west-004.backblazeb2.com";
process.env.B2_APPLICATION_KEY_ID = "test-key-id";
process.env.B2_APPLICATION_KEY = "test-app-key";
process.env.DATABASE_URL = "mysql://mockuser:mockpass@127.0.0.1:3306/gita_test";
process.env.OAUTH_SERVER_URL = "http://localhost:4001";
process.env.BREVO_API_KEY = "test-brevo-api-key-mock-only";
process.env.MAIL_FROM = '"GITA Platform" <noreply@gharyan-archive.edu.ly>';
process.env.RESET_TOKEN_SECRET = "vitest-reset-token-secret-at-least-32-chars";

describe("Student & Professor Authentication, Google OIDC, Invite Codes, and Admin Recovery Policy", () => {
  let server: import("http").Server;
  let baseUrl: string;
  let adminToken: string;

  // Persistent mock DB tables
  let nextStudentId = 1;
  let nextInviteId = 1;
  let nextCommentId = 1;
  let nextNotifId = 1;

  const studentsTable: Array<Record<string, any>> = [];
  const invitesTable: Array<Record<string, any>> = [];
  const filesTable: Array<Record<string, any>> = [
    {
      id: 1,
      fileName: "approved-lecture.pdf",
      isApproved: true,
      status: "approved",
      deletedAt: null,
      fileHash: "seed-hash-1",
      uploadedByStudentID: 1,
    },
  ];
  const commentsTable: Array<Record<string, any>> = [];
  const adminNotificationsTable: Array<Record<string, any>> = [];
  const auditLogTable: Array<Record<string, any>> = [];
  let nextAuditId = 1;
  const capturedSelectQueries: string[] = [];

  let resetAuthRateLimitBuckets: () => void;
  let resetGoogleOAuthStoresForTest: () => void;
  let setGoogleOAuthTestOverrides: (o: any) => void;
  let verifyGoogleOidcIdToken: (idToken: string, nonce: string, cid?: string) => Promise<any>;
  let signGoogleOnboardingTicket: (id: any) => string;

  async function trpcPost(
    proc: string,
    payload: unknown,
    headers: Record<string, string> = {}
  ) {
    const res = await fetch(`${baseUrl}/api/trpc/${proc}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ json: payload }),
    });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  }

  async function trpcGet(
    proc: string,
    payload?: unknown,
    headers: Record<string, string> = {}
  ) {
    const q = payload !== undefined ? `?input=${encodeURIComponent(JSON.stringify({ json: payload }))}` : "";
    const res = await fetch(`${baseUrl}/api/trpc/${proc}${q}`, {
      method: "GET",
      headers,
    });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  }

  it("requires explicit terms acceptance on every registration route", async () => {
    for (const route of ["auth.register", "auth.registerStudent", "auth.registerProfessor", "auth.registerStudentWithGoogle"]) {
      for (const consent of [undefined, false]) {
        const result = await trpcPost(route, { termsAccepted: consent, fullName: "Consent Test", studentID: "665544", password: "ConsentTest123!" });
        expect(result.status).toBe(400);
        expect(JSON.stringify(result.body)).toContain("termsAccepted");
      }
    }
  });

  it("denies bulk review and contact changes without admin credentials", async () => {
    for (const route of ["launch.reviewStudents", "launch.setSupport"]) {
      const result = await trpcPost(route, { ids: [1], action: "approve", contact: "" });
      expect(result.status).toBe(401);
    }
  });

  beforeAll(async () => {
    // Wire atomic in-memory relational mock into mysql2/promise before loading routers
    const mysql = await import("mysql2/promise");
    const { S3Client } = await import("@aws-sdk/client-s3");
    S3Client.prototype.send = async function () {
      return {};
    };

    function mapColumns(sql: string, row: Record<string, any>, rowsAsArray: boolean) {
      if (!rowsAsArray) return row;
      const selectPart = sql.match(/^select\s+([\s\S]+?)\s+from\s+/i)?.[1] || "";
      const cols = selectPart.split(",").map((part) => {
        const clean = part.trim();
        const tblCol = clean.match(/`([^`]+)`\.`([^`]+)`/);
        if (tblCol) return { table: tblCol[1], col: tblCol[2] };
        const simple = clean.match(/`([^`]+)`/);
        return { table: "", col: simple ? simple[1] : clean };
      });
      return cols.map(({ table, col }) => {
        if (table === "students" && col === "fullName" && "studentName" in row) return row.studentName;
        if (table === "students" && col === "teacherUsername" && "usedByTeacherUsername" in row) {
          return row.usedByTeacherUsername;
        }
        return col in row ? row[col] : null;
      });
    }

    function parseInsertCols(sql: string): string[] {
      const m = sql.match(/\(([^)]+)\)\s+values/i);
      return m ? m[1].split(",").map((c) => c.trim().replace(/^`|`$/g, "")) : [];
    }

    function parseMultiRowValues(sql: string): string[][] {
      const afterValues = sql.slice(sql.toLowerCase().indexOf("values") + 6).trim();
      const rows: string[][] = [];
      let depth = 0;
      let start = -1;
      for (let i = 0; i < afterValues.length; i++) {
        if (afterValues[i] === "(") {
          if (depth === 0) start = i + 1;
          depth++;
        } else if (afterValues[i] === ")") {
          depth--;
          if (depth === 0 && start !== -1) {
            rows.push(
              afterValues
                .slice(start, i)
                .split(",")
                .map((t) => t.trim())
            );
            start = -1;
          }
        }
      }
      return rows;
    }

    const fakePool: any = {
      on: () => {},
      query: async (sqlOrObj: any, params: any[] = []) => {
        const sql = typeof sqlOrObj === "string" ? sqlOrObj : sqlOrObj.sql;
        const rowsAsArray = typeof sqlOrObj === "object" && Boolean(sqlOrObj.rowsAsArray);
        const low = sql.toLowerCase().trim();

        // --- professorInviteCodes ---
        if (low.startsWith("insert into `professorinvitecodes`")) {
          const cols = parseInsertCols(sql);
          const tuples = parseMultiRowValues(sql);
          let pIdx = 0;
          for (const tokens of tuples) {
            const obj: Record<string, any> = {
              id: nextInviteId++,
              collegeId: 1,
              code: null,
              codeHash: null,
              codePrefix: null,
              status: "active",
              expiresAt: null,
              createdByAdmin: null,
              usedByStudentId: null,
              createdAt: new Date(),
              usedAt: null,
              revokedAt: null,
              hiddenAt: null,
            };
            cols.forEach((c, idx) => {
              const tok = tokens[idx];
              if (tok === "?") obj[c] = params[pIdx++];
              else if (tok?.toLowerCase() === "null") obj[c] = null;
            });
            invitesTable.push(obj);
          }
          return [{ insertId: nextInviteId - 1, affectedRows: tuples.length }, []];
        }

        if (low.startsWith("update `professorinvitecodes`")) {
          // Atomic consumption query:
          // UPDATE professorInviteCodes SET status = ?, usedAt = ? WHERE codeHash = ? AND status = ? AND (expiresAt IS NULL OR expiresAt > ?)
          if (low.includes("`professorinvitecodes`.`codehash` = ?")) {
            const newStatus = String(params[0]);
            const newUsedAt = params[1] instanceof Date ? params[1] : new Date(params[1]);
            const targetHash = String(params[2]);
            const expectedStatus = String(params[3]);
            const nowMs = Date.now();

            // Synchronous single-threaded atomic match & flip (models DB row lock atomicity + NOW())
            const match = invitesTable.find(
              (inv) =>
                inv.codeHash === targetHash &&
                inv.status === expectedStatus &&
                (inv.expiresAt === null || new Date(inv.expiresAt).getTime() > nowMs)
            );
            if (!match) {
              return [{ affectedRows: 0 }, []];
            }
            match.status = newStatus;
            match.usedAt = newUsedAt;
            return [{ affectedRows: 1 }, []];
          }

          // Bind usedByStudentId, release invite, or revoke by id
          const setClause = sql.match(/\bset\s+([\s\S]+?)\s+where\b/i)?.[1] || "";
          const qCount = (setClause.match(/= \?/g) || []).length;
          const whereParams = params.slice(qCount);
          const targetId = Number(whereParams[0]);
          const inv = invitesTable.find((x) => x.id === targetId);
          if (!inv) return [{ affectedRows: 0 }, []];
          if (low.includes("`professorinvitecodes`.`status` = ?") && whereParams.length >= 2) {
            if (inv.status !== String(whereParams[1])) {
              return [{ affectedRows: 0 }, []];
            }
          }
          let pIdx = 0;
          for (const assign of setClause.split(",")) {
            const col = assign.match(/`([^`]+)`\s*=/)?.[1];
            if (!col) continue;
            if (assign.includes("= ?")) inv[col] = params[pIdx++];
            else if (assign.toLowerCase().includes("= null")) inv[col] = null;
          }
          return [{ affectedRows: 1 }, []];
        }

        if (low.startsWith("delete from `professorinvitecodes`")) {
          const beforeLen = invitesTable.length;
          if (low.includes("`professorinvitecodes`.`id` = ?")) {
            const targetId = Number(params[0]);
            const expectedStatus = params[1] ? String(params[1]) : null;
            for (let idx = invitesTable.length - 1; idx >= 0; idx--) {
              const row = invitesTable[idx];
              const statusOk = expectedStatus ? row.status === expectedStatus : true;
              const unlinkedOk = low.includes("`usedbystudentid` is null")
                ? row.usedByStudentId === null || row.usedByStudentId === undefined
                : true;
              if (row.id === targetId && statusOk && unlinkedOk) {
                invitesTable.splice(idx, 1);
              }
            }
          } else if (low.includes("`professorinvitecodes`.`status` = ?")) {
            const expectedStatus = String(params[0]);
            for (let idx = invitesTable.length - 1; idx >= 0; idx--) {
              const row = invitesTable[idx];
              const unlinkedOk = low.includes("`usedbystudentid` is null")
                ? row.usedByStudentId === null || row.usedByStudentId === undefined
                : true;
              if (row.status === expectedStatus && unlinkedOk) {
                invitesTable.splice(idx, 1);
              }
            }
          }
          return [{ affectedRows: beforeLen - invitesTable.length }, []];
        }

        if (low.startsWith("select") && low.includes("from `professorinvitecodes`")) {
          if (low.includes("`professorinvitecodes`.`codehash` = ?")) {
            const found = invitesTable.find((i) => i.codeHash === String(params[0]));
            return found ? [[mapColumns(sql, found, rowsAsArray)], []] : [[], []];
          }
          if (low.includes("`professorinvitecodes`.`id` = ?")) {
            const found = invitesTable.find((i) => i.id === Number(params[0]));
            return found ? [[mapColumns(sql, found, rowsAsArray)], []] : [[], []];
          }
          const rows = [...invitesTable]
            .sort((a, b) => b.id - a.id)
            .map((inv) => {
              const user = studentsTable.find((s) => s.id === inv.usedByStudentId);
              return mapColumns(
                sql,
                {
                  ...inv,
                  studentName: user?.fullName ?? null,
                  usedByTeacherUsername: user?.teacherUsername ?? null,
                },
                rowsAsArray
              );
            });
          return [rows, []];
        }

        // --- students ---
        if (low.startsWith("select") && low.includes("from `students`")) {
          let m: Record<string, any> | undefined;
          if (low.includes("`students`.`studentid` = ?")) {
            m = studentsTable.find((s) => s.studentID === String(params[0]) && !s.deletedAt);
          } else if (low.includes("`students`.`teacherusername` = ?")) {
            m = studentsTable.find(
              (s) => s.teacherUsername === String(params[0]).toLowerCase() && !s.deletedAt
            );
          } else if (low.includes("`students`.`googleid` = ?")) {
            m = studentsTable.find((s) => s.googleId === String(params[0]) && !s.deletedAt);
          } else if (low.includes("`students`.`email` = ?")) {
            m = studentsTable.find(
              (s) => s.email && s.email.toLowerCase() === String(params[0]).toLowerCase() && !s.deletedAt
            );
          } else if (low.includes("`students`.`id` = ?")) {
            m = studentsTable.find((s) => s.id === Number(params[0]) && !s.deletedAt);
          }
          return m ? [[mapColumns(sql, m, rowsAsArray)], []] : [[], []];
        }

        if (low.startsWith("insert into `students`")) {
          const cols = parseInsertCols(sql);
          const tuples = parseMultiRowValues(sql);
          const tokens = tuples[0] || [];
          const obj: Record<string, any> = {
            id: nextStudentId++,
            studentID: null,
            teacherUsername: null,
            googleId: null,
            archivedStudentID: null,
            archivedEmail: null,
            archivedTeacherUsername: null,
            archivedGoogleId: null,
            passwordHash: null,
            passwordChangedAt: null,
            mustChangePassword: false,
            fullName: "",
            role: "student",
            isModerator: false,
            moderatorPermissions: null,
            email: null,
            verificationStatus: "PENDING",
            registrationStatus: "pending",
            isApproved: false,
            isAccountLocked: false,
            failedAttempts: 0,
            lockoutUntil: null,
            deletedAt: null,
            petals: 0,
            onboardingCompleted: false,
            professorOnboardingCompleted: false,
            professorName: null,
            professorSubjects: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          let pIdx = 0;
          cols.forEach((c, idx) => {
            const tok = tokens[idx];
            if (tok === "?") obj[c] = params[pIdx++];
            else if (tok?.toLowerCase() === "null") obj[c] = null;
          });
          // Enforce DB UNIQUE constraints
          if (obj.studentID && studentsTable.some((s) => s.studentID === obj.studentID)) {
            const e: any = new Error("Duplicate studentID");
            e.code = "ER_DUP_ENTRY";
            throw e;
          }
          if (obj.teacherUsername && studentsTable.some((s) => s.teacherUsername === obj.teacherUsername)) {
            const e: any = new Error("Duplicate teacherUsername");
            e.code = "ER_DUP_ENTRY";
            throw e;
          }
          if (obj.email && studentsTable.some((s) => s.email === obj.email)) {
            const e: any = new Error("Duplicate email");
            e.code = "ER_DUP_ENTRY";
            throw e;
          }
          if (obj.googleId && studentsTable.some((s) => s.googleId === obj.googleId)) {
            const e: any = new Error("Duplicate googleId");
            e.code = "ER_DUP_ENTRY";
            throw e;
          }
          studentsTable.push(obj);
          return [{ insertId: obj.id, affectedRows: 1 }, []];
        }

        if (low.startsWith("update `students`")) {
          const setClause = sql.match(/\bset\s+([\s\S]+?)\s+where\b/i)?.[1] || "";
          const qCount = (setClause.match(/= \?/g) || []).length;
          const whereParams = params.slice(qCount);
          const targetId = Number(whereParams[0]);
          const st = studentsTable.find((s) => s.id === targetId);
          if (!st) return [{ affectedRows: 0 }, []];
          if (low.includes("`students`.`resettoken` = ?") && whereParams.length >= 2) {
            if (st.resetToken !== String(whereParams[1])) {
              return [{ affectedRows: 0 }, []];
            }
          }
          let pIdx = 0;
          for (const assign of setClause.split(",")) {
            const col = assign.match(/`([^`]+)`\s*=/)?.[1];
            if (!col) continue;
            if (assign.includes("= ?")) st[col] = params[pIdx++];
            else if (assign.toLowerCase().includes("= null")) st[col] = null;
          }
          return [{ affectedRows: 1 }, []];
        }

        // --- academicFiles ---
        if (low.startsWith("select") && low.includes("`daily_src`")) {
          capturedSelectQueries.push(sql);
          return [[], []];
        }
        if (low.startsWith("select") && low.includes("from `academicfiles`")) {
          let m: Record<string, any> | undefined;
          if (low.includes("`academicfiles`.`filehash` = ?")) {
            m = filesTable.find((f) => f.fileHash === String(params[0]) && !f.deletedAt);
          } else if (low.includes("`academicfiles`.`id` = ?")) {
            m = filesTable.find((f) => f.id === Number(params[0]) && !f.deletedAt);
          } else {
            return [filesTable.map((f) => mapColumns(sql, f, rowsAsArray)), []];
          }
          return m ? [[mapColumns(sql, m, rowsAsArray)], []] : [[], []];
        }

        // --- comments ---
        if (low.startsWith("select") && low.includes("from `comments`")) {
          const fileId = Number(params[0]);
          const rows = commentsTable
            .filter((c) => c.fileId === fileId)
            .map((c) => {
              const st = studentsTable.find((s) => s.id === c.studentId);
              return mapColumns(
                sql,
                {
                  ...c,
                  fullName: st?.fullName ?? null,
                  studentName: st?.fullName ?? null,
                },
                rowsAsArray
              );
            });
          return [rows, []];
        }

        if (low.startsWith("insert into `comments`")) {
          const cols = parseInsertCols(sql);
          const tokens = parseMultiRowValues(sql)[0] || [];
          const obj: Record<string, any> = { id: nextCommentId++, parentId: null, isDeleted: false, createdAt: new Date() };
          let p = 0;
          cols.forEach((c, idx) => {
            if (tokens[idx] === "?") obj[c] = params[p++];
          });
          commentsTable.push(obj);
          return [{ insertId: obj.id, affectedRows: 1 }, []];
        }

        // --- adminNotifications ---
        if (low.startsWith("insert into `adminnotifications`")) {
          const cols = parseInsertCols(sql);
          const tokens = parseMultiRowValues(sql)[0] || [];
          const obj: Record<string, any> = { id: nextNotifId++, createdAt: new Date() };
          let p = 0;
          cols.forEach((c, idx) => {
            if (tokens[idx] === "?") obj[c] = params[p++];
          });
          adminNotificationsTable.push(obj);
          return [{ insertId: obj.id, affectedRows: 1 }, []];
        }

        // --- audit_log ---
        if (low.startsWith("insert into `audit_log`")) {
          const cols = parseInsertCols(sql);
          const tokens = parseMultiRowValues(sql)[0] || [];
          const obj: Record<string, any> = { id: nextAuditId++, createdAt: new Date() };
          let p = 0;
          cols.forEach((c, idx) => {
            const tok = tokens[idx];
            if (tok === "?") obj[c] = params[p++];
            else if (tok?.toLowerCase() === "null") obj[c] = null;
          });
          auditLogTable.push(obj);
          return [{ insertId: obj.id, affectedRows: 1 }, []];
        }

        return [[], []];
      },
      execute: async (s: any, p?: any[]) => fakePool.query(s, p),
    };

    (mysql.default as any).createPool = () => fakePool;

    const authRateMod = await import("../_core/authRateLimit");
    resetAuthRateLimitBuckets = authRateMod.resetAuthRateLimitBuckets;

    const googleMod = await import("../googleAuth");
    resetGoogleOAuthStoresForTest = googleMod.resetGoogleOAuthStoresForTest;
    setGoogleOAuthTestOverrides = googleMod.setGoogleOAuthTestOverrides;
    verifyGoogleOidcIdToken = googleMod.verifyGoogleOidcIdToken;
    signGoogleOnboardingTicket = googleMod.signGoogleOnboardingTicket;

    const authMod = await import("../auth");
    adminToken = authMod.generateAdminToken("superadmin", "2h");

    const { appRouter } = await import("../routers");
    const { createContext } = await import("../_core/context");
    const { registerOAuthRoutes } = await import("../_core/oauth");

    const app = express();
    app.set("trust proxy", 1);
    app.use(express.json({ limit: "10mb" }));
    app.use(cookieParser());
    registerOAuthRoutes(app);
    app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));

    server = await new Promise<import("http").Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const port = (server.address() as any).port;
    baseUrl = `http://127.0.0.1:${port}`;
    process.env.GOOGLE_REDIRECT_URI = `${baseUrl}/api/auth/google/callback`;
  }, 30_000);

  afterAll(async () => {
    setGoogleOAuthTestOverrides({ exchangeCode: null, verifyIdToken: null });
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  beforeEach(() => {
    resetAuthRateLimitBuckets();
    resetGoogleOAuthStoresForTest();
    setGoogleOAuthTestOverrides({ exchangeCode: null, verifyIdToken: null });
  });

  // Test 1 & Test 3: 8-digit studentID including leading zero + Arabic-Indic digits + password login
  it("1 & 3) يقبل رقم قيد من 8 أرقام (شاملاً الأصفار في البداية والأرقام العربية) ويمكّن الطالب من الدخول بكلمة المرور", async () => {
    // Register with leading zero using Arabic-Indic numerals "٠١٢٣٤٥٦٧" -> stored strictly as "01234567"
    const regRes = await trpcPost("auth.registerStudent", {
      termsAccepted: true,
      studentID: "٠١٢٣٤٥٦٧",
      fullName: "طالب بصفر في البداية",
      email: "leading.zero@gu.edu.ly",
      password: "StudentPass2026",
    });
    expect(regRes.status).toBe(200);

    const saved = studentsTable.find((s) => s.studentID === "01234567");
    expect(saved).toBeDefined();
    expect(saved?.studentID).toBe("01234567");
    expect(saved?.role).toBe("student");
    expect(saved?.registrationStatus).toBe("pending");
    expect(saved?.termsVersion).toBe("2026-12-11");
    expect(saved?.termsAcceptedAt).toBeTruthy();

    // Login using 8-digit studentID + password
    const loginRes = await trpcPost("auth.loginStudent", {
      studentID: "01234567",
      password: "StudentPass2026",
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body?.result?.data?.json?.success).toBe(true);
    expect(loginRes.body?.result?.data?.json?.student?.studentID).toBe("01234567");

    // Email MUST be rejected as login username
    const emailLoginRes = await trpcPost("auth.loginStudent", {
      studentID: "leading.zero@gu.edu.ly",
      password: "StudentPass2026",
    });
    expect(emailLoginRes.status).toBe(400);
  });

  // Test 2: 7 digits, 9 digits, letters, symbols rejected on BOTH registration and login
  it("2) يرفض أرقام القيد من 7 أرقام أو 9 أرقام أو الحروف أو الرموز في التسجيل والدخول", async () => {
    const invalidIds = ["1234567", "123456789", "1234abcd", "1234-567", "0123 456", ""];
    for (const badId of invalidIds) {
      resetAuthRateLimitBuckets();
      const rReg = await trpcPost("auth.registerStudent", {
      termsAccepted: true,
        studentID: badId,
        fullName: "طالب غير صالح",
        email: `bad.${Math.random().toString(36).slice(2, 7)}@gu.edu.ly`,
        password: "StudentPass2026",
      });
      expect(rReg.status).toBe(400);

      const rLogin = await trpcPost("auth.loginStudent", {
        studentID: badId,
        password: "StudentPass2026",
      });
      expect(rLogin.status).toBe(400);
    }
  });

  // Test 4: Google OIDC verification (issuer, audience, expiry, state, nonce, email_verified, sub) + ownership link + approval policy
  it("4) يتحقق من OIDC ويسمح للطالب بربط Google بإثبات الملكية دون تجاوز موافقة الإدارة", async () => {
    // 4a. Verify OIDC claim guards reject bad issuer, audience, expired exp, wrong nonce, unverified email
    setGoogleOAuthTestOverrides({
      verifyIdToken: async (tok) => {
        if (tok === "bad-iss") return { iss: "https://evil.example", aud: process.env.GOOGLE_CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 300, nonce: "n1", email_verified: true, sub: "s1", email: "a@b.com" };
        if (tok === "bad-aud") return { iss: "https://accounts.google.com", aud: "wrong-aud", exp: Math.floor(Date.now() / 1000) + 300, nonce: "n1", email_verified: true, sub: "s1", email: "a@b.com" };
        if (tok === "expired") return { iss: "https://accounts.google.com", aud: process.env.GOOGLE_CLIENT_ID, exp: Math.floor(Date.now() / 1000) - 60, nonce: "n1", email_verified: true, sub: "s1", email: "a@b.com" };
        if (tok === "bad-nonce") return { iss: "https://accounts.google.com", aud: process.env.GOOGLE_CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 300, nonce: "wrong", email_verified: true, sub: "s1", email: "a@b.com" };
        if (tok === "unverified") return { iss: "https://accounts.google.com", aud: process.env.GOOGLE_CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 300, nonce: "n1", email_verified: false, sub: "s1", email: "a@b.com" };
        return null;
      },
    });
    await expect(verifyGoogleOidcIdToken("bad-iss", "n1")).rejects.toThrow("GOOGLE_ISSUER_INVALID");
    await expect(verifyGoogleOidcIdToken("bad-aud", "n1")).rejects.toThrow("GOOGLE_AUDIENCE_INVALID");
    await expect(verifyGoogleOidcIdToken("expired", "n1")).rejects.toThrow("GOOGLE_TOKEN_EXPIRED");
    await expect(verifyGoogleOidcIdToken("bad-nonce", "n1")).rejects.toThrow("GOOGLE_NONCE_MISMATCH");
    await expect(verifyGoogleOidcIdToken("unverified", "n1")).rejects.toThrow("GOOGLE_EMAIL_NOT_VERIFIED");

    // 4b. Full OAuth start -> callback with valid state+nonce for an unlinked Google `sub`
    const startRes = await fetch(`${baseUrl}/api/auth/google/start?mode=login`, { redirect: "manual" });
    expect(startRes.status).toBe(302);
    const location = startRes.headers.get("location") || "";
    const authUrl = new URL(location);
    const state = authUrl.searchParams.get("state")!;
    const nonce = authUrl.searchParams.get("nonce")!;
    const rawCookie = startRes.headers.get("set-cookie") || "";
    const cookieHeader = rawCookie.split(";")[0];
    expect(state.length).toBeGreaterThan(20);
    expect(nonce.length).toBeGreaterThan(20);

    setGoogleOAuthTestOverrides({
      exchangeCode: async () => ({ idToken: "valid-google-id-token" }),
      verifyIdToken: async () => ({
        iss: "https://accounts.google.com",
        aud: process.env.GOOGLE_CLIENT_ID,
        exp: Math.floor(Date.now() / 1000) + 600,
        nonce,
        email_verified: true,
        sub: "google-sub-student-01234567",
        email: "leading.zero@gu.edu.ly",
        name: "طالب بصفر في البداية",
      }),
    });

    // Callback MUST NOT auto-link by email alone; it issues a googleTicket requiring proof of ownership!
    const cbRes = await fetch(
      `${baseUrl}/api/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`,
      { headers: { Cookie: cookieHeader }, redirect: "manual" }
    );
    expect(cbRes.status).toBe(302);
    const cbRedirect = new URL(cbRes.headers.get("location")!);
    const googleTicket = cbRedirect.searchParams.get("googleTicket");
    expect(googleTicket).toBeTruthy();
    expect(cbRedirect.searchParams.get("googleCode")).toBeNull();

    // Replay of SAME state must fail (single-use state)
    const replayCb = await fetch(
      `${baseUrl}/api/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`,
      { headers: { Cookie: cookieHeader }, redirect: "manual" }
    );
    expect(replayCb.status).toBe(403);

    // Linking with WRONG password fails (proof of ownership required!)
    const badLink = await trpcPost("auth.linkGoogleAccount", {
      ticket: googleTicket,
      studentID: "01234567",
      password: "WrongPassword999",
    });
    expect(badLink.status).toBe(401);

    // Linking with CORRECT 8-digit studentID + password succeeds, while keeping pending status!
    const goodLink = await trpcPost("auth.linkGoogleAccount", {
      ticket: googleTicket,
      studentID: "01234567",
      password: "StudentPass2026",
    });
    expect(goodLink.status).toBe(200);
    expect(goodLink.body?.result?.data?.json?.student?.registrationStatus).toBe("pending");

    // Now Google login flow finds the linked account by `sub` and issues a single-use googleCode
    const startRes2 = await fetch(`${baseUrl}/api/auth/google/start?mode=login`, { redirect: "manual" });
    const authUrl2 = new URL(startRes2.headers.get("location")!);
    const state2 = authUrl2.searchParams.get("state")!;
    const nonce2 = authUrl2.searchParams.get("nonce")!;
    const cookie2 = (startRes2.headers.get("set-cookie") || "").split(";")[0];
    setGoogleOAuthTestOverrides({
      exchangeCode: async () => ({ idToken: "valid-google-id-token-2" }),
      verifyIdToken: async () => ({
        iss: "https://accounts.google.com",
        aud: process.env.GOOGLE_CLIENT_ID,
        exp: Math.floor(Date.now() / 1000) + 600,
        nonce: nonce2,
        email_verified: true,
        sub: "google-sub-student-01234567",
        email: "changed.email@gmail.com", // Proves lookup uses immutable `sub`, not email!
        name: "طالب بصفر في البداية",
      }),
    });

    const cbRes2 = await fetch(
      `${baseUrl}/api/auth/google/callback?code=auth-code-2&state=${encodeURIComponent(state2)}`,
      { headers: { Cookie: cookie2 }, redirect: "manual" }
    );
    expect(cbRes2.status).toBe(302);
    const googleCode = new URL(cbRes2.headers.get("location")!).searchParams.get("googleCode")!;
    expect(googleCode).toBeTruthy();

    const exRes = await trpcPost("auth.exchangeGoogleCode", { code: googleCode });
    expect(exRes.status).toBe(200);
    const pendingGoogleJwt = exRes.body?.result?.data?.json?.token;
    expect(pendingGoogleJwt).toBeTruthy();

    // Pending student MUST NOT bypass admin approval — upload & comment remain blocked (403)!
    const blockedUpload = await trpcPost(
      "files.createUploadIntent",
      {
        fileName: "test.pdf",
        mimeType: "application/pdf",
        fileHash: crypto.createHash("sha256").update("pending-pdf").digest("hex"),
        fileSize: 1024,
      },
      { Authorization: `Bearer ${pendingGoogleJwt}` }
    );
    expect(blockedUpload.status).toBe(403);

    const blockedComment = await trpcPost(
      "comments.create",
      { fileId: 1, content: "تعليق قبل الموافقة" },
      { Authorization: `Bearer ${pendingGoogleJwt}` }
    );
    expect(blockedComment.status).toBe(403);

    // Once Admin approves the student, full access (comment & upload intent) succeeds!
    const studentDbId = studentsTable.find((s) => s.studentID === "01234567")!.id;
    const approveRes = await trpcPost(
      "admin.approveStudent",
      { userId: studentDbId },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(approveRes.status).toBe(200);

    const allowedComment = await trpcPost(
      "comments.create",
      { fileId: 1, content: "تعليق بعد اعتماد الإدارة" },
      { Authorization: `Bearer ${pendingGoogleJwt}` }
    );
    expect(allowedComment.status).toBe(200);
  });

  // Tests 6, 7, 8: 10 cryptographic hashed invite codes, professor registration without email, invalid/expired/revoked/used rejection, concurrent race protection
  it("6, 7 & 8) يصدر 10 أكواد عالية العشوائية (تجزئة SHA-256 فقط)، ويسجّل الأستاذ بلا بريد، ويرفض الأكواد غير الصالحة والمتزامنة", async () => {
    // Issue 10 initial cryptographic invite codes via Admin API
    const genRes = await trpcPost(
      "admin.generateInvites",
      { count: 10, expiresInDays: 30 },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(genRes.status).toBe(200);
    const codes: string[] = genRes.body?.result?.data?.json?.codes || [];
    expect(codes.length).toBe(10);
    expect(new Set(codes).size).toBe(10);

    // Verify DB stores ONLY SHA-256 hashes (code === null, never plaintext!)
    for (const raw of codes) {
      expect(invitesTable.some((r) => r.code === raw)).toBe(false);
      const expectedHash = crypto.createHash("sha256").update(raw).digest("hex");
      expect(invitesTable.some((r) => r.codeHash === expectedHash && r.code === null)).toBe(true);
    }

    // listAllInvites MUST NOT return full plaintext codes
    const listRes = await trpcGet("admin.listAllInvites", undefined, {
      Authorization: `Bearer ${adminToken}`,
    });
    expect(listRes.status).toBe(200);
    const serializedList = JSON.stringify(listRes.body);
    for (const raw of codes) {
      expect(serializedList.includes(raw)).toBe(false);
    }

    // Test 6: Register professor WITHOUT email using code[0] + non-8-digit teacherUsername + password
    const profRegRes = await trpcPost("auth.registerProfessor", {
      termsAccepted: true,
      inviteCode: codes[0],
      teacherUsername: "dr.sara_it",
      fullName: "د. سارة الغرياني",
      password: "ProfPassword2026",
      // email intentionally omitted!
    });
    expect(profRegRes.status).toBe(200);
    const savedProf = studentsTable.find((s) => s.teacherUsername === "dr.sara_it");
    expect(savedProf).toBeDefined();
    expect(savedProf?.role).toBe("professor");
    expect(savedProf?.email).toBeNull();
    expect(savedProf?.studentID).toBeNull();

    // Professor logs in with teacherUsername + password (NO invite code required on login!)
    const profLoginRes = await trpcPost("auth.loginProfessor", {
      teacherUsername: "dr.sara_it",
      password: "ProfPassword2026",
    });
    expect(profLoginRes.status).toBe(200);
    expect(profLoginRes.body?.result?.data?.json?.student?.role).toBe("professor");

    // Test 7: Reject missing code, wrong code, already-used code, revoked code, and expired code
    const noCodeRes = await trpcPost("auth.registerProfessor", {
      termsAccepted: true,
      teacherUsername: "dr.nocode",
      fullName: "د. بلا كود",
      password: "ProfPassword2026",
    });
    expect(noCodeRes.status).toBe(400);

    const wrongCodeRes = await trpcPost("auth.registerProfessor", {
      termsAccepted: true,
      inviteCode: "PROF-WRONG-WRONG-WRONG-WRONG",
      teacherUsername: "dr.wrong",
      fullName: "د. كود خاطئ",
      password: "ProfPassword2026",
    });
    expect(wrongCodeRes.status).toBe(403);

    const usedCodeRes = await trpcPost("auth.registerProfessor", {
      termsAccepted: true,
      inviteCode: codes[0],
      teacherUsername: "dr.reuse",
      fullName: "د. إعادة استعمال",
      password: "ProfPassword2026",
    });
    expect(usedCodeRes.status).toBe(403);

    // Revoke code[1] and verify rejection
    const code1Hash = crypto.createHash("sha256").update(codes[1]).digest("hex");
    const code1Row = invitesTable.find((i) => i.codeHash === code1Hash)!;
    const revRes = await trpcPost(
      "admin.revokeInvite",
      { id: code1Row.id },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(revRes.status).toBe(200);
    const revokedUseRes = await trpcPost("auth.registerProfessor", {
      termsAccepted: true,
      inviteCode: codes[1],
      teacherUsername: "dr.revoked",
      fullName: "د. كود ملغى",
      password: "ProfPassword2026",
    });
    expect(revokedUseRes.status).toBe(403);

    // Expire code[2] and verify rejection
    const code2Hash = crypto.createHash("sha256").update(codes[2]).digest("hex");
    const code2Row = invitesTable.find((i) => i.codeHash === code2Hash)!;
    code2Row.expiresAt = new Date(Date.now() - 60_000);
    const expiredUseRes = await trpcPost("auth.registerProfessor", {
      termsAccepted: true,
      inviteCode: codes[2],
      teacherUsername: "dr.expired",
      fullName: "د. كود منتهي",
      password: "ProfPassword2026",
    });
    expect(expiredUseRes.status).toBe(403);

    // Test 8: Concurrent race condition — TWO simultaneous requests using the EXACT SAME active code[3]
    resetAuthRateLimitBuckets();
    const [race1, race2] = await Promise.all([
      trpcPost("auth.registerProfessor", {
      termsAccepted: true,
        inviteCode: codes[3],
        teacherUsername: "dr.race_one",
        fullName: "د. سباق أول",
        password: "ProfPassword2026",
      }),
      trpcPost("auth.registerProfessor", {
      termsAccepted: true,
        inviteCode: codes[3],
        teacherUsername: "dr.race_two",
        fullName: "د. سباق ثاني",
        password: "ProfPassword2026",
      }),
    ]);
    const raceStatuses = [race1.status, race2.status].sort();
    expect(raceStatuses).toEqual([200, 403]);
    const createdRaceProfs = studentsTable.filter(
      (s) => s.teacherUsername === "dr.race_one" || s.teacherUsername === "dr.race_two"
    );
    expect(createdRaceProfs.length).toBe(1);
  });

  // Test 5: Professor & Admin strictly rejected from Google OAuth (both UI start route and direct API endpoints)
  it("5) يرفض دخول أو ربط Google لحساب الأستاذ أو الإدارة حتى عند استدعاء API مباشرة", async () => {
    const profLogin = await trpcPost("auth.loginProfessor", {
      teacherUsername: "dr.sara_it",
      password: "ProfPassword2026",
    });
    expect(profLogin.status).toBe(200);
    const profToken = profLogin.body?.result?.data?.json?.token;

    // 5a. Direct GET /api/auth/google/start with professor JWT -> 403
    const startWithProfJwt = await fetch(`${baseUrl}/api/auth/google/start`, {
      headers: { Authorization: `Bearer ${profToken}` },
      redirect: "manual",
    });
    expect(startWithProfJwt.status).toBe(403);

    // 5b. Direct GET /api/auth/google/start?role=professor -> 403
    const startWithRoleParam = await fetch(`${baseUrl}/api/auth/google/start?role=professor`, {
      redirect: "manual",
    });
    expect(startWithRoleParam.status).toBe(403);

    // 5c. Direct GET /api/auth/google/start with Admin JWT -> 403
    const startWithAdminJwt = await fetch(`${baseUrl}/api/auth/google/start`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      redirect: "manual",
    });
    expect(startWithAdminJwt.status).toBe(403);

    // 5d. Direct tRPC auth.linkGoogleForCurrentUser with professor JWT -> 403
    const fakeTicket = signGoogleOnboardingTicket({
      sub: "google-sub-prof-attempt",
      email: "prof@gmail.com",
      name: "Prof",
      emailVerified: true,
    });
    const linkAttempt = await trpcPost(
      "auth.linkGoogleForCurrentUser",
      { ticket: fakeTicket, password: "ProfPassword2026" },
      { Authorization: `Bearer ${profToken}` }
    );
    expect(linkAttempt.status).toBe(403);

    // 5e. Even if a professor somehow had a googleId in DB, callback strictly rejects with 403
    const profRow = studentsTable.find((s) => s.teacherUsername === "dr.sara_it")!;
    profRow.googleId = "google-sub-forced-prof";
    const startOk = await fetch(`${baseUrl}/api/auth/google/start?mode=login`, { redirect: "manual" });
    const u = new URL(startOk.headers.get("location")!);
    const st = u.searchParams.get("state")!;
    const nc = u.searchParams.get("nonce")!;
    const ck = (startOk.headers.get("set-cookie") || "").split(";")[0];
    setGoogleOAuthTestOverrides({
      exchangeCode: async () => ({ idToken: "prof-sub-tok" }),
      verifyIdToken: async () => ({
        iss: "https://accounts.google.com",
        aud: process.env.GOOGLE_CLIENT_ID,
        exp: Math.floor(Date.now() / 1000) + 600,
        nonce: nc,
        email_verified: true,
        sub: "google-sub-forced-prof",
        email: "prof@gmail.com",
        name: "Prof",
      }),
    });
    const cbProf = await fetch(`${baseUrl}/api/auth/google/callback?code=c&state=${st}`, {
      headers: { Cookie: ck },
      redirect: "manual",
    });
    expect(cbProf.status).toBe(403);
    profRow.googleId = null;
  });

  // Test 9: Neither student nor professor can self-escalate to admin or switch roles
  it("9) يمنع الطالب والأستاذ من ترقية أنفسهم إلى مدير أو تغيير الدور عبر التلاعب بالطلب", async () => {
    // Student trying to pass role: "admin" or role: "professor" to auth.register -> 403
    const escStudentToAdmin = await trpcPost("auth.register", {
      termsAccepted: true,
      studentID: "22119901",
      fullName: "محاولة تصعيد",
      email: "esc1@gu.edu.ly",
      password: "Password2026",
      role: "admin",
    });
    expect(escStudentToAdmin.status).toBe(403);

    const escStudentToProf = await trpcPost("auth.register", {
      termsAccepted: true,
      studentID: "22119902",
      fullName: "محاولة تصعيد أستاذ",
      email: "esc2@gu.edu.ly",
      password: "Password2026",
      role: "professor",
    });
    expect(escStudentToProf.status).toBe(403);

    // Professor registration trying to pass role: "admin" -> 403
    const escProfToAdmin = await trpcPost("auth.registerProfessor", {
      termsAccepted: true,
      inviteCode: "PROF-AAAAA-BBBBB-CCCCC-DDDDD",
      teacherUsername: "dr.hacker",
      fullName: "محاولة تصعيد مدير",
      password: "Password2026",
      role: "admin",
    });
    expect(escProfToAdmin.status).toBe(403);

    // Authenticated student and professor calling admin-only endpoint or switchProfile -> 403
    const studentLogin = await trpcPost("auth.loginStudent", {
      studentID: "01234567",
      password: "StudentPass2026",
    });
    const studentJwt = studentLogin.body?.result?.data?.json?.token;

    const profLogin = await trpcPost("auth.loginProfessor", {
      teacherUsername: "dr.sara_it",
      password: "ProfPassword2026",
    });
    const profJwt = profLogin.body?.result?.data?.json?.token;

    const studentAdminCall = await trpcPost(
      "admin.generateInvites",
      { count: 1 },
      { Authorization: `Bearer ${studentJwt}` }
    );
    expect(studentAdminCall.status).toBe(403);

    const profAdminCall = await trpcPost(
      "admin.generateInvites",
      { count: 1 },
      { Authorization: `Bearer ${profJwt}` }
    );
    expect(profAdminCall.status).toBe(403);

    const profSwitch = await trpcPost(
      "auth.switchProfile",
      { targetProfile: "moderator" },
      { Authorization: `Bearer ${profJwt}` }
    );
    expect(profSwitch.status).toBe(403);
  });

  // Test 10: Professor password recovery WITHOUT email via audited admin flow + forced password change
  it("10) يستعيد كلمة مرور الأستاذ بلا بريد عبر المسار الإداري المدقّق مع إلزام تغيير كلمة المرور المؤقتة", async () => {
    const profRow = studentsTable.find((s) => s.teacherUsername === "dr.sara_it")!;
    expect(profRow.email).toBeNull();

    // 10a. Professor requests recovery -> server MUST NOT claim an email was sent
    const reqRec = await trpcPost("auth.requestProfessorRecovery", {
      teacherUsername: "dr.sara_it",
    });
    expect(reqRec.status).toBe(200);
    expect(reqRec.body?.result?.data?.json?.emailSent).toBe(false);
    expect(reqRec.body?.result?.data?.json?.requiresAdminAssistance).toBe(true);

    // 10b. Admin issues audited one-time temporary password
    const auditBefore = adminNotificationsTable.length;
    const issueRes = await trpcPost(
      "admin.issueProfessorTemporaryPassword",
      { professorId: profRow.id },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(issueRes.status).toBe(200);
    const tempPassword: string = issueRes.body?.result?.data?.json?.temporaryPassword;
    expect(tempPassword).toBeTruthy();
    expect(issueRes.body?.result?.data?.json?.mustChangePassword).toBe(true);
    expect(adminNotificationsTable.length).toBeGreaterThan(auditBefore);
    // Audit log must NEVER contain the plaintext temporary password!
    expect(JSON.stringify(adminNotificationsTable).includes(tempPassword)).toBe(false);

    // 10c. Professor logs in with temporary password -> receives mustChangePassword=true
    const tempLogin = await trpcPost("auth.loginProfessor", {
      teacherUsername: "dr.sara_it",
      password: tempPassword,
    });
    expect(tempLogin.status).toBe(200);
    expect(tempLogin.body?.result?.data?.json?.mustChangePassword).toBe(true);
    const tempJwt = tempLogin.body?.result?.data?.json?.token;

    // 10d. Normal protected actions are BLOCKED (403) while mustChangePassword === true
    const blockedWhileForced = await trpcPost(
      "files.createUploadIntent",
      {
        fileName: "lecture.pdf",
        mimeType: "application/pdf",
        fileHash: crypto.createHash("sha256").update("forced-check").digest("hex"),
        fileSize: 2048,
      },
      { Authorization: `Bearer ${tempJwt}` }
    );
    expect(blockedWhileForced.status).toBe(403);

    // 10e. Professor sets a brand-new password via auth.changePassword -> succeeds (200)
    const changeRes = await trpcPost(
      "auth.changePassword",
      { currentPassword: tempPassword, newPassword: "BrandNewProfPassword2026!" },
      { Authorization: `Bearer ${tempJwt}` }
    );
    expect(changeRes.status).toBe(200);

    // 10f. Old temporary password fails (401); new password succeeds (200) with mustChangePassword=false
    const oldTempFail = await trpcPost("auth.loginProfessor", {
      teacherUsername: "dr.sara_it",
      password: tempPassword,
    });
    expect(oldTempFail.status).toBe(401);

    const newPassLogin = await trpcPost("auth.loginProfessor", {
      teacherUsername: "dr.sara_it",
      password: "BrandNewProfPassword2026!",
    });
    expect(newPassLogin.status).toBe(200);
    expect(newPassLogin.body?.result?.data?.json?.mustChangePassword).toBe(false);

    // Normal actions now work!
    const freshJwt = newPassLogin.body?.result?.data?.json?.token;
    const allowedAfterChange = await trpcPost(
      "files.createUploadIntent",
      {
        fileName: "lecture.pdf",
        mimeType: "application/pdf",
        fileHash: crypto.createHash("sha256").update("allowed-after-change").digest("hex"),
        fileSize: 2048,
      },
      { Authorization: `Bearer ${freshJwt}` }
    );
    expect(allowedAfterChange.status).toBe(200);
  });

  // Test 11: Brevo HTTP API (HTTPS 443) for forgotPassword + generic non-enumerating response on API failure
  it("11) يرسل بريد الاستعادة عبر Brevo HTTP API (HTTPS 443) دون كشف وجود الحساب عند الفشل", async () => {
    const originalFetch = globalThis.fetch;
    const recordedRequests: Array<{ url: string; method: string; headers: Record<string, string>; body: any }> = [];

    try {
      // 11a. Intercept outgoing Brevo HTTPS call while letting local test HTTP calls pass through
      globalThis.fetch = (async (input: any, init?: any) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.startsWith("https://api.brevo.com/")) {
          const headers = (init?.headers || {}) as Record<string, string>;
          const body = init?.body ? JSON.parse(String(init.body)) : null;
          recordedRequests.push({ url, method: init?.method || "GET", headers, body });
          return new Response(JSON.stringify({ messageId: "<brevo-mock-msg-001@smtp-relay.mailin.fr>" }), {
            status: 201,
            headers: { "content-type": "application/json" },
          });
        }
        return originalFetch(input, init);
      }) as typeof fetch;

      const existingRes = await trpcPost("auth.forgotPassword", {
        email: "leading.zero@gu.edu.ly",
      });
      expect(existingRes.status).toBe(200);
      expect(existingRes.body?.result?.data?.json?.success).toBe(true);
      const genericMsg = existingRes.body?.result?.data?.json?.message;

      // Verify exact outgoing Brevo v3 HTTPS request
      expect(recordedRequests.length).toBe(1);
      expect(recordedRequests[0].url).toBe("https://api.brevo.com/v3/smtp/email");
      expect(recordedRequests[0].method).toBe("POST");
      expect(recordedRequests[0].headers["api-key"]).toBe("test-brevo-api-key-mock-only");
      expect(recordedRequests[0].headers["content-type"]).toBe("application/json");
      expect(recordedRequests[0].body.sender.email).toBe("noreply@gharyan-archive.edu.ly");
      expect(recordedRequests[0].body.sender.name).toBe("GITA Platform");
      expect(recordedRequests[0].body.to).toEqual([{ email: "leading.zero@gu.edu.ly" }]);
      expect(recordedRequests[0].body.htmlContent).toContain("/reset-password?token=");
      expect(recordedRequests[0].body.textContent).toContain("/reset-password?token=");

      // Non-existing email returns the EXACT same generic message & sends 0 Brevo requests
      const missingRes = await trpcPost("auth.forgotPassword", {
        email: "nonexistent@gu.edu.ly",
      });
      expect(missingRes.status).toBe(200);
      expect(missingRes.body?.result?.data?.json?.message).toBe(genericMsg);
      expect(recordedRequests.length).toBe(1);

      // 11b. Brevo API failure (HTTP 500) MUST still return the exact same generic 200 response
      globalThis.fetch = (async (input: any, init?: any) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.startsWith("https://api.brevo.com/")) {
          return new Response(JSON.stringify({ code: "unauthorized", message: "Key not found" }), {
            status: 500,
            headers: { "content-type": "application/json" },
          });
        }
        return originalFetch(input, init);
      }) as typeof fetch;

      const failedApiRes = await trpcPost("auth.forgotPassword", {
        email: "leading.zero@gu.edu.ly",
      });
      expect(failedApiRes.status).toBe(200);
      expect(failedApiRes.body?.result?.data?.json?.success).toBe(true);
      expect(failedApiRes.body?.result?.data?.json?.message).toBe(genericMsg);

      // Network failure (fetch throws) MUST ALSO return the exact same generic 200 response
      globalThis.fetch = (async (input: any, init?: any) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.startsWith("https://api.brevo.com/")) {
          throw new Error("ECONNRESET");
        }
        return originalFetch(input, init);
      }) as typeof fetch;

      const netErrRes = await trpcPost("auth.forgotPassword", {
        email: "leading.zero@gu.edu.ly",
      });
      expect(netErrRes.status).toBe(200);
      expect(netErrRes.body?.result?.data?.json?.message).toBe(genericMsg);

      // Extract fresh reset token for resetPassword verification (reset rate buckets so hourly 3/email cap doesn't mask this sub-check)
      resetAuthRateLimitBuckets();
      const resetTokenMatch = recordedRequests[0].body.textContent.match(/token=([^\s]+)/);
      expect(resetTokenMatch?.[1]).toBeTruthy();
      const freshResetTokenRes = await (async () => {
        // Re-issue a fresh token since subsequent forgotPassword calls overwrote resetToken
        const captured: string[] = [];
        globalThis.fetch = (async (input: any, init?: any) => {
          const url = typeof input === "string" ? input : input.toString();
          if (url.startsWith("https://api.brevo.com/")) {
            const body = JSON.parse(String(init?.body));
            captured.push(body.textContent);
            return new Response(JSON.stringify({ messageId: "<mock-2>" }), { status: 201 });
          }
          return originalFetch(input, init);
        }) as typeof fetch;
        await trpcPost("auth.forgotPassword", { email: "leading.zero@gu.edu.ly" });
        return captured[0].match(/token=([^\s]+)/)?.[1]!;
      })();

      // Reset with common password "12345678" -> rejected (400)
      const resetCommon = await trpcPost("auth.resetPassword", {
        token: freshResetTokenRes,
        newPassword: "12345678",
      });
      expect(resetCommon.status).toBe(400);
      expect(resetCommon.body?.error?.json?.message).toContain("شائعة");

      // Reset with password equal to studentID "01234567" -> rejected (400)
      const resetSameId = await trpcPost("auth.resetPassword", {
        token: freshResetTokenRes,
        newPassword: "01234567",
      });
      expect(resetSameId.status).toBe(400);
      expect(resetSameId.body?.error?.json?.message).toContain("رقم القيد");

      // Reset with simple non-common passphrase (NO uppercase/digits/symbols!) -> succeeds (200)
      const resetValid = await trpcPost("auth.resetPassword", {
        token: freshResetTokenRes,
        newPassword: "gharyan-library-notes",
      });
      expect(resetValid.status).toBe(200);

      // Restore original password for subsequent tests
      const loginAfterReset = await trpcPost("auth.loginStudent", {
        studentID: "01234567",
        password: "gharyan-library-notes",
      });
      expect(loginAfterReset.status).toBe(200);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  // Test 12: Password denylist (1000+ common passwords + equals studentID/teacherUsername, no complexity rules)
  it("12) يرفض كلمات المرور الشائعة (أكثر من 1000) أو المطابقة لرقم القيد/المعرّف دون فرض شروط تعقيد", async () => {
    const { COMMON_PASSWORDS, COMMON_PASSWORDS_COUNT } = await import("../../shared/commonPasswords");
    expect(COMMON_PASSWORDS_COUNT).toBeGreaterThanOrEqual(1000);
    expect(COMMON_PASSWORDS.has("12345678")).toBe(true);
    expect(COMMON_PASSWORDS.has("11111111")).toBe(true);
    expect(COMMON_PASSWORDS.has("00000000")).toBe(true);
    expect(COMMON_PASSWORDS.has("password")).toBe(true);

    // Reject common passwords on student registration
    for (const weak of ["12345678", "11111111", "00000000", "password", "PASSWORD"]) {
      const r = await trpcPost("auth.registerStudent", {
      termsAccepted: true,
        studentID: "20268811",
        fullName: "طالب اختبار كلمة مرور",
        password: weak,
      });
      expect(r.status).toBe(400);
      expect(r.body?.error?.json?.message).toContain("شائعة");
    }

    // Reject password equal to studentID (ASCII and Arabic numerals)
    const sameAsId = await trpcPost("auth.registerStudent", {
      termsAccepted: true,
      studentID: "20268812",
      fullName: "طالب نفس الرقم",
      password: "20268812",
    });
    expect(sameAsId.status).toBe(400);
    expect(sameAsId.body?.error?.json?.message).toContain("رقم القيد");

    const sameAsIdArabic = await trpcPost("auth.registerStudent", {
      termsAccepted: true,
      studentID: "20268812",
      fullName: "طالب أرقام عربية",
      password: "٢٠٢٦٨٨١٢",
    });
    expect(sameAsIdArabic.status).toBe(400);

    // Reject password equal to teacherUsername on professor registration
    const sameAsTeacher = await trpcPost("auth.registerProfessor", {
      termsAccepted: true,
      inviteCode: "PROF-AAAAA-BBBBB-CCCCC-DDDDD",
      teacherUsername: "dr.khalid_cs",
      fullName: "د. خالد",
      password: "DR.KHALID_CS",
    });
    expect(sameAsTeacher.status).toBe(400);
    expect(sameAsTeacher.body?.error?.json?.message).toContain("اسم المستخدم");

    // Accept simple Arabic/lowercase passphrase WITHOUT uppercase, digits, or special chars
    const simpleValid = await trpcPost("auth.registerStudent", {
      termsAccepted: true,
      studentID: "20268819",
      fullName: "طالب عبارة بسيطة",
      email: "simple.pass@gu.edu.ly",
      password: "كتاب-الشبكات-غريان",
    });
    expect(simpleValid.status).toBe(200);
  });

  // Test 13: Rejecting/soft-deleting pending student frees studentID & email + Admin temp password for students
  it("13) رفض أو حذف طالب معلّق يحرّر رقم القيد والبريد، والأدمن يصدر كلمة مرور مؤقتة للطلبة مع سجل تدقيق", async () => {
    // 13a. Register a pending student
    const reg1 = await trpcPost("auth.registerStudent", {
      termsAccepted: true,
      studentID: "20267711",
      fullName: "طالب مرفوض",
      email: "reusable.student@gu.edu.ly",
      password: "gharyan-student-phrase",
    });
    expect(reg1.status).toBe(200);
    const rejectedRow = studentsTable.find((s) => s.studentID === "20267711")!;
    expect(rejectedRow.registrationStatus).toBe("pending");

    // 13b. Admin rejects the pending student -> archives & frees studentID + email
    const rejRes = await trpcPost(
      "admin.rejectStudent",
      { userId: rejectedRow.id, reason: "البيانات غير مطابقة لسجل الكلية" },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(rejRes.status).toBe(200);
    expect(rejectedRow.registrationStatus).toBe("rejected");
    expect(rejectedRow.verificationStatus).toBe("REJECTED");
    expect(rejectedRow.studentID).toBeNull();
    expect(rejectedRow.email).toBeNull();
    expect(rejectedRow.archivedStudentID).toBe("20267711");
    expect(rejectedRow.archivedEmail).toBe("reusable.student@gu.edu.ly");

    // 13c. Another student registers with the EXACT SAME studentID & email -> succeeds!
    const reg2 = await trpcPost("auth.registerStudent", {
      termsAccepted: true,
      studentID: "20267711",
      fullName: "طالب جديد بنفس الرقم",
      email: "reusable.student@gu.edu.ly",
      password: "another-safe-phrase",
    });
    expect(reg2.status).toBe(200);
    const activeStudent = studentsTable.find((s) => s.studentID === "20267711")!;
    expect(activeStudent.id).not.toBe(rejectedRow.id);

    // 13d. Admin approves the new student -> VERIFIED + approved
    const appRes = await trpcPost(
      "admin.approveStudent",
      { userId: activeStudent.id },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(appRes.status).toBe(200);
    expect(activeStudent.verificationStatus).toBe("VERIFIED");
    expect(activeStudent.registrationStatus).toBe("approved");

    // 13e. Admin issues audited temporary password for the student
    const auditBefore = adminNotificationsTable.length;
    const tempRes = await trpcPost(
      "admin.issueStudentTemporaryPassword",
      { studentDbId: activeStudent.id },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(tempRes.status).toBe(200);
    const tempPass: string = tempRes.body?.result?.data?.json?.temporaryPassword;
    expect(tempPass).toBeTruthy();
    expect(tempRes.body?.result?.data?.json?.mustChangePassword).toBe(true);
    expect(adminNotificationsTable.length).toBeGreaterThan(auditBefore);
    // Audit entry MUST NOT expose plaintext temp password
    expect(JSON.stringify(adminNotificationsTable).includes(tempPass)).toBe(false);

    // 13f. Student logs in with temp password -> blocked until changing password
    const tempLogin = await trpcPost("auth.loginStudent", {
      studentID: "20267711",
      password: tempPass,
    });
    expect(tempLogin.status).toBe(200);
    expect(tempLogin.body?.result?.data?.json?.mustChangePassword).toBe(true);
    const tempJwt = tempLogin.body?.result?.data?.json?.token;

    const blockedComment = await trpcPost(
      "comments.create",
      { fileId: 1, content: "محاولة قبل التغيير" },
      { Authorization: `Bearer ${tempJwt}` }
    );
    expect(blockedComment.status).toBe(403);

    // Changing to common password OR studentID -> rejected (400)
    const weakChange = await trpcPost(
      "auth.changePassword",
      { currentPassword: tempPass, newPassword: "00000000" },
      { Authorization: `Bearer ${tempJwt}` }
    );
    expect(weakChange.status).toBe(400);

    const sameIdChange = await trpcPost(
      "auth.changePassword",
      { currentPassword: tempPass, newPassword: "20267711" },
      { Authorization: `Bearer ${tempJwt}` }
    );
    expect(sameIdChange.status).toBe(400);

    // Valid password change succeeds -> student can now comment!
    const okChange = await trpcPost(
      "auth.changePassword",
      { currentPassword: tempPass, newPassword: "my-personal-gharyan-pass" },
      { Authorization: `Bearer ${tempJwt}` }
    );
    expect(okChange.status).toBe(200);
    expect(activeStudent.mustChangePassword).toBe(false);
  });

  // Test 14: Comments plain-text storage + React JSX escaping (no double-encoding, no XSS)
  it("14) يخزّن التعليقات كنص عادي بدون ترميز مزدوج ويعتمد على React escape في العرض", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");

    const loginRes = await trpcPost("auth.loginStudent", {
      studentID: "20267711",
      password: "my-personal-gharyan-pass",
    });
    expect(loginRes.status).toBe(200);
    const jwt = loginRes.body?.result?.data?.json?.token;

    const payloads = [
      "a & b",
      "x < y",
      "<b>hi</b><script>alert(1)</script>",
    ];

    for (const content of payloads) {
      const cRes = await trpcPost(
        "comments.create",
        { fileId: 1, content },
        { Authorization: `Bearer ${jwt}` }
      );
      expect(cRes.status).toBe(200);
    }

    const listRes = await trpcGet(
      "comments.list",
      { fileId: 1 },
      { Authorization: `Bearer ${jwt}` }
    );
    expect(listRes.status).toBe(200);
    const listed: Array<{ content: string }> = listRes.body?.result?.data?.json || [];
    const contents = listed.map((c) => c.content);

    // Stored and returned verbatim (plain text, zero HTML entity encoding in DB/API)
    expect(contents).toContain("a & b");
    expect(contents).toContain("x < y");
    expect(contents).toContain("<b>hi</b><script>alert(1)</script>");

    // Verify actual React JSX rendering output (exact same `{comment.content}` used in CommentSection & CommentsSection)
    const renderedAmp = renderToStaticMarkup(React.createElement("p", null, "a & b"));
    const renderedLt = renderToStaticMarkup(React.createElement("p", null, "x < y"));
    const renderedXss = renderToStaticMarkup(
      React.createElement("p", null, "<b>hi</b><script>alert(1)</script>")
    );

    expect(renderedAmp).toBe("<p>a &amp; b</p>"); // No &amp;amp; double-encoding!
    expect(renderedLt).toBe("<p>x &lt; y</p>");
    expect(renderedXss).toBe("<p>&lt;b&gt;hi&lt;/b&gt;&lt;script&gt;alert(1)&lt;/script&gt;</p>");
    expect(renderedXss).not.toContain("<script>");
    expect(renderedXss).not.toContain("<b>");
  });

  // Test 15: Legacy auth.login cannot bypass studentID policy & SCHEMA_SQL disabled in production
  it("15) يمنع auth.login القديم الدخول بالإيميل ويعطّل SCHEMA_SQL في NODE_ENV=production", async () => {
    const emailBypass = await trpcPost("auth.login", {
      email: "leading.zero@gu.edu.ly",
      password: "gharyan-library-notes",
    });
    expect(emailBypass.status).toBe(400);

    const extraEmailField = await trpcPost("auth.login", {
      studentID: "01234567",
      email: "leading.zero@gu.edu.ly",
      password: "gharyan-library-notes",
    });
    expect(extraEmailField.status).toBe(400);

    const { shouldRunLegacySchemaSql } = await import("../db");
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "production";
      expect(shouldRunLegacySchemaSql()).toBe(false);
      process.env.NODE_ENV = "development";
      expect(shouldRunLegacySchemaSql()).toBe(true);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  // Test 16: Updated rate limits (register=60/15m IP, Google=120/15m IP, forgotPassword=10/IP + 3/email/hour + configurable global daily cap)
  it("16) يطبّق حدود register=60 وGoogle=120 وforgotPassword (10/IP و3/إيميل/ساعة وسقف يومي قابل للضبط) برد عام لا يكشف شيئاً", async () => {
    const {
      REGISTER_IP_MAX,
      DEFAULT_MAIL_DAILY_LIMIT,
      getMailDailyLimit,
    } = await import("../_core/authRateLimit");

    expect(REGISTER_IP_MAX).toBe(60);
    expect(DEFAULT_MAIL_DAILY_LIMIT).toBe(200);
    const prevDailyEnv = process.env.MAIL_DAILY_LIMIT;
    delete process.env.MAIL_DAILY_LIMIT;
    expect(getMailDailyLimit()).toBe(200);

    // Check Google OAuth route exposes 120/15m rate limit header
    const gStartRes = await fetch(`${baseUrl}/api/auth/google/start`, { redirect: "manual" });
    expect(gStartRes.headers.get("ratelimit-limit")).toBe("120");

    // Seed 12 students with distinct emails in mock DB for forgotPassword rate-limit testing
    const seededEmails: string[] = [];
    for (let i = 0; i < 12; i++) {
      const email = `fp.rate.${i}@gu.edu.ly`;
      seededEmails.push(email);
      studentsTable.push({
        id: nextStudentId++,
        studentID: `202691${String(i).padStart(2, "0")}`,
        teacherUsername: null,
        googleId: null,
        archivedStudentID: null,
        archivedEmail: null,
        archivedTeacherUsername: null,
        archivedGoogleId: null,
        passwordHash: "dummy",
        passwordChangedAt: null,
        mustChangePassword: false,
        fullName: `طالب ${i}`,
        role: "student",
        isModerator: false,
        moderatorPermissions: null,
        email,
        verificationStatus: "VERIFIED",
        registrationStatus: "approved",
        isApproved: true,
        isAccountLocked: false,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    const originalFetch = globalThis.fetch;
    let brevoSendCount = 0;
    try {
      globalThis.fetch = (async (input: any, init?: any) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.startsWith("https://api.brevo.com/")) {
          brevoSendCount++;
          return new Response(JSON.stringify({ messageId: `<fp-${brevoSendCount}>` }), { status: 201 });
        }
        return originalFetch(input, init);
      }) as typeof fetch;

      const EXPECTED_GENERIC = "إذا كان البريد مسجلاً لدينا، ستصلك رسالة الاستعادة قريباً.";

      // 16a. Per-email hourly cap (3 / hour): 4 requests from 4 DIFFERENT IPs for SAME existing email -> 3 sent, 4th suppressed with identical generic 200
      resetAuthRateLimitBuckets();
      brevoSendCount = 0;
      for (let i = 1; i <= 4; i++) {
        const r = await trpcPost(
          "auth.forgotPassword",
          { email: seededEmails[0] },
          { "X-Forwarded-For": `198.51.100.${i}` }
        );
        expect(r.status).toBe(200);
        expect(r.body?.result?.data?.json?.message).toBe(EXPECTED_GENERIC);
      }
      expect(brevoSendCount).toBe(3);

      // Same 4 requests for a NON-EXISTING email return the exact same generic 200 and 0 Brevo calls
      for (let i = 1; i <= 4; i++) {
        const r = await trpcPost(
          "auth.forgotPassword",
          { email: "does-not-exist@gu.edu.ly" },
          { "X-Forwarded-For": `198.51.100.${20 + i}` }
        );
        expect(r.status).toBe(200);
        expect(r.body?.result?.data?.json?.message).toBe(EXPECTED_GENERIC);
      }
      expect(brevoSendCount).toBe(3);

      // 16b. Per-IP cap (10 / 15m): 11 requests from ONE IP for 11 distinct existing emails -> strictly 10 sent, 11th suppressed with generic 200
      resetAuthRateLimitBuckets();
      brevoSendCount = 0;
      for (let i = 0; i < 11; i++) {
        const r = await trpcPost(
          "auth.forgotPassword",
          { email: seededEmails[i] },
          { "X-Forwarded-For": "203.0.113.55" }
        );
        expect(r.status).toBe(200);
        expect(r.body?.result?.data?.json?.message).toBe(EXPECTED_GENERIC);
      }
      expect(brevoSendCount).toBe(10);

      // 16c. Global daily cap via MAIL_DAILY_LIMIT=2: 3 distinct IPs + 3 distinct emails -> strictly 2 sent, 3rd suppressed with generic 200
      resetAuthRateLimitBuckets();
      brevoSendCount = 0;
      process.env.MAIL_DAILY_LIMIT = "2";
      expect(getMailDailyLimit()).toBe(2);
      for (let i = 0; i < 3; i++) {
        const r = await trpcPost(
          "auth.forgotPassword",
          { email: seededEmails[i] },
          { "X-Forwarded-For": `192.0.2.${10 + i}` }
        );
        expect(r.status).toBe(200);
        expect(r.body?.result?.data?.json?.message).toBe(EXPECTED_GENERIC);
      }
      expect(brevoSendCount).toBe(2);
    } finally {
      globalThis.fetch = originalFetch;
      if (prevDailyEnv === undefined) delete process.env.MAIL_DAILY_LIMIT;
      else process.env.MAIL_DAILY_LIMIT = prevDailyEnv;
    }
  });

  // Test 17: Alternating auth.login & auth.loginStudent share the exact same IP+studentID rate-limit bucket (6 fails -> 7th is 429)
  it("17) 6 محاولات فاشلة مبدّلة بين auth.login وauth.loginStudent لنفس IP+studentID، والسابعة تُحظر بـ 429", async () => {
    const ipHeader = { "X-Forwarded-For": "198.51.100.77" };
    const routes = [
      "auth.login",
      "auth.loginStudent",
      "auth.login",
      "auth.loginStudent",
      "auth.login",
      "auth.loginStudent",
    ] as const;

    for (let i = 0; i < routes.length; i++) {
      const r = await trpcPost(
        routes[i],
        { studentID: i % 2 === 0 ? "01234567" : "٠١٢٣٤٥٦٧", password: "wrong-pass-attempt" },
        ipHeader
      );
      expect(r.status).toBe(401);
    }

    // 7th attempt — even with the CORRECT password — MUST be blocked with HTTP 429!
    const seventh = await trpcPost(
      "auth.loginStudent",
      { studentID: "01234567", password: "gharyan-library-notes" },
      ipHeader
    );
    expect(seventh.status).toBe(429);
  });

  // Test 18: auth.updateEmail & auth.changePassword require currentPassword; passwordChangedAt revokes pre-change JWT with 401
  it("18) updateEmail وchangePassword يشترطان كلمة المرور الحالية، وأي توكن أُصدر قبل passwordChangedAt يُرفض بـ 401", async () => {
    const loginBefore = await trpcPost("auth.loginStudent", {
      studentID: "20267711",
      password: "my-personal-gharyan-pass",
    });
    expect(loginBefore.status).toBe(200);
    const oldToken: string = loginBefore.body?.result?.data?.json?.token;

    // 18a. updateEmail WITHOUT currentPassword -> 400
    const noPassEmail = await trpcPost(
      "auth.updateEmail",
      { email: "new.email@gu.edu.ly" },
      { Authorization: `Bearer ${oldToken}` }
    );
    expect(noPassEmail.status).toBe(400);

    // 18b. updateEmail with WRONG currentPassword -> 401
    const wrongPassEmail = await trpcPost(
      "auth.updateEmail",
      { email: "new.email@gu.edu.ly", currentPassword: "wrong-password-here" },
      { Authorization: `Bearer ${oldToken}` }
    );
    expect(wrongPassEmail.status).toBe(401);

    // 18c. updateEmail with CORRECT currentPassword -> 200
    const okEmail = await trpcPost(
      "auth.updateEmail",
      { email: "verified.new@gu.edu.ly", currentPassword: "my-personal-gharyan-pass" },
      { Authorization: `Bearer ${oldToken}` }
    );
    expect(okEmail.status).toBe(200);

    // 18d. changePassword with WRONG currentPassword -> 401
    const wrongChange = await trpcPost(
      "auth.changePassword",
      { currentPassword: "wrong-password-here", newPassword: "second-personal-phrase" },
      { Authorization: `Bearer ${oldToken}` }
    );
    expect(wrongChange.status).toBe(401);

    // Ensure at least 5ms elapse before changing password so oldToken.iatMs < passwordChangedAt
    await new Promise((r) => setTimeout(r, 10));

    // 18e. changePassword with CORRECT currentPassword -> 200 + updates passwordChangedAt + returns newToken
    const okChange = await trpcPost(
      "auth.changePassword",
      { currentPassword: "my-personal-gharyan-pass", newPassword: "second-personal-phrase" },
      { Authorization: `Bearer ${oldToken}` }
    );
    expect(okChange.status).toBe(200);
    const newToken: string = okChange.body?.result?.data?.json?.token;
    expect(newToken).toBeTruthy();

    // 18f. OLD token issued BEFORE passwordChangedAt MUST be rejected with HTTP 401!
    const oldTokenOnProtected = await trpcPost(
      "comments.create",
      { fileId: 1, content: "محاولة بتوكن قديم" },
      { Authorization: `Bearer ${oldToken}` }
    );
    expect(oldTokenOnProtected.status).toBe(401);

    const oldTokenOnUpdateEmail = await trpcPost(
      "auth.updateEmail",
      { email: "another@gu.edu.ly", currentPassword: "second-personal-phrase" },
      { Authorization: `Bearer ${oldToken}` }
    );
    expect(oldTokenOnUpdateEmail.status).toBe(401);

    // auth.me with oldToken treats session as revoked (returns null)
    const oldTokenMe = await trpcGet("auth.me", undefined, { Authorization: `Bearer ${oldToken}` });
    expect(oldTokenMe.status).toBe(200);
    expect(oldTokenMe.body?.result?.data?.json).toBeNull();

    // 18g. NEW token issued AFTER passwordChangedAt works normally (200)
    const newTokenOnProtected = await trpcPost(
      "comments.create",
      { fileId: 1, content: "تعليق بالتوكن الجديد بعد التغيير" },
      { Authorization: `Bearer ${newToken}` }
    );
    expect(newTokenOnProtected.status).toBe(200);
  });

  // Test 19: Google Sheets valueInputOption=RAW + Formula Injection Neutralization in Sheets & XLSX
  it("19) يرسل صف Google Sheets بخيار valueInputOption=RAW ويحيّد حقن الصيغ (= + - @ tab CR) في Sheets وXLSX", async () => {
    const zlib = await import("node:zlib");
    const {
      appendStudentToGoogleSheet,
      buildStudentsXlsxBuffer,
      neutralizeSpreadsheetCell,
    } = await import("../studentExport");

    expect(neutralizeSpreadsheetCell('=HYPERLINK("http://x","y")')).toBe('\'=HYPERLINK("http://x","y")');
    expect(neutralizeSpreadsheetCell("=1+1")).toBe("'=1+1");
    expect(neutralizeSpreadsheetCell("+SUM(1,2)")).toBe("'+SUM(1,2)");
    expect(neutralizeSpreadsheetCell("-2+3")).toBe("'-2+3");
    expect(neutralizeSpreadsheetCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(neutralizeSpreadsheetCell("\t=1+1")).toBe("'\t=1+1");
    expect(neutralizeSpreadsheetCell("\r=1+1")).toBe("'\r=1+1");
    expect(neutralizeSpreadsheetCell("طالب عادي")).toBe("طالب عادي");

    const prevSheetId = process.env.GOOGLE_SHEET_ID;
    process.env.GOOGLE_SHEET_ID = "test-sheet-id-123";
    const capturedCalls: Array<{ url: string; body: any }> = [];
    try {
      const mockFetch = (async (url: any, init?: any) => {
        capturedCalls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        return new Response(JSON.stringify({ updates: { updatedRows: 1 } }), { status: 200 });
      }) as typeof fetch;

      const row1 = {
        id: 101,
        fullName: '=HYPERLINK("http://x","y")',
        studentID: "20261234",
        email: "formula1@gu.edu.ly",
        major: "تقنية المعلومات",
        createdAt: "2026-11-22T00:00:00.000Z",
      };
      const row2 = {
        id: 102,
        fullName: "=1+1",
        studentID: "20261235",
        email: "formula2@gu.edu.ly",
        major: "تقنية المعلومات",
        createdAt: "2026-11-22T00:00:00.000Z",
      };

      expect(await appendStudentToGoogleSheet(row1, { accessTokenOverride: "tok", fetchImpl: mockFetch })).toBe(true);
      expect(await appendStudentToGoogleSheet(row2, { accessTokenOverride: "tok", fetchImpl: mockFetch })).toBe(true);

      expect(capturedCalls.length).toBe(2);
      // MUST use valueInputOption=RAW (never USER_ENTERED)
      expect(capturedCalls[0].url).toContain(":append?valueInputOption=RAW");
      expect(capturedCalls[0].url).not.toContain("USER_ENTERED");
      expect(capturedCalls[0].body.values[0][1]).toBe('\'=HYPERLINK("http://x","y")');
      expect(capturedCalls[1].body.values[0][1]).toBe("'=1+1");

      // Verify XLSX buffer stores explicit inlineStr cells AND neutralizes all dangerous prefixes
      const xlsxBuf = buildStudentsXlsxBuffer([
        row1,
        row2,
        {
          id: 103,
          fullName: "+1+2",
          studentID: "20261236",
          email: "-test@gu.edu.ly",
          major: "@SUM(A1)",
          createdAt: "\t2026-11-22",
        },
      ]);

      // Extract xl/worksheets/sheet1.xml from the generated ZIP buffer
      let offset = 0;
      let sheetXml = "";
      while (offset + 30 <= xlsxBuf.length && xlsxBuf.readUInt32LE(offset) === 0x04034b50) {
        const compSize = xlsxBuf.readUInt32LE(offset + 18);
        const nameLen = xlsxBuf.readUInt16LE(offset + 26);
        const extraLen = xlsxBuf.readUInt16LE(offset + 28);
        const name = xlsxBuf.subarray(offset + 30, offset + 30 + nameLen).toString("utf8");
        const dataStart = offset + 30 + nameLen + extraLen;
        const compressed = xlsxBuf.subarray(dataStart, dataStart + compSize);
        if (name === "xl/worksheets/sheet1.xml") {
          sheetXml = zlib.inflateRawSync(compressed).toString("utf8");
          break;
        }
        offset = dataStart + compSize;
      }

      expect(sheetXml).toContain('t="inlineStr"');
      expect(sheetXml).not.toContain("<f>");
      expect(sheetXml).toContain("&apos;=HYPERLINK(&quot;http://x&quot;,&quot;y&quot;)");
      expect(sheetXml).toContain("&apos;=1+1");
      expect(sheetXml).toContain("&apos;+1+2");
      expect(sheetXml).toContain("&apos;-test@gu.edu.ly");
      expect(sheetXml).toContain("&apos;@SUM(A1)");
      expect(sheetXml).toContain("&apos;\t2026-11-22");
    } finally {
      if (prevSheetId === undefined) delete process.env.GOOGLE_SHEET_ID;
      else process.env.GOOGLE_SHEET_ID = prevSheetId;
    }
  });

  it("20) يعزل أكواد الدعوة الملغاة في تبويب منفصل، ويمنع الحذف النهائي للمستخدمة أو المرتبطة بحساب مع السماح بإخفاء المستخدمة، ويسجّل الحذف النهائي والتنظيف في audit_log، ويولّد GROUP BY متوافقاً مع TiDB", async () => {
    const genRes = await trpcPost(
      "admin.generateInvites",
      { count: 4, expiresInDays: 30 },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(genRes.status).toBe(200);
    const issued: string[] = genRes.body?.result?.data?.json?.codes || [];
    expect(issued.length).toBe(4);

    const findRowByRaw = (raw: string) => {
      const h = crypto.createHash("sha256").update(raw).digest("hex");
      return invitesTable.find((i) => i.codeHash === h)!;
    };

    // 1) Use issued[0] to register a professor (now status='used', linked via usedByStudentId)
    const regProf = await trpcPost("auth.registerProfessor", {
      termsAccepted: true,
      inviteCode: issued[0],
      teacherUsername: "dr.invite_lifecycle",
      fullName: "د. دورة حياة الكود",
      password: "ProfLifecyclePassword2026",
    });
    expect(regProf.status).toBe(200);
    const usedRow = findRowByRaw(issued[0]);
    expect(usedRow.status).toBe("used");
    expect(typeof usedRow.usedByStudentId).toBe("number");

    // 2) Revoke issued[1], issued[2], issued[3]
    const rev1 = findRowByRaw(issued[1]);
    const rev2 = findRowByRaw(issued[2]);
    const rev3 = findRowByRaw(issued[3]);
    for (const r of [rev1, rev2, rev3]) {
      const rr = await trpcPost(
        "admin.revokeInvite",
        { id: r.id },
        { Authorization: `Bearer ${adminToken}` }
      );
      expect(rr.status).toBe(200);
    }

    // Default list MUST exclude all revoked codes and include active + unhidden used codes
    const defaultList1 = await trpcGet("admin.listAllInvites", undefined, {
      Authorization: `Bearer ${adminToken}`,
    });
    expect(defaultList1.status).toBe(200);
    const defaultItems1: any[] = defaultList1.body?.result?.data?.json || [];
    expect(defaultItems1.some((x) => x.status === "revoked")).toBe(false);
    expect(defaultItems1.some((x) => x.id === usedRow.id)).toBe(true);

    // Revoked tab returns ONLY revoked codes
    const revokedList1 = await trpcGet(
      "admin.listAllInvites",
      { view: "revoked" },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(revokedList1.status).toBe(200);
    const revokedItems1: any[] = revokedList1.body?.result?.data?.json || [];
    expect(revokedItems1.every((x) => x.status === "revoked")).toBe(true);
    expect(revokedItems1.map((x) => x.id)).toEqual(
      expect.arrayContaining([rev1.id, rev2.id, rev3.id])
    );

    // 3) Used code CANNOT be hard-deleted or revoked — only hidden/unhidden
    const deleteUsedAttempt = await trpcPost(
      "admin.hardDeleteInvite",
      { id: usedRow.id },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(deleteUsedAttempt.status).toBe(400);
    expect(invitesTable.some((i) => i.id === usedRow.id)).toBe(true);

    const revokeUsedAttempt = await trpcPost(
      "admin.revokeInvite",
      { id: usedRow.id },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(revokeUsedAttempt.status).toBe(400);

    const hideUsedRes = await trpcPost(
      "admin.hideUsedInvite",
      { id: usedRow.id, hidden: true },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(hideUsedRes.status).toBe(200);

    const defaultListAfterHide = await trpcGet("admin.listAllInvites", undefined, {
      Authorization: `Bearer ${adminToken}`,
    });
    const defaultItemsAfterHide: any[] = defaultListAfterHide.body?.result?.data?.json || [];
    expect(defaultItemsAfterHide.some((x) => x.id === usedRow.id)).toBe(false);
    expect(invitesTable.some((i) => i.id === usedRow.id)).toBe(true);

    // 4) Revoked code linked to an account CANNOT be hard-deleted and MUST survive bulk purge
    rev3.usedByStudentId = usedRow.usedByStudentId;
    const deleteLinkedRevoked = await trpcPost(
      "admin.hardDeleteInvite",
      { id: rev3.id },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(deleteLinkedRevoked.status).toBe(400);

    // 5) Single hard-delete on unlinked revoked code rev1 succeeds and writes audit_log
    const auditCountBefore = auditLogTable.length;
    const hardDel1 = await trpcPost(
      "admin.hardDeleteInvite",
      { id: rev1.id },
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(hardDel1.status).toBe(200);
    expect(invitesTable.some((i) => i.id === rev1.id)).toBe(false);
    const singleAudit = auditLogTable.find(
      (a, idx) => idx >= auditCountBefore && a.action === "invite.hard_delete"
    );
    expect(singleAudit).toBeDefined();
    expect(singleAudit?.entityType).toBe("professor_invite");
    expect(singleAudit?.entityId).toBe(String(rev1.id));

    // 6) Bulk purge ("تنظيف الملغاة") deletes remaining unlinked revoked codes (rev2), preserves linked rev3 and usedRow, and writes audit_log
    const purgeRes = await trpcPost(
      "admin.purgeRevokedInvites",
      undefined,
      { Authorization: `Bearer ${adminToken}` }
    );
    expect(purgeRes.status).toBe(200);
    expect(purgeRes.body?.result?.data?.json?.deletedCount).toBeGreaterThanOrEqual(1);
    expect(invitesTable.some((i) => i.id === rev2.id)).toBe(false);
    expect(invitesTable.some((i) => i.id === rev3.id)).toBe(true);
    expect(invitesTable.some((i) => i.id === usedRow.id)).toBe(true);

    const purgeAudit = auditLogTable.find((a) => a.action === "invite.purge_revoked");
    expect(purgeAudit).toBeDefined();
    expect(purgeAudit?.entityId).toBe("bulk");

    // 7) Verify getAdvancedSystemStats uses TiDB ONLY_FULL_GROUP_BY-safe derived column `daily_src`.`uploadDay`
    const dbMod = await import("../db");
    capturedSelectQueries.length = 0;
    await dbMod.getAdvancedSystemStats();
    expect(capturedSelectQueries.length).toBe(1);
    const statsSql = capturedSelectQueries[0];
    expect(statsSql).toContain("`daily_src`");
    expect(statsSql).toMatch(/group by (`daily_src`\.)?`uploadDay`/i);
  });
});
