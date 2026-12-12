import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { setupWebSocket } from "../ws";

const requireCjs = createRequire(import.meta.url);
const WebSocketClient = requireCjs("ws");
const { WebSocketServer } = requireCjs("ws");

vi.hoisted(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "vitest-phase0-student-jwt-secret-32-chars";
  process.env.ADMIN_JWT_SECRET = process.env.ADMIN_JWT_SECRET || "vitest-phase0-admin-jwt-secret-32-chars";
  process.env.RESET_TOKEN_SECRET = process.env.RESET_TOKEN_SECRET || "vitest-phase0-reset-secret-32-chars";
});

const mockSettingsStore = new Map<
  number,
  {
    collegeId: number;
    currentAcademicYear: string;
    currentTerm: string;
    allowCurrentTermExams: boolean;
    updatedBy: string | null;
    updatedAt: Date | null;
  }
>();

const mockTakedownStore: Array<{
  id: number;
  collegeId: number;
  requesterName: string;
  requesterRole: "professor" | "administration" | "rights_holder" | "student" | "other";
  targetReference: string;
  fileId: number | null;
  reason: string;
  contactInfo: string;
  status: "new" | "in_progress" | "resolved";
  adminNotes: string | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}> = [];

const mockStudentsStore = new Map<number, any>();

vi.mock("../db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db")>();
  return {
    ...actual,
    getStudentByDbId: vi.fn(async (id: number) => mockStudentsStore.get(id) ?? null),
    getAppSettingsForCollege: vi.fn(async (collegeId: number = 1) => {
      return (
        mockSettingsStore.get(collegeId) ?? {
          collegeId,
          currentAcademicYear: "2025-2026",
          currentTerm: "Spring",
          allowCurrentTermExams: false,
          updatedBy: null,
          updatedAt: null,
        }
      );
    }),
    upsertAppSettingsForCollege: vi.fn(async (collegeId: number, updates: any) => {
      const next = {
        collegeId,
        currentAcademicYear: updates.currentAcademicYear,
        currentTerm: updates.currentTerm,
        allowCurrentTermExams: Boolean(updates.allowCurrentTermExams),
        updatedBy: updates.updatedBy ?? null,
        updatedAt: new Date(),
      };
      mockSettingsStore.set(collegeId, next);
      return next;
    }),
    createTakedownRequestRecord: vi.fn(async (input: any) => {
      const id = mockTakedownStore.length + 1;
      const now = new Date();
      mockTakedownStore.push({
        id,
        collegeId: input.collegeId ?? 1,
        requesterName: input.requesterName,
        requesterRole: input.requesterRole,
        targetReference: input.targetReference,
        fileId: input.fileId ?? null,
        reason: input.reason,
        contactInfo: input.contactInfo,
        status: "new",
        adminNotes: null,
        resolvedBy: null,
        resolvedAt: null,
        createdAt: now,
        updatedAt: now,
      });
      return { id, collegeId: input.collegeId ?? 1 };
    }),
    listTakedownRequestsRecords: vi.fn(async (params: any) => {
      const filtered = mockTakedownStore.filter((row) => {
        if (params.collegeId && row.collegeId !== params.collegeId) return false;
        if (params.status && row.status !== params.status) return false;
        return true;
      });
      const slice = filtered.slice(params.offset, params.offset + params.limit);
      return { items: slice, total: filtered.length };
    }),
    updateTakedownRequestStatusRecord: vi.fn(async (params: any) => {
      const found = mockTakedownStore.find((r) => r.id === params.id);
      if (!found) return null;
      if (params.collegeId && found.collegeId !== params.collegeId) {
        return "FORBIDDEN_COLLEGE" as const;
      }
      found.status = params.status;
      if (params.adminNotes !== undefined) {
        found.adminNotes = params.adminNotes;
      }
      found.resolvedAt = params.status === "resolved" ? new Date() : null;
      found.resolvedBy = params.status === "resolved" ? params.resolvedBy : null;
      found.updatedAt = new Date();
      return found;
    }),
  };
});

