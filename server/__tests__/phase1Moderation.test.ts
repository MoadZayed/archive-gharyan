import { describe, it, expect, vi, beforeEach } from "vitest";

vi.hoisted(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "vitest-phase1-student-jwt-secret-32-chars";
  process.env.ADMIN_JWT_SECRET = process.env.ADMIN_JWT_SECRET || "vitest-phase1-admin-jwt-secret-32-chars";
  process.env.RESET_TOKEN_SECRET = process.env.RESET_TOKEN_SECRET || "vitest-phase1-reset-secret-32-chars";
  process.env.B2_BUCKET_NAME = process.env.B2_BUCKET_NAME || "gita-test-bucket";
  process.env.B2_REGION = process.env.B2_REGION || "us-west-004";
  process.env.B2_ENDPOINT = process.env.B2_ENDPOINT || "https://s3.us-west-004.backblazeb2.com";
  process.env.B2_APPLICATION_KEY_ID = process.env.B2_APPLICATION_KEY_ID || "test-key";
  process.env.B2_APPLICATION_KEY = process.env.B2_APPLICATION_KEY || "test-secret";
});

const mockAuditStore: Array<{
  id: number;
  collegeId: number;
  actorId: number | null;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string;
  meta: string | null;
  createdAt: Date;
}> = [];

const mockStudents = new Map<number, any>();
const mockFiles = new Map<number, any>();
const mockReportsByFile = new Map<number, Array<any>>();
let mockFileSelectedAfterReject: any = null;
const mockNotificationInsert = vi.fn(async () => [{ insertId: 1 }]);

