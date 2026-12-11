import { describe, expect, it, vi, afterEach } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { createRequire } from "node:module";
import {
  evaluateFileAccess,
  evaluateFileAccessForRequest,
  evaluateFileRestorePolicy,
  type StudentSessionContext,
} from "../_core/procedures";
import {
  consumeStreamForHashAndHeader,
  verifyMagicBytes,
} from "../storage";
import {
  generateAdminTotpCode,
  generateAdminTotpSecret,
  verifyAdminTotpOrBackupCode,
} from "../auth";
import {
  invokeLLM,
  resolveApiUrl,
  sanitizeLlmErrorSnippet,
  MAX_LLM_TOKENS_CAP,
} from "../_core/llm";
import {
  evaluateFileAiEligibility,
  fetchBoundedBuffer,
  parseAndValidateAiSummary,
  processNextJob,
  MAX_WORKER_PDF_BYTES,
} from "../worker";

const require = createRequire(import.meta.url);

// ---------------------------------------------------------------------------
// Actors for the 6-role permission matrix
// ---------------------------------------------------------------------------
const ACTORS: Record<string, StudentSessionContext | null> = {
  guest: null,
  verifiedStudentCol1: {
    collegeId: 1,
    studentID: "20260011",
    studentDbId: 11,
    role: "student",
    registrationStatus: "approved",
    verificationStatus: "VERIFIED",
    isOAuth: false,
    isAdmin: false,
    isModerator: false,
  },
  pendingStudentCol1: {
    collegeId: 1,
    studentID: "20260012",
    studentDbId: 12,
    role: "student",
    registrationStatus: "pending",
    verificationStatus: "PENDING",
    isOAuth: false,
    isAdmin: false,
    isModerator: false,
  },
  professorCol1: {
    collegeId: 1,
    studentID: "dr.prof1",
    teacherUsername: "dr.prof1",
    studentDbId: 21,
    role: "professor",
    registrationStatus: "approved",
    verificationStatus: "VERIFIED",
    isOAuth: false,
    isAdmin: false,
    isModerator: false,
  },
  moderatorCol1: {
    collegeId: 1,
    studentID: "20260031",
    studentDbId: 31,
    role: "moderator",
    registrationStatus: "approved",
    verificationStatus: "VERIFIED",
    isOAuth: false,
    isAdmin: false,
    isModerator: true,
    moderatorPermissions: JSON.stringify({
      can_view_files: true,
      can_approve_files: true,
      can_delete_files: true,
    }),
  },
  systemAdmin: {
    collegeId: 1,
    studentID: "admin",
    studentDbId: -1,
    role: "admin",
    registrationStatus: "approved",
    verificationStatus: "VERIFIED",
    isOAuth: false,
    isAdmin: true,
    isModerator: false,
  },
};