import { buildHealthzPayload, evaluateReadyz } from "../_core/health";
import { getRobotsDirectiveForPath } from "../../shared/robotsPolicy";
import {
  evaluateExamUploadPolicy,
  normalizeAcademicTerm,
  normalizeAcademicYear,
} from "../../shared/examPolicy";
import {
  fetchWithColdStartWakeup,
  getServerWakeupSnapshot,
  resetServerWakeupStateForTests,
  SERVER_WAKEUP_MESSAGE,
} from "../../client/src/lib/serverWakeup";
import { router } from "../_core/trpc";
import { settingsRouter, takedownRouter, normalizePlainUserText } from "../routers/phase0Router";
import { generateAdminToken, generateToken } from "../auth";
import { resetAuthRateLimitBuckets } from "../_core/authRateLimit";
import {
  assertSafeStagingRestoreUrl,
  pickLatestBackupObject,
  downloadBackupFromB2,
} from "../../scripts/restore-db.mjs";

const phase0TestRouter = router({
  settings: settingsRouter,
  takedown: takedownRouter,
});

function makeCtx(opts: { ip?: string; token?: string } = {}) {
  return {
    req: {
      ip: opts.ip || "10.20.30.40",
      headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {},
      cookies: {},
      socket: { remoteAddress: opts.ip || "10.20.30.40" },
    } as any,
    res: {} as any,
    user: null,
  };
}