vi.mock("../db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db")>();
  const { computeTrustedUploaderTransition, formatReportReasonSummary } = await import(
    "../../shared/moderationPolicy"
  );

  const recordAudit = vi.fn(async (entry: any) => {
    const actor = entry.actorId ? mockStudents.get(entry.actorId) : null;
    const payload = {
      ...(entry.meta || {}),
      ...(entry.actorRole ? { actorRole: entry.actorRole } : {}),
      ...(entry.actorLabel ? { actorLabel: entry.actorLabel } : {}),
    };
    mockAuditStore.unshift({
      id: mockAuditStore.length + 1,
      collegeId: entry.collegeId ?? 1,
      actorId: entry.actorId ?? null,
      actorName: actor?.fullName ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: String(entry.entityId),
      meta: Object.keys(payload).length ? JSON.stringify(payload) : null,
      createdAt: new Date(),
    });
  });

  return {
    ...actual,
    getDb: vi.fn(async () => ({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => mockFileSelectedAfterReject ? [mockFileSelectedAfterReject] : [],
          }),
        }),
      }),
      update: () => ({
        set: (vals: any) => ({
          where: async () => {
            for (const s of mockStudents.values()) {
              if (s.role === "professor" && vals.professorSubjects !== undefined) {
                s.professorSubjects = vals.professorSubjects;
                s.professorOnboardingCompleted = vals.professorOnboardingCompleted;
              }
            }
            return [{ affectedRows: 1 }];
          },
        }),
      }),
      insert: () => ({ values: mockNotificationInsert }),
    }) as any),
    getStudentByDbId: vi.fn(async (id: number) => mockStudents.get(id) ?? null),
    getAcademicFileById: vi.fn(async (id: number) => mockFiles.get(id) ?? null),
    deleteAcademicFile: vi.fn(async (id: number, prov?: any) => {
      const f = mockFiles.get(id);
      if (f) {
        f.deletedAt = new Date();
        f.deletedBy = prov?.deletedBy ?? null;
        f.deletedByRole = prov?.deletedByRole ?? null;
        f.deletionReason = prov?.deletionReason ?? null;
      }
      return [{ affectedRows: 1 }] as any;
    }),
    resetAcademicFileReports: vi.fn(async (id: number) => {
      mockReportsByFile.set(id, []);
      const f = mockFiles.get(id);
      if (f) f.reportsCount = 0;
    }),
    reportAcademicFileByStudent: vi.fn(
      async (fileId: number, studentId: number, details?: string | null, reasonCategory: any = "other") => {
        const list = mockReportsByFile.get(fileId) ?? [];
        if (list.some((r) => r.studentId === studentId)) {
          return { reported: false, alreadyReported: true };
        }
        list.push({
          id: list.length + 1,
          fileId,
          studentId,
          reasonCategory,
          details: details ?? null,
          reason: formatReportReasonSummary(reasonCategory, details),
          createdAt: new Date(),
        });
        mockReportsByFile.set(fileId, list);
        const f = mockFiles.get(fileId);
        if (f) f.reportsCount = (f.reportsCount || 0) + 1;
        return { reported: true, alreadyReported: false };
      }
    ),
    listReportedFilesRecords: vi.fn(async (params: any) => {
      const all = Array.from(mockFiles.values()).filter(
        (f) =>
          !f.deletedAt &&
          f.visibility !== "private" &&
          f.reportsCount > 0 &&
          (!params.collegeId || f.collegeId === params.collegeId)
      );
      const slice = all.slice(params.offset, params.offset + params.limit).map((f) => ({
        ...f,
        uploaderName: mockStudents.get(f.uploadedByStudentID)?.fullName ?? "طالب",
        reports: mockReportsByFile.get(f.id) ?? [],
      }));
      return { items: slice, total: all.length };
    }),
    recordAuditLog: recordAudit,
    syncProfessorSubjectsInDb: vi.fn(
      async (professorId: number, _collegeId: number, subjects: string[]) => {
        const normalized = Array.from(
          new Set(subjects.map((s) => s.trim()).filter(Boolean))
        );
        const prof = mockStudents.get(professorId);
        if (prof) {
          prof.professorSubjects = JSON.stringify(normalized);
          prof.professorOnboardingCompleted = normalized.length > 0;
        }
        return normalized;
      }
    ),
    listAuditLogsRecords: vi.fn(async (params: any) => {
      const filtered = mockAuditStore.filter((row) => {
        if (params.collegeId && row.collegeId !== params.collegeId) return false;
        if (params.action && row.action !== params.action) return false;
        if (params.entityType && row.entityType !== params.entityType) return false;
        return true;
      });
      return {
        items: filtered.slice(params.offset, params.offset + params.limit),
        total: filtered.length,
      };
    }),
    applyTrustedUploaderEventInDb: vi.fn(async (params: any) => {
      const stu = mockStudents.get(params.uploaderStudentId);
      if (!stu || stu.role !== "student") return null;
      const res = computeTrustedUploaderTransition(
        {
          consecutiveApprovedUploads: stu.consecutiveApprovedUploads ?? 0,
          isTrustedUploader: Boolean(stu.isTrustedUploader),
        },
        params.event,
        5
      );
      stu.consecutiveApprovedUploads = res.consecutiveApprovedUploads;
      stu.isTrustedUploader = res.isTrustedUploader;
      if (res.transition !== "none") {
        await recordAudit({
          collegeId: stu.collegeId ?? 1,
          actorId: params.actorId ?? null,
          actorRole: params.actorRole ?? "system",
          actorLabel: params.actorLabel ?? null,
          action:
            res.transition === "granted"
              ? "trusted_uploader.grant"
              : "trusted_uploader.revoke",
          entityType: "student",
          entityId: stu.id,
          meta: { triggerEvent: params.event },
        });
      }
      return res;
    }),
  };
});

import {
  computeTrustedUploaderTransition,
  formatReportReasonSummary,
  normalizeModeratorPermissions,
  REPORT_REASON_CATEGORIES,
} from "../../shared/moderationPolicy";
import { appRouter } from "../routers";
import { generateAdminToken, generateToken } from "../auth";
import { applyTrustedUploaderEventInDb } from "../db";
import { resetAuthRateLimitBuckets } from "../_core/authRateLimit";

function makeCtx(token?: string, ip: string = "10.90.0.1") {
  return {
    req: {
      ip,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      cookies: {},
      socket: { remoteAddress: ip },
    } as any,
    res: {} as any,
    user: null,
  };
}