describe("1) مصفوفة الصلاحيات وعزل الكليات وهوية الزائر (6 أدوار × حالات المورد)", () => {
  it("يمنع الزائر (guest) من الوصول إلى ملفات خاصة أو معلّقة حتى لو كان معرّف مالك الملف -1 أو 0", () => {
    const legacyPrivateAdminSeed = {
      uploadedByStudentID: -1,
      collegeId: 1,
      visibility: "private",
      isApproved: true,
      status: "approved",
      deletedAt: null,
    };
    const legacyPendingAdminSeed = {
      uploadedByStudentID: -1,
      collegeId: 1,
      visibility: "public",
      isApproved: false,
      status: "pending",
      deletedAt: null,
    };
    const zeroOwnerPrivate = {
      uploadedByStudentID: 0,
      collegeId: 1,
      visibility: "private",
      isApproved: true,
      status: "approved",
      deletedAt: null,
    };

    const resPrivNeg = evaluateFileAccessForRequest(legacyPrivateAdminSeed, null);
    expect(resPrivNeg.allowed).toBe(false);
    if (!resPrivNeg.allowed) {
      expect(resPrivNeg.status).toBe(403);
      expect(resPrivNeg.message).toMatch(/تسجيل الدخول/);
    }

    const resPendNeg = evaluateFileAccessForRequest(legacyPendingAdminSeed, null);
    expect(resPendNeg.allowed).toBe(false);

    const resPrivZero = evaluateFileAccessForRequest(zeroOwnerPrivate, null);
    expect(resPrivZero.allowed).toBe(false);
  });

  it("يطبق مصفوفة الوصول الكاملة (ضيف، طالب معتمد، طالب قيد المراجعة، أستاذ، مشرف، مدير) عبر حالات الملف والكلية", () => {
    const files = {
      publicApprovedCol1: {
        uploadedByStudentID: 11,
        collegeId: 1,
        visibility: "public",
        isApproved: true,
        status: "approved",
        deletedAt: null,
      },
      privateOwnedBy11: {
        uploadedByStudentID: 11,
        collegeId: 1,
        visibility: "private",
        isApproved: true,
        status: "approved",
        deletedAt: null,
      },
      pendingOwnedBy12: {
        uploadedByStudentID: 12,
        collegeId: 1,
        visibility: "public",
        isApproved: false,
        status: "pending",
        deletedAt: null,
      },
      softDeletedCol1: {
        uploadedByStudentID: 11,
        collegeId: 1,
        visibility: "public",
        isApproved: true,
        status: "approved",
        deletedAt: new Date(),
      },
      publicApprovedCol2: {
        uploadedByStudentID: 99,
        collegeId: 2,
        visibility: "public",
        isApproved: true,
        status: "approved",
        deletedAt: null,
      },
      ownProfApprovedCol1: {
        uploadedByStudentID: 21,
        collegeId: 1,
        visibility: "public",
        isApproved: true,
        status: "approved",
        deletedAt: null,
      },
    };

    const matrix: Array<{
      actorKey: keyof typeof ACTORS;
      fileKey: keyof typeof files;
      expected: boolean;
    }> = [
      // Guest: only approved public in default college 1
      { actorKey: "guest", fileKey: "publicApprovedCol1", expected: false },
      { actorKey: "guest", fileKey: "privateOwnedBy11", expected: false },
      { actorKey: "guest", fileKey: "pendingOwnedBy12", expected: false },
      { actorKey: "guest", fileKey: "softDeletedCol1", expected: false },
      { actorKey: "guest", fileKey: "publicApprovedCol2", expected: false },

      // Verified Student (id=11, college=1): public col1 + own private; blocked on other's pending, deleted, col2
      { actorKey: "verifiedStudentCol1", fileKey: "publicApprovedCol1", expected: true },
      { actorKey: "verifiedStudentCol1", fileKey: "privateOwnedBy11", expected: true },
      { actorKey: "verifiedStudentCol1", fileKey: "pendingOwnedBy12", expected: false },
      { actorKey: "verifiedStudentCol1", fileKey: "softDeletedCol1", expected: false },
      { actorKey: "verifiedStudentCol1", fileKey: "publicApprovedCol2", expected: false },

      // Pending Student (id=12, college=1): public col1 + own pending; blocked on 11's private, deleted, col2
      { actorKey: "pendingStudentCol1", fileKey: "publicApprovedCol1", expected: true },
      { actorKey: "pendingStudentCol1", fileKey: "privateOwnedBy11", expected: false },
      { actorKey: "pendingStudentCol1", fileKey: "pendingOwnedBy12", expected: true },
      { actorKey: "pendingStudentCol1", fileKey: "softDeletedCol1", expected: false },
      { actorKey: "pendingStudentCol1", fileKey: "publicApprovedCol2", expected: false },

      // Professor (id=21, college=1): strictly isolated to OWN published items ONLY; blocked on ALL student & other-professor files
      { actorKey: "professorCol1", fileKey: "ownProfApprovedCol1", expected: true },
      { actorKey: "professorCol1", fileKey: "publicApprovedCol1", expected: false },
      { actorKey: "professorCol1", fileKey: "privateOwnedBy11", expected: false },
      { actorKey: "professorCol1", fileKey: "pendingOwnedBy12", expected: false },
      { actorKey: "professorCol1", fileKey: "softDeletedCol1", expected: false },
      { actorKey: "professorCol1", fileKey: "publicApprovedCol2", expected: false },

      // Moderator (id=31, college=1): public col1 + pending col1; blocked on private, deleted, col2
      { actorKey: "moderatorCol1", fileKey: "publicApprovedCol1", expected: true },
      { actorKey: "moderatorCol1", fileKey: "privateOwnedBy11", expected: false },
      { actorKey: "moderatorCol1", fileKey: "pendingOwnedBy12", expected: true },
      { actorKey: "moderatorCol1", fileKey: "softDeletedCol1", expected: false },
      { actorKey: "moderatorCol1", fileKey: "publicApprovedCol2", expected: false },

      // System Admin: allowed on non-deleted across colleges; blocked on soft-deleted via standard download guard
      { actorKey: "systemAdmin", fileKey: "publicApprovedCol1", expected: true },
      { actorKey: "systemAdmin", fileKey: "privateOwnedBy11", expected: true },
      { actorKey: "systemAdmin", fileKey: "pendingOwnedBy12", expected: true },
      { actorKey: "systemAdmin", fileKey: "softDeletedCol1", expected: false },
      { actorKey: "systemAdmin", fileKey: "publicApprovedCol2", expected: true },
    ];

    for (const row of matrix) {
      const actor = ACTORS[row.actorKey];
      const file = files[row.fileKey];
      const result = evaluateFileAccessForRequest(file, actor);
      expect(result.allowed, `${row.actorKey} -> ${row.fileKey}`).toBe(row.expected);
    }

    // Direct evaluateFileAccess consistency check for authenticated cross-college
    expect(evaluateFileAccess(files.publicApprovedCol2, ACTORS.moderatorCol1).allowed).toBe(false);
  });
});

