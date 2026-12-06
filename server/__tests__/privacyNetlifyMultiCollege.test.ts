import { describe, it, expect, vi } from "vitest";

vi.hoisted(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "vitest-privacy-student-jwt-secret-32-chars";
  process.env.ADMIN_JWT_SECRET = process.env.ADMIN_JWT_SECRET || "vitest-privacy-admin-jwt-secret-32-chars";
  process.env.B2_BUCKET_NAME = process.env.B2_BUCKET_NAME || "gita-test-bucket";
  process.env.B2_REGION = process.env.B2_REGION || "us-west-004";
  process.env.B2_ENDPOINT = process.env.B2_ENDPOINT || "https://s3.us-west-004.backblazeb2.com";
  process.env.B2_APPLICATION_KEY_ID = process.env.B2_APPLICATION_KEY_ID || "test-key";
  process.env.B2_APPLICATION_KEY = process.env.B2_APPLICATION_KEY || "test-secret";
});

import { isOriginAllowed } from "../_core/cors";
import {
  evaluateFileAccess,
  resolveRequestActor,
  isTokenRevokedByPasswordChange,
  type StudentSessionContext,
} from "../_core/procedures";
import { generateAdminToken, generateToken, verifyToken, verifyAdminToken } from "../auth";
import { extractPdfTextFromBuffer } from "../worker";
import { DEFAULT_COLLEGE_ID } from "../../drizzle/schema";

function makeActor(overrides: Partial<StudentSessionContext> = {}): StudentSessionContext {
  return {
    collegeId: DEFAULT_COLLEGE_ID,
    studentID: "20260001",
    studentDbId: 101,
    role: "student",
    registrationStatus: "approved",
    verificationStatus: "VERIFIED",
    isOAuth: false,
    isAdmin: false,
    isModerator: false,
    moderatorPermissions: null,
    ...overrides,
  };
}

describe("Private File Privacy, Admin Access, and Multi-College Isolation", () => {
  const privateFile = {
    uploadedByStudentID: 101,
    visibility: "private",
    isApproved: true,
    status: "approved",
    deletedAt: null,
    collegeId: 1,
  };

  const pendingPublicFile = {
    uploadedByStudentID: 101,
    visibility: "public",
    isApproved: false,
    status: "pending",
    deletedAt: null,
    collegeId: 1,
  };

  const approvedPublicFile = {
    uploadedByStudentID: 101,
    visibility: "public",
    isApproved: true,
    status: "approved",
    deletedAt: null,
    collegeId: 1,
  };

  it("1) يمنع غير المالك والمشرفين والزوار من الوصول إلى الملف الخاص حتى مع isApproved=true", () => {
    expect(evaluateFileAccess(privateFile, null)).toMatchObject({ allowed: false, status: 403 });

    const otherStudent = makeActor({ studentDbId: 202, collegeId: 1 });
    expect(evaluateFileAccess(privateFile, otherStudent)).toMatchObject({ allowed: false, status: 403 });

    const moderator = makeActor({ studentDbId: 303, role: "moderator", isModerator: true, collegeId: 1 });
    expect(evaluateFileAccess(privateFile, moderator)).toMatchObject({ allowed: false, status: 403 });

    const owner = makeActor({ studentDbId: 101, collegeId: 1 });
    expect(evaluateFileAccess(privateFile, owner)).toEqual({ allowed: true });

    const admin = makeActor({ studentDbId: -1, role: "admin", isAdmin: true });
    expect(evaluateFileAccess(privateFile, admin)).toEqual({ allowed: true });
  });

  it("2) يسمح للمدير العام ومشرف نفس الكلية والمالك بمعاينة/تحميل الملف قيد المراجعة ويمنع الآخرين", () => {
    const owner = makeActor({ studentDbId: 101, collegeId: 1 });
    const otherStudent = makeActor({ studentDbId: 202, collegeId: 1 });
    const sameCollegeMod = makeActor({ studentDbId: 303, role: "moderator", isModerator: true, collegeId: 1 });
    const otherCollegeMod = makeActor({ studentDbId: 404, role: "moderator", isModerator: true, collegeId: 2 });
    const admin = makeActor({ studentDbId: -1, role: "admin", isAdmin: true });

    expect(evaluateFileAccess(pendingPublicFile, null)).toMatchObject({ allowed: false, status: 403 });
    expect(evaluateFileAccess(pendingPublicFile, otherStudent)).toMatchObject({ allowed: false, status: 403 });
    expect(evaluateFileAccess(pendingPublicFile, otherCollegeMod)).toMatchObject({ allowed: false, status: 403 });
    expect(evaluateFileAccess(pendingPublicFile, owner)).toEqual({ allowed: true });
    expect(evaluateFileAccess(pendingPublicFile, sameCollegeMod)).toEqual({ allowed: true });
    expect(evaluateFileAccess(pendingPublicFile, admin)).toEqual({ allowed: true });
  });

  it("3) يفرض عزل الكليات بصرامة للملفات العامة والمحذوفة", () => {
    const college1Student = makeActor({ studentDbId: 202, collegeId: 1 });
    const college2Student = makeActor({ studentDbId: 505, collegeId: 2 });

    expect(evaluateFileAccess(approvedPublicFile, college1Student)).toEqual({ allowed: true });
    expect(evaluateFileAccess(approvedPublicFile, college2Student)).toMatchObject({
      allowed: false,
      status: 403,
    });

    const deletedFile = { ...approvedPublicFile, deletedAt: new Date() };
    expect(evaluateFileAccess(deletedFile, college1Student)).toMatchObject({
      allowed: false,
      status: 404,
    });
  });

  it("4) يقبل توكن المدير المعزول في resolveRequestActor لتحميل ومعاينة الملفات المعلّقة مع بقاء عزل التوكنات", async () => {
    const adminJwt = generateAdminToken("superadmin", "2h");
    expect(verifyToken(adminJwt)).toBeNull();
    expect(verifyAdminToken(adminJwt)).not.toBeNull();

    const actor = await resolveRequestActor({
      headers: { authorization: `Bearer ${adminJwt}` },
    });
    expect(actor).not.toBeNull();
    expect(actor?.isAdmin).toBe(true);
    expect(actor?.role).toBe("admin");
    expect(evaluateFileAccess(pendingPublicFile, actor)).toEqual({ allowed: true });
    expect(evaluateFileAccess(privateFile, actor)).toEqual({ allowed: true });

    // Student token issued before passwordChangedAt MUST be detected as revoked
    const oldIssuedMs = Date.now() - 10_000;
    const studentJwt = generateToken("20260001", 101, "student", "1h", null, false, oldIssuedMs);
    const decoded = verifyToken(studentJwt);
    expect(decoded).not.toBeNull();
    expect(isTokenRevokedByPasswordChange(decoded!, new Date())).toBe(true);
  });
});