describe("Phase 0: Stability, Launch Readiness, Indexing, Exam Policy, Takedowns & Restore", () => {
  beforeEach(() => {
    mockSettingsStore.clear();
    mockTakedownStore.length = 0;
    mockStudentsStore.clear();
    resetAuthRateLimitBuckets();
    resetServerWakeupStateForTests();

    mockStudentsStore.set(10, {
      id: 10,
      collegeId: 1,
      studentID: "20250010",
      fullName: "طالب تقنية معلومات",
      role: "student",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
      isModerator: false,
      isAccountLocked: false,
      deletedAt: null,
    });

    mockStudentsStore.set(20, {
      id: 20,
      collegeId: 1,
      studentID: "20250020",
      fullName: "مشرف كلية 1",
      role: "moderator",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
      isModerator: true,
      isAccountLocked: false,
      deletedAt: null,
    });

    mockStudentsStore.set(99, {
      id: 99,
      collegeId: 2,
      studentID: "20250099",
      fullName: "مدير كلية 2",
      role: "admin",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
      isModerator: false,
      isAccountLocked: false,
      deletedAt: null,
    });
  });

  it("1) يفصل بين /healthz الفوري بلا قاعدة بيانات و /readyz الذي يفحص القاعدة مع مهلة زمنية دون تسريب أسرار", async () => {
    const liveness = buildHealthzPayload();
    expect(liveness.status).toBe("ok");
    expect(typeof liveness.uptime).toBe("number");

    const readyOk = await evaluateReadyz(async () => true, 200);
    expect(readyOk.statusCode).toBe(200);
    expect(readyOk.body).toMatchObject({ status: "ready", db: "ok" });

    const readyDown = await evaluateReadyz(async () => {
      throw new Error("mysql://user:TopSecretPass99@tidb.internal:4000/gita");
    }, 200);
    expect(readyDown.statusCode).toBe(503);
    expect(readyDown.body).toMatchObject({ status: "unavailable", db: "unreachable" });
    expect(JSON.stringify(readyDown)).not.toContain("TopSecretPass99");

    const readyTimeout = await evaluateReadyz(
      () => new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 250)),
      30
    );
    expect(readyTimeout.statusCode).toBe(503);
  });

  it("2) يفعّل شاشة إيقاظ الخادم عند تجاوز 3 ثوانٍ ويعيد المحاولة بتأخير تصاعدي حتى يستيقظ الخادم", async () => {
    expect(SERVER_WAKEUP_MESSAGE).toBe("جاري تشغيل الخادم، لحظات...");

    // Slow first request (> thresholdMs) shows wakeup state then clears it upon response
    let observedWakeupDuringSlowCall = false;
    const slowFetch = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 45));
      observedWakeupDuringSlowCall = getServerWakeupSnapshot().isWakingUp;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const slowResp = await fetchWithColdStartWakeup("https://api.example.test/api/trpc/auth.me", undefined, {
      fetchImpl: slowFetch as any,
      thresholdMs: 15,
      backoffDelaysMs: [10, 20],
      isOnline: () => true,
    });
    expect(slowResp.status).toBe(200);
    expect(observedWakeupDuringSlowCall).toBe(true);
    expect(getServerWakeupSnapshot()).toMatchObject({
      isWakingUp: false,
      hasEverConnected: true,
    });

    // Transient 502/network cold-start on POST mutation probes /api/healthz first and executes POST only once after wakeup
    resetServerWakeupStateForTests();
    let postExecutions = 0;
    let healthProbes = 0;
    const coldMutationFetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(url);
      if (urlStr.includes("/healthz")) {
        healthProbes += 1;
        if (healthProbes < 2) {
          return new Response("warming", { status: 503 });
        }
        return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
      }
      postExecutions += 1;
      if (postExecutions === 1) {
        return new Response("Bad Gateway", { status: 502 });
      }
      expect(init?.method).toBe("POST");
      return new Response(JSON.stringify({ result: "created" }), { status: 200 });
    });

    const mutResp = await fetchWithColdStartWakeup(
      "https://api.example.test/api/trpc/auth.login",
      { method: "POST" },
      {
        fetchImpl: coldMutationFetch as any,
        thresholdMs: 20,
        backoffDelaysMs: [5, 10, 20],
        healthUrl: "https://api.example.test/api/healthz",
        isOnline: () => true,
      }
    );
    expect(mutResp.status).toBe(200);
    expect(healthProbes).toBe(2);
    expect(postExecutions).toBe(2); // 1st hit 502 before Express, 2nd executed once after /healthz returned 200
    expect(getServerWakeupSnapshot().isWakingUp).toBe(false);
  });

  it("3) يفرض منع الفهرسة (noindex, nofollow) و robots.txt على كل المسارات عدا / و /privacy", () => {
    expect(getRobotsDirectiveForPath("/")).toBe("index, follow");
    expect(getRobotsDirectiveForPath("/privacy")).toBe("index, follow");
    expect(getRobotsDirectiveForPath("/privacy/")).toBe("index, follow");
    expect(getRobotsDirectiveForPath("/privacy?ref=home")).toBe("index, follow");

    for (const nonPublic of [
      "/login",
      "/register",
      "/files",
      "/library",
      "/subject/12",
      "/upload",
      "/takedown",
      "/admin",
      "/professor/dashboard",
      "/api/trpc/files.list",
      "/unknown-page",
    ]) {
      expect(getRobotsDirectiveForPath(nonPublic)).toBe("noindex, nofollow");
    }

    const rootRobots = fs.readFileSync(path.resolve(process.cwd(), "public/robots.txt"), "utf8");
    const clientRobots = fs.readFileSync(path.resolve(process.cwd(), "client/public/robots.txt"), "utf8");
    expect(clientRobots).toBe(rootRobots);
    expect(clientRobots).toContain("Allow: /$");
    expect(clientRobots).toContain("Allow: /privacy$");
    expect(clientRobots).toContain("Disallow: /");

    const netlifyToml = fs.readFileSync(path.resolve(process.cwd(), "netlify.toml"), "utf8");
    expect(netlifyToml).toContain('for = "/privacy"');
    expect(netlifyToml).toContain('for = "/takedown*"');
    expect(netlifyToml).toContain('X-Robots-Tag = "noindex, nofollow"');
  });

  it("4) يطبّق قاعدة «امتحانات منتهية فقط» مع الإقرار الإلزامي ومطابقة الفصول بالعربية والإنجليزية وصلاحية المدير", async () => {
    expect(normalizeAcademicTerm("ربيع")).toBe("Spring");
    expect(normalizeAcademicTerm("Fall")).toBe("Fall");
    expect(normalizeAcademicTerm("خريف")).toBe("Fall");
    expect(normalizeAcademicYear("2025 / 2026")).toBe("2025-2026");

    const lockedPolicy = {
      currentAcademicYear: "2025-2026",
      currentTerm: "Spring",
      allowCurrentTermExams: false,
    };

    // Blocks exam_mid & exam_final for current term + year (even if written in Arabic "ربيع")
    const blockedMid = evaluateExamUploadPolicy({
      fileType: "exam_mid",
      academicYear: "2025-2026",
      semester: "ربيع",
      confirmPastExam: true,
      policy: lockedPolicy,
    });
    expect(blockedMid.allowed).toBe(false);
    if (!blockedMid.allowed) expect(blockedMid.code).toBe("FORBIDDEN");

    const blockedFinal = evaluateExamUploadPolicy({
      fileType: "exam_final",
      academicYear: "2025-2026",
      semester: "Spring",
      confirmPastExam: true,
      policy: lockedPolicy,
    });
    expect(blockedFinal.allowed).toBe(false);

    // Past semester is blocked if mandatory checkbox confirmPastExam is false/missing
    const missingCheckbox = evaluateExamUploadPolicy({
      fileType: "exam_mid",
      academicYear: "2024-2025",
      semester: "Fall",
      confirmPastExam: false,
      policy: lockedPolicy,
    });
    expect(missingCheckbox.allowed).toBe(false);
    if (!missingCheckbox.allowed) expect(missingCheckbox.code).toBe("BAD_REQUEST");

    // Past semester with confirmPastExam=true succeeds
    expect(
      evaluateExamUploadPolicy({
        fileType: "exam_mid",
        academicYear: "2024-2025",
        semester: "Fall",
        confirmPastExam: true,
        policy: lockedPolicy,
      })
    ).toEqual({ allowed: true });

    // Summaries & curricula in the current term remain allowed
    expect(
      evaluateExamUploadPolicy({
        fileType: "summary",
        academicYear: "2025-2026",
        semester: "Spring",
        policy: lockedPolicy,
      })
    ).toEqual({ allowed: true });

    // RBAC on settings.updateExamPolicy: student & moderator rejected, super-admin allowed
    const studentToken = generateToken("20250010", 10, "student", "1h");
    const modToken = generateToken("20250020", 20, "moderator", "1h", null, true);
    const adminToken = generateAdminToken("superadmin", "1h");

    const anonCaller = phase0TestRouter.createCaller(makeCtx());
    const studentCaller = phase0TestRouter.createCaller(makeCtx({ token: studentToken }));
    const modCaller = phase0TestRouter.createCaller(makeCtx({ token: modToken }));
    const adminCaller = phase0TestRouter.createCaller(makeCtx({ token: adminToken }));

    await expect(
      anonCaller.settings.updateExamPolicy({
        collegeId: 1,
        currentAcademicYear: "2025-2026",
        currentTerm: "Fall",
        allowCurrentTermExams: true,
      })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    await expect(
      studentCaller.settings.updateExamPolicy({
        collegeId: 1,
        currentAcademicYear: "2025-2026",
        currentTerm: "Fall",
        allowCurrentTermExams: true,
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await expect(
      modCaller.settings.updateExamPolicy({
        collegeId: 1,
        currentAcademicYear: "2025-2026",
        currentTerm: "Fall",
        allowCurrentTermExams: true,
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const updated = await adminCaller.settings.updateExamPolicy({
      collegeId: 1,
      currentAcademicYear: "2025-2026",
      currentTerm: "Spring",
      allowCurrentTermExams: true,
    });
    expect(updated.settings.allowCurrentTermExams).toBe(true);

    // Once allowCurrentTermExams=true, current-term exam with checkbox=true is allowed
    expect(
      evaluateExamUploadPolicy({
        fileType: "exam_final",
        academicYear: "2025-2026",
        semester: "Spring",
        confirmPastExam: true,
        policy: updated.settings,
      })
    ).toEqual({ allowed: true });
  });

  it("5) يحمي مسارات /takedown بحد المعدل (5/15m) وتنظيف النص الصرف وعزل الكليات وصلاحية المدير", async () => {
    expect(normalizePlainUserText("  د. سالم\u0000\u0007  ", false)).toBe("د. سالم");

    const publicCaller = phase0TestRouter.createCaller(makeCtx({ ip: "196.20.10.5" }));
    for (let i = 1; i <= 5; i++) {
      const res = await publicCaller.takedown.submit({
        collegeId: 1,
        requesterName: `د. مقدم الطلب ${i}`,
        requesterRole: "professor",
        targetReference: `مادة قواعد البيانات - امتحان ${i}`,
        reason: "هذا الملف يخص نموذج امتحان غير مخصص للنشر العام حالياً",
        contactInfo: "prof@gu.edu.ly",
      });
      expect(res.success).toBe(true);
    }

    // 6th request from the same IP within 15m MUST hit TOO_MANY_REQUESTS
    await expect(
      publicCaller.takedown.submit({
        collegeId: 1,
        requesterName: "طلب سادس",
        requesterRole: "other",
        targetReference: "ملف إضافي",
        reason: "تجاوز حد المعدل المسموح به لنفس العنوان",
        contactInfo: "test@gu.edu.ly",
      })
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });

    // Non-admins CANNOT list or update takedown requests
    await expect(publicCaller.takedown.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const studentToken = generateToken("20250010", 10, "student", "1h");
    const studentCaller = phase0TestRouter.createCaller(makeCtx({ token: studentToken }));
    await expect(studentCaller.takedown.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      studentCaller.takedown.updateStatus({ id: 1, status: "resolved" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // College-scoped admin (college 2) CANNOT update takedown belonging to college 1
    const college2AdminToken = generateToken("20250099", 99, "admin", "1h");
    const college2AdminCaller = phase0TestRouter.createCaller(makeCtx({ token: college2AdminToken }));
    await expect(
      college2AdminCaller.takedown.updateStatus({ id: 1, status: "resolved" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Super-admin lists and transitions status: new -> in_progress -> resolved
    const adminToken = generateAdminToken("superadmin", "1h");
    const adminCaller = phase0TestRouter.createCaller(makeCtx({ token: adminToken }));
    const listed = await adminCaller.takedown.list({ collegeId: 1, status: "new", limit: 10, offset: 0 });
    expect(listed.total).toBe(5);
    expect(listed.items.length).toBe(5);

    const inProg = await adminCaller.takedown.updateStatus({
      id: 1,
      status: "in_progress",
      adminNotes: "جاري التحقق من الملف مع القسم العلمي",
    });
    expect(inProg.item.status).toBe("in_progress");
    expect(inProg.item.resolvedAt).toBeNull();

    const resolved = await adminCaller.takedown.updateStatus({
      id: 1,
      status: "resolved",
      adminNotes: "تم إخفاء الملف وإبلاغ الدكتور",
    });
    expect(resolved.item.status).toBe("resolved");
    expect(resolved.item.resolvedAt).not.toBeNull();
  });

  it("6) يتحقق من حراس الأمان في restore-db.mjs واختيار أحدث نسخة احتياطية من B2 دون لمس قاعدة الإنتاج", async () => {
    const prodUrl = "mysql://prod_user:SuperSecretProd!@gateway01.aws.tidbcloud.com:4000/gita_prod";

    // Rejects missing target
    expect(() => assertSafeStagingRestoreUrl("", prodUrl)).toThrow(/Missing target/i);

    // Rejects identical URL or same host+port+db
    expect(() => assertSafeStagingRestoreUrl(prodUrl, prodUrl)).toThrow(/Safety abort/i);
    expect(() =>
      assertSafeStagingRestoreUrl(
        "mysql://other_user:OtherPass@gateway01.aws.tidbcloud.com:4000/gita_prod?ssl=true",
        prodUrl
      )
    ).toThrow(/Safety abort/i);

    // Rejects database name containing `prod` even on another host, and never leaks password
    let errText = "";
    try {
      assertSafeStagingRestoreUrl(
        "mysql://stg:MyStagingSecret77@127.0.0.1:3306/gita_prod_clone",
        prodUrl
      );
    } catch (e: any) {
      errText = String(e?.message || e);
    }
    expect(errText).toMatch(/Safety abort/i);
    expect(errText).not.toContain("MyStagingSecret77");
    expect(errText).not.toContain("SuperSecretProd!");

    // Accepts isolated staging database URL
    const validStaging = assertSafeStagingRestoreUrl(
      "mysql://stg_user:StgPass@gateway02.aws.tidbcloud.com:4000/gita_staging",
      prodUrl
    );
    expect(validStaging.dbName).toBe("gita_staging");
    expect(validStaging.isLocal).toBe(false);

    // Picks latest .sql.gz backup object and downloads via S3 mock
    const sampleGz = zlib.gzipSync(Buffer.from("SELECT 1;\n", "utf8"));
    const objects = [
      { Key: "backups/readme.txt", Size: 12, LastModified: new Date("2026-12-06T10:00:00Z") },
      {
        Key: "backups/gita-db-2026-12-04T02-00-00-000Z.sql.gz",
        Size: 500,
        LastModified: new Date("2026-12-04T02:00:00Z"),
      },
      {
        Key: "backups/gita-db-2026-12-06T02-00-00-000Z.sql.gz",
        Size: sampleGz.length,
        LastModified: new Date("2026-12-06T02:00:00Z"),
      },
    ];
    const latest = pickLatestBackupObject(objects);
    expect(latest?.Key).toBe("backups/gita-db-2026-12-06T02-00-00-000Z.sql.gz");

    const fakeS3 = {
      send: vi.fn(async (cmd: any) => {
        const name = cmd.constructor.name;
        if (name === "ListObjectsV2Command") {
          return { Contents: objects, IsTruncated: false };
        }
        if (name === "GetObjectCommand") {
          return { Body: sampleGz };
        }
        throw new Error(`Unexpected command ${name}`);
      }),
    };

    const downloaded = await downloadBackupFromB2({
      s3Client: fakeS3 as any,
      bucket: "gita-backups-private",
      explicitKey: null,
    });
    expect(downloaded.key).toBe("backups/gita-db-2026-12-06T02-00-00-000Z.sql.gz");
    expect(zlib.gunzipSync(downloaded.buffer).toString("utf8")).toBe("SELECT 1;\n");
  });

  it("rejects professors on WebSocket and confines broadcasts to one college", async () => {
    mockStudentsStore.set(30, { ...mockStudentsStore.get(10), id: 30, role: "professor" });
    const server = http.createServer();
    const manager = setupWebSocket(server);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as net.AddressInfo).port;
    const sockets: any[] = [];
    const connect = async (id: number) => {
      const ws = new WebSocketClient(`ws://127.0.0.1:${port}/ws`, {
        headers: { Authorization: `Bearer ${generateToken(String(id), id, "student")}` },
      });
      sockets.push(ws);
      await new Promise<void>((resolve, reject) => { ws.once("open", resolve); ws.once("error", reject); });
      return ws;
    };
    const ready = (ws: any) => new Promise<void>(resolve => {
      ws.once("message", () => resolve());
      ws.send("ping");
    });
    try {
      const queryOnly = new WebSocketClient(`ws://127.0.0.1:${port}/ws?token=${generateToken("10", 10, "student")}`);
      sockets.push(queryOnly);
      const queryCode = await new Promise<number>((resolve, reject) => {
        queryOnly.once("close", resolve); queryOnly.once("error", reject);
      });
      expect(queryCode).toBe(1008);
      const professor = new WebSocketClient(`ws://127.0.0.1:${port}/ws`, {
        headers: { Authorization: `Bearer ${generateToken("professor", 30, "professor")}` },
      });
      sockets.push(professor);
      const code = await new Promise<number>((resolve, reject) => {
        professor.once("close", resolve); professor.once("error", reject);
      });
      expect(code).toBe(1008);
      const first = await connect(10);
      const second = await connect(99);
      await Promise.all([ready(first), ready(second)]);
      const otherMessages: string[] = [];
      second.on("message", (value: Buffer) => otherMessages.push(value.toString()));
      const delivered = new Promise<string>(resolve => first.once("message", (value: Buffer) => resolve(value.toString())));
      manager.broadcast({ event: "college-one" }, 1);
      expect(await delivered).toContain("college-one");
      await ready(second);
      expect(otherMessages.filter(value => value !== "pong")).toEqual([]);
    } finally {
      for (const ws of sockets) ws.terminate();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it("9) يعزل ترقيات vite-hmr عن خادم WebSocket للتطبيق ويمنع انهيار الخادم عند استقبال إطار WebSocket تالف", async () => {
    const server = http.createServer((_req, res) => res.end("ok"));
    const viteHmrWss = new WebSocketServer({ noServer: true });

    viteHmrWss.on("connection", (ws: any) => {
      ws.send(JSON.stringify({ type: "connected" }));
    });

    server.on("upgrade", (req, socket, head) => {
      if (String(req.headers["sec-websocket-protocol"] || "").includes("vite-hmr")) {
        viteHmrWss.handleUpgrade(req, socket, head, (ws: any) => {
          viteHmrWss.emit("connection", ws, req);
        });
      }
    });

    setupWebSocket(server);

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as net.AddressInfo).port;

    try {
      // 1) Vite HMR subprotocol connects cleanly without collision
      const hmrMsg = await new Promise<string>((resolve, reject) => {
        const client = new WebSocketClient(`ws://127.0.0.1:${port}/`, "vite-hmr");
        client.once("message", (data: Buffer) => {
          const text = data.toString("utf8");
          client.close();
          resolve(text);
        });
        client.once("error", reject);
      });
      expect(hmrMsg).toBe(JSON.stringify({ type: "connected" }));

      // 2) Malformed WebSocket close frame (invalid status code 55752) on /ws does not crash process
      const validStudentToken = generateToken("20250010", 10, "student");
      await new Promise<void>((resolve, reject) => {
        const sock = net.connect(port, "127.0.0.1", () => {
          const key = Buffer.from("1234567890123456").toString("base64");
          sock.write(
            [
              `GET /ws?token=${encodeURIComponent(validStudentToken)} HTTP/1.1`,
              `Host: 127.0.0.1:${port}`,
              "Upgrade: websocket",
              "Connection: Upgrade",
              `Sec-WebSocket-Key: ${key}`,
              "Sec-WebSocket-Version: 13",
              "\r\n",
            ].join("\r\n")
          );
        });

        let upgraded = false;
        sock.on("data", (chunk) => {
          if (!upgraded && chunk.toString("utf8").includes("101 Switching Protocols")) {
            upgraded = true;
            // Masked close frame (FIN=1, opcode=0x8, MASK=1, len=2, mask=0,0,0,0, code=55752 = 0xD9C8)
            sock.write(Buffer.from([0x88, 0x82, 0x00, 0x00, 0x00, 0x00, 0xd9, 0xc8]));
          }
        });
        sock.on("close", () => resolve());
        sock.on("error", () => resolve());
        setTimeout(() => {
          sock.destroy();
          if (upgraded) resolve();
          else reject(new Error("Did not upgrade /ws"));
        }, 500);
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