describe("2) مصفوفة مصدر الحذف المؤقت وسياسة الاستعادة الآمنة (evaluateFileRestorePolicy)", () => {
  const baseProfFile = {
    uploadedByStudentID: 21, // professorCol1
    collegeId: 1,
    visibility: "public",
    source: "professor",
    status: "approved",
    deletedAt: new Date(),
  };

  it("يمنع الأستاذ والطالب والمشرف من استعادة ملف أخفته الإدارة (deletedByRole=admin) ويسمح للمدير فقط", () => {
    const adminHidden = { ...baseProfFile, deletedBy: null, deletedByRole: "admin" };

    expect(evaluateFileRestorePolicy(adminHidden, ACTORS.professorCol1).allowed).toBe(false);
    expect(evaluateFileRestorePolicy(adminHidden, ACTORS.moderatorCol1).allowed).toBe(false);
    expect(evaluateFileRestorePolicy(adminHidden, ACTORS.verifiedStudentCol1).allowed).toBe(false);
    expect(evaluateFileRestorePolicy(adminHidden, ACTORS.guest).allowed).toBe(false);
    expect(evaluateFileRestorePolicy(adminHidden, ACTORS.systemAdmin).allowed).toBe(true);
  });

  it("يمنع الأستاذ من استعادة ملف أخفاه مشرف الكلية (deletedByRole=moderator) ويسمح للمشرف بنفس الكلية وللمدير", () => {
    const modHidden = { ...baseProfFile, deletedBy: 31, deletedByRole: "moderator" };

    expect(evaluateFileRestorePolicy(modHidden, ACTORS.professorCol1).allowed).toBe(false);
    expect(evaluateFileRestorePolicy(modHidden, ACTORS.moderatorCol1).allowed).toBe(true);
    expect(evaluateFileRestorePolicy(modHidden, ACTORS.systemAdmin).allowed).toBe(true);

    // Moderator from another college is blocked
    const modCol2: StudentSessionContext = { ...ACTORS.moderatorCol1!, collegeId: 2, studentDbId: 32 };
    expect(evaluateFileRestorePolicy(modHidden, modCol2).allowed).toBe(false);
  });

  it("يمنع غير المدير من استعادة الملفات القديمة مجهولة مصدر الحذف (deletedByRole=null)", () => {
    const legacyUnknownSource = { ...baseProfFile, deletedBy: null, deletedByRole: null };

    expect(evaluateFileRestorePolicy(legacyUnknownSource, ACTORS.professorCol1).allowed).toBe(false);
    expect(evaluateFileRestorePolicy(legacyUnknownSource, ACTORS.moderatorCol1).allowed).toBe(false);
    expect(evaluateFileRestorePolicy(legacyUnknownSource, ACTORS.verifiedStudentCol1).allowed).toBe(false);
    expect(evaluateFileRestorePolicy(legacyUnknownSource, ACTORS.systemAdmin).allowed).toBe(true);
  });

  it("يسمح للأستاذ باستعادة ملفه فقط إذا كان هو من أخفاه مؤقتاً (deletedByRole=professor) ولم يكن مرفوضاً", () => {
    const selfHidden = { ...baseProfFile, deletedBy: 21, deletedByRole: "professor" };
    expect(evaluateFileRestorePolicy(selfHidden, ACTORS.professorCol1).allowed).toBe(true);

    // Another professor cannot restore it
    const otherProf: StudentSessionContext = { ...ACTORS.professorCol1!, studentDbId: 22 };
    expect(evaluateFileRestorePolicy(selfHidden, otherProf).allowed).toBe(false);

    // Rejected status cannot be restored by professor
    const rejectedSelfHidden = { ...selfHidden, status: "rejected" };
    expect(evaluateFileRestorePolicy(rejectedSelfHidden, ACTORS.professorCol1).allowed).toBe(false);
  });
});