describe("Netlify & Production CORS Separation Policy", () => {
  const prodEnv = {
    nodeEnv: "production",
    frontendUrl: "https://gita-archive.netlify.app",
    allowedOriginsCsv: "https://it-archive.gu.edu.ly",
    allowNetlifyPreviews: "false",
    netlifySiteName: "gita-archive",
  };

  it("5) يقبل في الإنتاج نطاق Netlify الإنتاجي والنطاق المخصص فقط ويرفض أي نطاقات wildcard أو معاينات", () => {
    expect(isOriginAllowed("https://gita-archive.netlify.app", prodEnv)).toBe(true);
    expect(isOriginAllowed("https://it-archive.gu.edu.ly", prodEnv)).toBe(true);

    expect(isOriginAllowed("https://evil-attacker.vercel.app", prodEnv)).toBe(false);
    expect(isOriginAllowed("https://evil-attacker.netlify.app", prodEnv)).toBe(false);
    expect(isOriginAllowed("https://evil-attacker.onrender.com", prodEnv)).toBe(false);
    expect(isOriginAllowed("https://evil-attacker.railway.app", prodEnv)).toBe(false);
    expect(isOriginAllowed("http://localhost:5173", prodEnv)).toBe(false);
    expect(isOriginAllowed("https://deploy-preview-12--gita-archive.netlify.app", prodEnv)).toBe(false);
  });

  it("6) يسمح بمعاينات Netlify المقيدة باسم الموقع فقط في بيئة الاختبار (Staging) عند تفعيلها صراحةً", () => {
    const stagingEnv = {
      ...prodEnv,
      allowNetlifyPreviews: "true",
      netlifySiteName: "gita-archive",
    };

    expect(isOriginAllowed("https://deploy-preview-42--gita-archive.netlify.app", stagingEnv)).toBe(true);
    expect(isOriginAllowed("https://staging--gita-archive.netlify.app", stagingEnv)).toBe(true);
    expect(isOriginAllowed("https://deploy-preview-42--other-site.netlify.app", stagingEnv)).toBe(false);
    expect(isOriginAllowed("https://evil.netlify.app", stagingEnv)).toBe(false);
  });
});

describe("PDF Worker v2 Compatibility (pdf-parse v2 PDFParse class)", () => {
  it("7) يستدعي PDFParse v2 بدون خطأ TypeError: pdfParse is not a function", async () => {
    await expect(extractPdfTextFromBuffer(Buffer.from("not-a-real-pdf"))).rejects.not.toThrow(
      /is not a function/i
    );
  });
});