describe("Phase 1: Audit Log, Moderator Boundaries, Trusted Uploader & Structured Reports", () => {
  beforeEach(() => {
    mockAuditStore.length = 0;
    mockStudents.clear();
    mockFiles.clear();
    mockReportsByFile.clear();
    mockFileSelectedAfterReject = null;
    mockNotificationInsert.mockReset();
    mockNotificationInsert.mockResolvedValue([{ insertId: 1 }]);
    vi.mocked(applyTrustedUploaderEventInDb).mockClear();
    resetAuthRateLimitBuckets();

    // Trusted student uploader in College 1
    mockStudents.set(101, {
      id: 101,
      collegeId: 1,
      studentID: "20250101",
      fullName: "طالب مجتهد",
      role: "student",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
      isModerator: false,
      isAccountLocked: false,
      deletedAt: null,
      consecutiveApprovedUploads: 5,
      isTrustedUploader: true,
    });

    // Another verified student reporter in College 1
    mockStudents.set(102, {
      id: 102,
      collegeId: 1,
      studentID: "20250102",
      fullName: "طالب مبلّغ",
      role: "student",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
      isModerator: false,
      isAccountLocked: false,
      deletedAt: null,
      consecutiveApprovedUploads: 0,
      isTrustedUploader: false,
    });

    // Moderator in College 1 (with file approval, soft-delete/reports, and separate manageExamSchedule)
    mockStudents.set(201, {
      id: 201,
      collegeId: 1,
      studentID: "90000201",
      fullName: "مشرف كلية تقنية المعلومات",
      role: "moderator",
      isModerator: true,
      moderatorPermissions: JSON.stringify({
        can_approve_students: true,
        can_approve_files: true,
        can_view_files: true,
        can_delete_files: true,
        can_send_announcements: false,
        manageExamSchedule: true,
      }),
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
      isAccountLocked: false,
      deletedAt: null,
    });

    // Professor in College 1
    mockStudents.set(301, {
      id: 301,
      collegeId: 1,
      teacherUsername: "dr.mansour",
      fullName: "د. منصور الغرياني",
      role: "professor",
      professorSubjects: JSON.stringify([]),
      professorOnboardingCompleted: false,
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
      isModerator: false,
      isAccountLocked: false,
      deletedAt: null,
    });

    // Public file in College 1 uploaded by student 101
    mockFiles.set(501, {
      id: 501,
      collegeId: 1,
      fileName: "os-sheet-1.pdf",
      fileType: "summary",
      subject: "ITOS301 - نظم التشغيل",
      year: 2025,
      academicYear: "2024-2025",
      uploadedByStudentID: 101,
      visibility: "public",
      isApproved: true,
      status: "approved",
      reportsCount: 0,
      mimeType: "application/pdf",
      fileUrl: "https://example.invalid/os-sheet-1.pdf",
      deletedAt: null,
      createdAt: new Date(),
    });

    // Public file in College 2 (isolated from College 1 moderator)
    mockFiles.set(502, {
      id: 502,
      collegeId: 2,
      fileName: "eng-math.pdf",
      fileType: "summary",
      subject: "MATH101",
      year: 2025,
      academicYear: "2024-2025",
      uploadedByStudentID: 999,
      visibility: "public",
      isApproved: true,
      status: "approved",
      reportsCount: 2,
      mimeType: "application/pdf",
      fileUrl: "https://example.invalid/eng-math.pdf",
      deletedAt: null,
      createdAt: new Date(),
    });
  });

  it("1) يمنح صفة الرافع الموثوق بعد 5 ملفات معتمدة متتالية ويسحبها فوراً عند رفض ملف أو بلاغ مؤكّد", () => {
    let state = { consecutiveApprovedUploads: 0, isTrustedUploader: false };

    for (let i = 1; i <= 4; i++) {
      const step = computeTrustedUploaderTransition(state, "file_approved", 5);
      expect(step.isTrustedUploader).toBe(false);
      expect(step.transition).toBe("none");
      state = step;
    }

    // 5th consecutive approval grants trusted status
    const fifth = computeTrustedUploaderTransition(state, "file_approved", 5);
    expect(fifth).toEqual({
      consecutiveApprovedUploads: 5,
      isTrustedUploader: true,
      transition: "granted",
    });

    // 6th approval keeps trusted status without duplicate grant transition
    const sixth = computeTrustedUploaderTransition(fifth, "file_approved", 5);
    expect(sixth.isTrustedUploader).toBe(true);
    expect(sixth.transition).toBe("none");

    // Rejection immediately revokes trusted status and resets streak to 0
    const afterReject = computeTrustedUploaderTransition(sixth, "file_rejected", 5);
    expect(afterReject).toEqual({
      consecutiveApprovedUploads: 0,
      isTrustedUploader: false,
      transition: "revoked",
    });

    // Confirmed report also revokes trusted status
    const reGranted = { consecutiveApprovedUploads: 5, isTrustedUploader: true };
    const afterConfirmedReport = computeTrustedUploaderTransition(reGranted, "report_confirmed", 5);
    expect(afterConfirmedReport).toEqual({
      consecutiveApprovedUploads: 0,
      isTrustedUploader: false,
      transition: "revoked",
    });
  });

  it("2) يمنع المشرف قطعيّاً من الحذف النهائي وتصدير بيانات الطلاب وإعدادات النظام وسجل التدقيق مع حفظ صلاحية manageExamSchedule", async () => {
    const parsed = normalizeModeratorPermissions({
      can_approve_files: true,
      manageExamSchedule: true,
      isAdmin: true, // malicious extra key MUST be stripped
    });

    expect(parsed).toEqual({
      can_approve_students: false,
      can_approve_files: true,
      can_view_files: false,
      can_delete_files: false,
      can_send_announcements: false,
      manageExamSchedule: true,
    });
    expect((parsed as any).isAdmin).toBeUndefined();

    const modToken = generateToken(
      "90000201",
      201,
      "moderator",
      "1h",
      mockStudents.get(201).moderatorPermissions,
      true
    );
    const modCaller = appRouter.createCaller(makeCtx(modToken));

    // Forbidden: moderatorHardDeleteFile & hardDeleteFile
    await expect(modCaller.admin.moderatorHardDeleteFile({ fileId: 501 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(modCaller.admin.hardDeleteFile({ fileId: 501 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    // Forbidden: student data XLSX export
    await expect(modCaller.admin.exportStudentsXlsx()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    // Forbidden: system settings & audit log & professor subject assignment
    await expect(
      modCaller.settings.updateExamPolicy({
        collegeId: 1,
        currentAcademicYear: "2025-2026",
        currentTerm: "Spring",
        allowCurrentTermExams: true,
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await expect(modCaller.audit.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      modCaller.moderation.assignProfessorSubjects({ professorId: 301, subjects: ["ITOS301"] })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Rejecting a file WITHOUT a meaningful reason (< 3 chars) MUST fail validation
    await expect(
      modCaller.admin.rejectFile({ fileId: 501, reason: "  " })
    ).rejects.toThrow();
  });

  it("does not create student records or notifications when a rejected file has a non-positive uploader id", async () => {
    const adminCaller = appRouter.createCaller(
      makeCtx(generateAdminToken("superadmin", "1h"))
    );

    for (const uploaderId of [-1, 0]) {
      mockFileSelectedAfterReject = {
        ...mockFiles.get(501),
        uploadedByStudentID: uploaderId,
      };
      await expect(
        adminCaller.admin.rejectFile({ fileId: 501, reason: "محتوى غير مناسب" })
      ).resolves.toMatchObject({ success: true });
    }

    expect(mockNotificationInsert).not.toHaveBeenCalled();
    expect(applyTrustedUploaderEventInDb).not.toHaveBeenCalled();
  });

  it("keeps a file rejection successful if creating the uploader notification fails", async () => {
    mockFileSelectedAfterReject = {
      ...mockFiles.get(501),
      uploadedByStudentID: 101,
    };
    mockNotificationInsert.mockRejectedValueOnce(new Error("notification storage unavailable"));
    const adminCaller = appRouter.createCaller(
      makeCtx(generateAdminToken("superadmin", "1h"))
    );

    await expect(
      adminCaller.admin.rejectFile({ fileId: 501, reason: "محتوى غير مناسب" })
    ).resolves.toMatchObject({ success: true });
    expect(mockNotificationInsert).toHaveBeenCalledTimes(1);
    expect(mockAuditStore.some((row) => row.action === "file.reject")).toBe(true);
  });

  it("3) يقبل البلاغات المهيكلة ويعزل الكليات ويسحب الرافع الموثوق ويكتب في audit_log عند تأكيد البلاغ", async () => {
    expect(REPORT_REASON_CATEGORIES).toEqual([
      "wrong_subject",
      "wrong_year",
      "unreadable",
      "duplicate",
      "inappropriate",
      "other",
    ]);
    expect(formatReportReasonSummary("wrong_year", "هذا امتحان 2022 وليس 2025")).toBe(
      "سنة خاطئة: هذا امتحان 2022 وليس 2025"
    );

    // Student 102 reports File 501 with structured reason
    const reporterToken = generateToken("20250102", 102, "student", "1h");
    const reporterCaller = appRouter.createCaller(makeCtx(reporterToken));
    const repRes = await reporterCaller.files.report({
      fileId: 501,
      reasonCategory: "unreadable",
      details: "الصفحة الثانية غير واضحة تماماً",
    });
    expect(repRes.success).toBe(true);
    expect(mockFiles.get(501).reportsCount).toBe(1);

    // Moderator of College 1 lists reported files -> sees ONLY College 1 file (501), NOT College 2 file (502)!
    const modToken = generateToken(
      "90000201",
      201,
      "moderator",
      "1h",
      mockStudents.get(201).moderatorPermissions,
      true
    );
    const modCaller = appRouter.createCaller(makeCtx(modToken));
    const modReported = await modCaller.moderation.listReportedFiles({ limit: 20, offset: 0 });
    expect(modReported.total).toBe(1);
    expect(modReported.items[0].id).toBe(501);
    expect(modReported.items[0].reports[0].reasonCategory).toBe("unreadable");

    // Moderator CANNOT resolve College 2 file reports (`FORBIDDEN`)
    await expect(
      modCaller.moderation.resolveFileReports({
        fileId: 502,
        decision: "confirm_and_hide",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Moderator confirms report on College 1 file 501 -> hides file + revokes uploader 101's trusted status + writes both audit entries!
    expect(mockStudents.get(101).isTrustedUploader).toBe(true);
    const confirmRes = await modCaller.moderation.resolveFileReports({
      fileId: 501,
      decision: "confirm_and_hide",
      note: "نسخة مموهة غير قابلة للقراءة",
    });
    expect(confirmRes.success).toBe(true);
    expect(mockFiles.get(501).deletedAt).not.toBeNull();
    expect(mockStudents.get(101).isTrustedUploader).toBe(false);
    expect(mockStudents.get(101).consecutiveApprovedUploads).toBe(0);

    // Super-admin links Professor 301 to subjects and inspects audit_log
    const adminToken = generateAdminToken("superadmin", "1h");
    const adminCaller = appRouter.createCaller(makeCtx(adminToken));
    const profRes = await adminCaller.moderation.assignProfessorSubjects({
      professorId: 301,
      subjects: ["ITOS301 - نظم التشغيل", "ITDB201 - قواعد البيانات"],
    });
    expect(profRes.subjects.length).toBe(2);

    const auditLogs = await adminCaller.audit.list({ limit: 20, offset: 0 });
    const actions = auditLogs.items.map((x) => x.action);
    expect(actions).toContain("professor.subjects_update");
    expect(actions).toContain("file.report_confirmed");
    expect(actions).toContain("trusted_uploader.revoke");
  });
});