describe("3) منع القبول المتزامن لـ TOTP والرموز الاحتياطية (Atomic Compare-And-Set)", () => {
  it("يقبل طلباً واحداً فقط عند وصول طلبات متزامنة بنفس رمز TOTP أو الرمز الاحتياطي", async () => {
    const secret = generateAdminTotpSecret();
    const nowMs = 1_795_000_000_000;
    const code = generateAdminTotpCode(secret, nowMs);

    let committedStep = -1;
    const usedBackups = new Set<string>();

    const atomicStore = {
      getLastAcceptedTimeStep: async () => {
        // Simulate async DB read latency so all callers read -1 concurrently!
        await new Promise((r) => setTimeout(r, 15));
        return committedStep;
      },
      setLastAcceptedTimeStep: async (s: number) => {
        committedStep = s;
      },
      claimTimeStep: async (s: number) => {
        await new Promise((r) => setTimeout(r, 5));
        if (s <= committedStep) return false;
        committedStep = s;
        return true;
      },
      isBackupCodeUsed: async (h: string) => {
        await new Promise((r) => setTimeout(r, 15));
        return usedBackups.has(h);
      },
      markBackupCodeUsed: async (h: string) => {
        await new Promise((r) => setTimeout(r, 5));
        if (usedBackups.has(h)) return false;
        usedBackups.add(h);
        return true;
      },
    };

    const totpResults = await Promise.all(
      Array.from({ length: 8 }, () =>
        verifyAdminTotpOrBackupCode(code, secret, { timestampMs: nowMs, stateStore: atomicStore })
      )
    );
    expect(totpResults.filter(Boolean).length).toBe(1);
    expect(totpResults.filter((x) => !x).length).toBe(7);

    const backupPlain = "RECOVERY-7788-ABCD";
    const backupHash = crypto.createHash("sha256").update(backupPlain).digest("hex");
    const backupResults = await Promise.all(
      Array.from({ length: 8 }, () =>
        verifyAdminTotpOrBackupCode(backupPlain, secret, {
          backupHashesCsv: backupHash,
          timestampMs: nowMs,
          stateStore: atomicStore,
        })
      )
    );
    expect(backupResults.filter(Boolean).length).toBe(1);
    expect(backupResults.filter((x) => !x).length).toBe(7);
  });
});

describe("4) الفحص التدفقّي للبصمة (Streaming SHA-256) وحدود ذاكرة الرفع", () => {
  it("يحسب SHA-256 بدقة ويتحقق من Magic Bytes لملف PDF عبر أجزاء تدفقية دون تخزين كامل الملف كرأس", async () => {
    const pdfHeader = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n", "utf8");
    const bodyChunk1 = crypto.randomBytes(64 * 1024);
    const bodyChunk2 = crypto.randomBytes(64 * 1024);
    const fullBuffer = Buffer.concat([pdfHeader, bodyChunk1, bodyChunk2]);
    const expectedSha256 = crypto.createHash("sha256").update(fullBuffer).digest("hex");

    const stream = Readable.from([pdfHeader, bodyChunk1, bodyChunk2]);
    const inspected = await consumeStreamForHashAndHeader(stream, 5 * 1024 * 1024, 4100);

    expect(inspected.totalBytes).toBe(fullBuffer.length);
    expect(inspected.sha256Hex).toBe(expectedSha256);
    expect(inspected.firstBytes.length).toBe(4100);

    const magic = await verifyMagicBytes(inspected.firstBytes, "application/pdf");
    expect(magic.valid).toBe(true);
    expect(magic.detectedMime).toBe("application/pdf");
  });

  it("يوقف القراءة التدفقية فوراً عند تجاوز الحد الأقصى المسموح للحجم", async () => {
    let chunksRead = 0;
    async function* oversizedGenerator() {
      for (let i = 0; i < 10; i++) {
        chunksRead++;
        yield Buffer.alloc(1024, 0x41);
      }
    }

    await expect(consumeStreamForHashAndHeader(oversizedGenerator(), 2500, 512)).rejects.toThrow(
      /exceeded maximum allowed size/i
    );
    // Aborted on 3rd 1KB chunk (> 2500 bytes), never reading chunks 4..10!
    expect(chunksRead).toBe(3);
  });
});

describe("5) تحصين خدمة الذكاء الاصطناعي (llm.ts) وعامل الخلفية (worker.ts) وPM2", () => {
  const origUrl = process.env.BUILT_IN_FORGE_API_URL;
  const origKey = process.env.BUILT_IN_FORGE_API_KEY;

  afterEach(() => {
    if (origUrl === undefined) delete process.env.BUILT_IN_FORGE_API_URL;
    else process.env.BUILT_IN_FORGE_API_URL = origUrl;
    if (origKey === undefined) delete process.env.BUILT_IN_FORGE_API_KEY;
    else process.env.BUILT_IN_FORGE_API_KEY = origKey;
    vi.restoreAllMocks();
  });

  it("يرفض الإرسال قبل أي اتصال شبكي عند غياب BUILT_IN_FORGE_API_URL ولا يستخدم أي عنوان افتراضي مخفي", async () => {
    delete process.env.BUILT_IN_FORGE_API_URL;
    process.env.BUILT_IN_FORGE_API_KEY = "test-secret-key-not-to-send";
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    expect(() => resolveApiUrl()).toThrow(/BUILT_IN_FORGE_API_URL is missing/);
    await expect(
      invokeLLM({ messages: [{ role: "user", content: "hello" }] })
    ).rejects.toThrow(/BUILT_IN_FORGE_API_URL is missing/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("يفرض سقف max_tokens ومهلة الطلب ويحجب المفاتيح السرية من رسائل الخطأ", async () => {
    process.env.BUILT_IN_FORGE_API_URL = "https://llm.example.com";
    process.env.BUILT_IN_FORGE_API_KEY = "sk-supersecretkey123456";

    let capturedBody: any = null;
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body));
      expect(init?.signal).toBeDefined();
      return new Response(
        'Upstream error: invalid Bearer sk-supersecretkey123456 or api_key="my_secret_99"',
        { status: 502 }
      );
    });

    let errMsg = "";
    try {
      await invokeLLM({
        maxTokens: 999_999,
        messages: [{ role: "user", content: "test" }],
      });
    } catch (e: any) {
      errMsg = e.message;
    }

    expect(capturedBody.max_tokens).toBe(MAX_LLM_TOKENS_CAP);
    expect(errMsg).toMatch(/HTTP 502/);
    expect(errMsg).not.toContain("sk-supersecretkey123456");
    expect(errMsg).not.toContain("my_secret_99");
    expect(sanitizeLlmErrorSnippet('token=abc123XYZ Bearer tok_999')).not.toContain("abc123XYZ");
  });

  it("يتحقق في worker.ts من أهلية الملف، وحد حجم التحميل، وشكل رد JSON، ومنع تداخل التنفيذ", async () => {
    // Eligibility checks
    expect(
      evaluateFileAiEligibility({ visibility: "private", deletedAt: null, status: "approved", mimeType: "application/pdf", fileSize: 100 }).eligible
    ).toBe(false);
    expect(
      evaluateFileAiEligibility({ visibility: "public", deletedAt: new Date(), status: "approved", mimeType: "application/pdf", fileSize: 100 }).eligible
    ).toBe(false);
    expect(
      evaluateFileAiEligibility({ visibility: "public", deletedAt: null, status: "rejected", mimeType: "application/pdf", fileSize: 100 }).eligible
    ).toBe(false);
    expect(
      evaluateFileAiEligibility({ visibility: "public", deletedAt: null, status: "approved", mimeType: "application/pdf", fileSize: MAX_WORKER_PDF_BYTES + 1 }).eligible
    ).toBe(false);
    expect(
      evaluateFileAiEligibility({ visibility: "public", deletedAt: null, status: "approved", mimeType: "application/pdf", fileSize: 1024 }).eligible
    ).toBe(true);

    // Output schema validation
    const valid = parseAndValidateAiSummary('```json\n{"abstract":"ملخص علمي موجز","keywords":["شبكات","أمن"],"language":"ar"}\n```');
    expect(valid.abstract).toBe("ملخص علمي موجز");
    expect(JSON.parse(valid.keywordsJson)).toEqual(["شبكات", "أمن"]);
    expect(() => parseAndValidateAiSummary("not-json")).toThrow(/not valid JSON/);
    expect(() => parseAndValidateAiSummary('{"abstract":"","keywords":[]}')).toThrow(/schema validation/);

    // Bounded HTTP buffer fetch aborts oversized streams
    const mockOversizedFetch = async () =>
      new Response(new Uint8Array(4096), { status: 200, headers: { "content-length": "4096" } });
    await expect(fetchBoundedBuffer("https://example.com/a.pdf", 1024, 5000, mockOversizedFetch as any)).rejects.toThrow(
      /exceeds 1024 bytes/
    );

    // Re-entrancy guard prevents concurrent overlap
    let releaseFirst!: () => void;
    let pausedFirst = false;
    const slowDb = {
      update: () => ({
        set: () => ({
          where: () => {
            if (!pausedFirst) {
              pausedFirst = true;
              return new Promise((resolve) => {
                releaseFirst = () => resolve([{ affectedRows: 0 }]);
              });
            }
            return Promise.resolve([{ affectedRows: 0 }]);
          },
        }),
      }),
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () => ({
              limit: async () => [],
            }),
          }),
        }),
      }),
    };
    const p1 = processNextJob({ db: slowDb, isConfigured: () => true });
    const p2 = await processNextJob({ db: slowDb, isConfigured: () => true });
    expect(p2.status).toBe("busy");
    releaseFirst();
    const p1Out = await p1;
    expect(p1Out.status).toBe("idle");
  });

  it("يتحقق من صحة مسار خادم PM2 الفعلي في ecosystem.config.cjs", () => {
    const pm2ConfigPath = path.resolve(process.cwd(), "ecosystem.config.cjs");
    const pm2Config = require(pm2ConfigPath);
    expect(Array.isArray(pm2Config.apps)).toBe(true);
    const app = pm2Config.apps[0];
    expect(fs.existsSync(app.script)).toBe(true);
    expect(path.normalize(app.script).endsWith(path.normalize("server/index.ts"))).toBe(true);
    expect(app.interpreter_args).toContain("tsx/esm");
  });
});
