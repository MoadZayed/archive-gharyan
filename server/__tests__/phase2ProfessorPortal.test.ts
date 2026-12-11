import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import http from "node:http";

vi.hoisted(() => {
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || "vitest-phase2-student-jwt-secret-32-chars";
  process.env.ADMIN_JWT_SECRET =
    process.env.ADMIN_JWT_SECRET || "vitest-phase2-admin-jwt-secret-32-chars";
  process.env.RESET_TOKEN_SECRET =
    process.env.RESET_TOKEN_SECRET || "vitest-phase2-reset-secret-32-chars";
  process.env.B2_BUCKET_NAME = process.env.B2_BUCKET_NAME || "gita-test-bucket";
  process.env.B2_REGION = process.env.B2_REGION || "us-west-004";
  process.env.B2_ENDPOINT =
    process.env.B2_ENDPOINT || "https://s3.us-west-004.backblazeb2.com";
  process.env.B2_APPLICATION_KEY_ID =
    process.env.B2_APPLICATION_KEY_ID || "test-key";
  process.env.B2_APPLICATION_KEY =
    process.env.B2_APPLICATION_KEY || "test-secret";
});

const mockStudents = new Map<number, any>();
const mockFiles = new Map<number, any>();
const mockProfSubjects = new Map<number, string[]>();
const mockDownloads = new Map<
  string,
  { userId: number; fileId: number; seenNoteVersion: number }
>();
const mockComments: Array<any> = [];
const mockCollections = new Map<number, any>();
let fileIdSeq = 700;
let mockAllowCurrentTermExams = false;

vi.mock("../storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../storage")>();
  return {
    ...actual,
    storageGetSignedUrl: vi.fn(
      async (key: string) => `https://signed.example.invalid/${key}`
    ),
    storageGetSignedPutUrl: vi.fn(async (key: string) => ({
      url: `https://put.example.invalid/${key}`,
      finalKey: key,
      checksumSha256: Buffer.alloc(32).toString("base64"),
    })),
    storagePut: vi.fn(async (key: string) => ({
      key,
      url: `https://put.example.invalid/${key}`,
    })),
    storageHeadObject: vi.fn(async () => ({ exists: true })),
    storageDelete: vi.fn(async () => {}),
    storageDeleteStrict: vi.fn(async () => ({ deleted: true })),
    storageGetFirstBytes: vi.fn(async () => Buffer.alloc(16)),
    storageGetFullObject: vi.fn(async () => Buffer.alloc(16)),
    storageInspectObjectStream: vi.fn(async () => ({
      firstBytes: Buffer.from("%PDF-1.4 test"),
      sha256Hex: "a".repeat(64),
      totalBytes: 16,
    })),
  };
});

vi.mock("../db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db")>();

  return {
    ...actual,
    getDb: vi.fn(
      async () =>
        ({
          select: () => ({
            from: () => ({
              where: () => {
                const rows: any[] = [];
                (rows as any).limit = async () => {
                  // Supports single-row lookups on students / academicFiles / collections
                  return [];
                };
                (rows as any).orderBy = () => ({
                  limit: async () => [],
                });
                return rows;
              },
              leftJoin: () => ({
                where: () => ({
                  orderBy: async () => [],
                }),
              }),
            }),
          }),
          update: () => ({
            set: (vals: any) => ({
              where: async () => {
                if (vals.professorNote !== undefined) {
                  for (const f of mockFiles.values()) {
                    if (f.id === (vals as any).__targetFileId || f.source === "professor") {
                      f.professorNote = vals.professorNote;
                      f.professorNoteVersion = vals.professorNoteVersion;
                    }
                  }
                }
                return [{ affectedRows: 1 }];
              },
            }),
          }),
          insert: () => ({
            values: async () => [{ insertId: 1 }],
          }),
          delete: () => ({
            where: async () => [{ affectedRows: 1 }],
          }),
        }) as any
    ),
    getStudentByDbId: vi.fn(async (id: number) => mockStudents.get(id) ?? null),
    getAcademicFileById: vi.fn(async (id: number) => mockFiles.get(id) ?? null),
    getFileByHash: vi.fn(async () => undefined),
    createAcademicFile: vi.fn(async () => [{ insertId: 701 }]),
    getAllAcademicFiles: vi.fn(async () =>
      Array.from(mockFiles.values())
        .filter((f) => !f.deletedAt && f.visibility === "public" && f.isApproved)
        .map((f) => {
          const uploader = mockStudents.get(f.uploadedByStudentID);
          return {
            ...f,
            uploadedBy: uploader?.fullName ?? null,
            professorName: uploader?.professorName ?? null,
          };
        })
    ),
    getStudentFavoritesFromDb: vi.fn(async () => []),
    getStudentFiles: vi.fn(async (studentId: number) =>
      Array.from(mockFiles.values()).filter(
        (f) => f.uploadedByStudentID === studentId && !f.deletedAt
      )
    ),
    createAcademicFile: vi.fn(async (row: any) => {
      const id = ++fileIdSeq;
      const stored = {
        id,
        views: 0,
        downloads: 0,
        favoritesCount: 0,
        deletedAt: null,
        createdAt: new Date(),
        ...row,
      };
      mockFiles.set(id, stored);
      return [{ insertId: id }] as any;
    }),
    incrementFileViews: vi.fn(async (id: number) => {
      const f = mockFiles.get(id);
      if (f) f.views = (f.views || 0) + 1;
    }),
    incrementFileDownloads: vi.fn(async (id: number) => {
      const f = mockFiles.get(id);
      if (f) f.downloads = (f.downloads || 0) + 1;
    }),
    getAssignedSubjectsForProfessor: vi.fn(
      async (profId: number) => mockProfSubjects.get(profId) ?? []
    ),
    syncProfessorSubjectsInDb: vi.fn(
      async (profId: number, _collegeId: number, subjects: string[]) => {
        const clean = Array.from(
          new Set(subjects.map((s) => s.trim()).filter(Boolean))
        );
        mockProfSubjects.set(profId, clean);
        return clean;
      }
    ),
    recordUserFileDownload: vi.fn(async (userId: number, fileId: number) => {
      const key = `${userId}:${fileId}`;
      const existing = mockDownloads.get(key);
      if (!existing) {
        mockDownloads.set(key, { userId, fileId, seenNoteVersion: 0 });
        return { seenNoteVersion: 0 };
      }
      return { seenNoteVersion: existing.seenNoteVersion };
    }),
    markUserProfessorNoteSeen: vi.fn(
      async (userId: number, fileId: number, version: number) => {
        const key = `${userId}:${fileId}`;
        const existing = mockDownloads.get(key);
        mockDownloads.set(key, {
          userId,
          fileId,
          seenNoteVersion: Math.max(existing?.seenNoteVersion ?? 0, version),
        });
      }
    ),
    getUserSeenNoteVersionsMap: vi.fn(
      async (userId: number, fileIds: number[]) => {
        const map = new Map<number, number>();
        for (const fid of fileIds) {
          const rec = mockDownloads.get(`${userId}:${fid}`);
          if (rec) map.set(fid, rec.seenNoteVersion);
        }
        return map;
      }
    ),
    getPriorDownloaderIdsForFile: vi.fn(async (fileId: number, excludeUserId?: number) => {
      const ids: number[] = [];
      for (const rec of mockDownloads.values()) {
        if (rec.fileId === fileId && (excludeUserId ? rec.userId !== excludeUserId : true)) {
          ids.push(rec.userId);
        }
      }
      return ids;
    }),
    notifyProfessorNoteUpdated: vi.fn(async (payload: any) => {
      return actual.notifyProfessorNoteUpdated(
        payload,
        async (fileId: number, excludeUserId?: number) => {
          const ids: number[] = [];
          for (const rec of mockDownloads.values()) {
            if (rec.fileId === fileId && (excludeUserId ? rec.userId !== excludeUserId : true)) {
              ids.push(rec.userId);
            }
          }
          return ids;
        }
      );
    }),
    getProfessorOwnContentWithStats: vi.fn(
      async (profId: number, collegeId: number) => {
        return Array.from(mockFiles.values())
          .filter(
            (f) =>
              f.uploadedByStudentID === profId &&
              f.source === "professor" &&
              f.collegeId === collegeId
          )
          .map((f) => {
            const uniqueStudentsCount = Array.from(mockDownloads.values()).filter(
              (d) => d.fileId === f.id
            ).length;
            return {
              id: f.id,
              fileName: f.fileName,
              title: f.title ?? null,
              subject: f.subject,
              fileType: f.fileType,
              kind: f.kind ?? "file",
              youtubeId: f.youtubeId ?? null,
              professorNote: f.professorNote ?? null,
              professorNoteVersion: f.professorNoteVersion ?? 0,
              status: f.status,
              isApproved: f.isApproved,
              views: f.views ?? 0,
              downloads: f.downloads ?? 0,
              uniqueStudentsCount,
              lectureNumber: f.lectureNumber ?? null,
              academicYear: f.academicYear ?? null,
              semester: f.semester ?? null,
              deletedAt: f.deletedAt ?? null,
              deletedByRole: f.deletedByRole ?? null,
              createdAt: f.createdAt ?? new Date(),
            };
          });
      }
    ),
    getExistingLectureNumbers: vi.fn(
      async (
        subject: string,
        _doctorName: string,
        _academicYear: string,
        options?: { collegeId?: number; onlyUploaderId?: number }
      ) => {
        return Array.from(mockFiles.values())
          .filter(
            (f) =>
              !f.deletedAt &&
              f.subject.includes(subject) &&
              (!options?.collegeId || f.collegeId === options.collegeId) &&
              (typeof options?.onlyUploaderId === "number"
                ? f.uploadedByStudentID === options.onlyUploaderId
                : true) &&
              Number.isInteger(f.lectureNumber)
          )
          .map((f) => f.lectureNumber as number);
      }
    ),
    reportAcademicFileByStudent: vi.fn(async () => ({
      reported: true,
      alreadyReported: false,
    })),
    getAppSettingsForCollege: vi.fn(async () => ({
      collegeId: 1,
      currentAcademicYear: "2025-2026",
      currentTerm: "Spring" as const,
      allowCurrentTermExams: mockAllowCurrentTermExams,
      trustedUploaderThreshold: 5,
    })),
  };
});

import {
  buildYoutubeNocookieEmbedUrl,
  buildYoutubeThumbnailUrl,
  extractStrictYoutubeId,
  formatProfessorBadgeLabel,
  validateProfessorNote,
} from "../../shared/professorPortal";
import {
  evaluateFileAccessForRequest,
  evaluatePublicFilesRssAccess,
  resolveRequestActor,
} from "../_core/procedures";
import { registerProfessorNoteUpdatedListener } from "../db";
import { createAcademicFile, getStudentByDbId } from "../db";
import { generateAdminToken } from "../auth";
import { storagePut } from "../storage";
import { appRouter } from "../routers";
import { generateToken } from "../auth";
import { resetAuthRateLimitBuckets } from "../_core/authRateLimit";

function makeCtx(token?: string, ip = "10.92.0.1") {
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

describe("Phase 2: One-Way Professor Portal, Penetration Suite, YouTube Facade, Notes & RSS Closure", () => {
  beforeEach(() => {
    mockStudents.clear();
    mockFiles.clear();
    mockProfSubjects.clear();
    mockDownloads.clear();
    mockComments.length = 0;
    mockCollections.clear();
    resetAuthRateLimitBuckets();
    fileIdSeq = 700;
    mockAllowCurrentTermExams = false;
    vi.mocked(storagePut).mockClear();
    vi.mocked(getStudentByDbId).mockClear();
    vi.mocked(createAcademicFile).mockClear();

    // Verified Student 101 in College 1
    mockStudents.set(101, {
      id: 101,
      collegeId: 1,
      studentID: "20250101",
      fullName: "أحمد الطالب السري",
      role: "student",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
      isModerator: false,
      isAccountLocked: false,
      deletedAt: null,
    });

    // Verified Student 102 in College 1
    mockStudents.set(102, {
      id: 102,
      collegeId: 1,
      studentID: "20250102",
      fullName: "فاطمة الطالبة",
      role: "student",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
      isModerator: false,
      isAccountLocked: false,
      deletedAt: null,
    });

    // Professor 301 in College 1
    mockStudents.set(301, {
      id: 301,
      collegeId: 1,
      teacherUsername: "dr.mansour",
      fullName: "منصور الغرياني",
      professorName: "منصور الغرياني",
      role: "professor",
      professorOnboardingCompleted: true,
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
      isModerator: false,
      isAccountLocked: false,
      deletedAt: null,
    });
    mockProfSubjects.set(301, ["ITOS301 - نظم التشغيل"]);

    // Another Professor 302 in College 1
    mockStudents.set(302, {
      id: 302,
      collegeId: 1,
      teacherUsername: "dr.salem",
      fullName: "سالم الترهوني",
      professorName: "سالم الترهوني",
      role: "professor",
      professorOnboardingCompleted: true,
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
      isModerator: false,
      isAccountLocked: false,
      deletedAt: null,
    });

    // Student-uploaded public approved file (id = 501)
    mockFiles.set(501, {
      id: 501,
      collegeId: 1,
      fileName: "student-summary-os.pdf",
      title: "ملخص طالب لنظم التشغيل",
      fileType: "summary",
      subject: "ITOS301 - نظم التشغيل",
      doctorName: "منصور الغرياني",
      year: 2025,
      semester: "Fall",
      academicYear: "2024-2025",
      lectureNumber: 7,
      uploadedByStudentID: 101,
      visibility: "public",
      source: "student",
      uploaderRole: "student",
      kind: "file",
      youtubeId: null,
      professorNote: null,
      professorNoteVersion: 0,
      isApproved: true,
      status: "approved",
      fileKey: "uploads/101/student-summary-os.pdf",
      fileUrl: "https://example.invalid/student-summary-os.pdf",
      mimeType: "application/pdf",
      views: 12,
      downloads: 4,
      favoritesCount: 2,
      deletedAt: null,
      createdAt: new Date(),
    });

    // Other professor's file (id = 502)
    mockFiles.set(502, {
      id: 502,
      collegeId: 1,
      fileName: "other-prof-sheet.pdf",
      title: "شيت دكتور آخر",
      fileType: "summary",
      subject: "ITDB201 - قواعد البيانات",
      doctorName: "سالم الترهوني",
      year: 2025,
      semester: "Fall",
      academicYear: "2024-2025",
      uploadedByStudentID: 302,
      visibility: "public",
      source: "professor",
      uploaderRole: "professor",
      kind: "file",
      youtubeId: null,
      professorNote: null,
      professorNoteVersion: 0,
      isApproved: true,
      status: "approved",
      fileKey: "uploads/302/other-prof-sheet.pdf",
      fileUrl: "https://example.invalid/other-prof-sheet.pdf",
      mimeType: "application/pdf",
      views: 8,
      downloads: 3,
      favoritesCount: 0,
      deletedAt: null,
      createdAt: new Date(),
    });

    // Professor 301's OWN published file (id = 601)
    mockFiles.set(601, {
      id: 601,
      collegeId: 1,
      fileName: "lecture-1-os.pdf",
      title: "المحاضرة الأولى — مدخل نظم التشغيل",
      fileType: "summary",
      subject: "ITOS301 - نظم التشغيل",
      doctorName: "منصور الغرياني",
      year: 2025,
      semester: "Fall",
      academicYear: "2024-2025",
      uploadedByStudentID: 301,
      visibility: "public",
      source: "professor",
      uploaderRole: "professor",
      kind: "file",
      youtubeId: null,
      professorNote: "اقرؤوا الفصول الثلاثة الأولى قبل المحاضرة",
      professorNoteVersion: 1,
      isApproved: true,
      status: "approved",
      fileKey: "uploads/301/lecture-1-os.pdf",
      fileUrl: "https://example.invalid/lecture-1-os.pdf",
      mimeType: "application/pdf",
      views: 25,
      downloads: 10,
      favoritesCount: 5,
      deletedAt: null,
      createdAt: new Date(),
    });
  });

  it("blocks pending students from reviews and replies", async () => {
    const pending = mockStudents.get(101)!;
    pending.registrationStatus = "pending";
    pending.verificationStatus = "PENDING";
    const caller = appRouter.createCaller(makeCtx(generateToken("20250101", 101, "student")));
    await expect(caller.reviews.create({ fileId: 501, rating: 5 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.comments.reply({ commentId: 1, content: "reply" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects disguised content in admin bulk uploads", async () => {
    const caller = appRouter.createCaller(makeCtx(generateAdminToken("superadmin", "1h")));
    await expect(caller.admin.bulkUploadFiles({
      files: [{ fileName: "fake.pdf", mimeType: "application/pdf", fileContent: Buffer.from("not a PDF").toString("base64") }],
      metadata: { fileType: "summary", subject: "ITOS301 - نظم التشغيل", year: 2025, semester: "Fall", doctorName: "test" },
    })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(storagePut).not.toHaveBeenCalled();
  });

  it("blocks bulk current-term exam imports until the admin enables the exam policy", async () => {
    const adminCaller = appRouter.createCaller(
      makeCtx(generateAdminToken("superadmin", "1h"))
    );
    const input = {
      files: [{
        fileName: "exam.pdf",
        fileContent: Buffer.from("%PDF-1.4 test").toString("base64"),
        mimeType: "application/pdf",
      }],
      metadata: {
        fileType: "exam_mid",
        subject: "ITOS301 - نظم التشغيل",
        year: 2025,
        semester: "Spring",
        doctorName: "د. اختبار",
      },
    };

    await expect(adminCaller.admin.bulkUploadFiles(input)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(storagePut).not.toHaveBeenCalled();

    mockAllowCurrentTermExams = true;
    await expect(adminCaller.admin.bulkUploadFiles(input)).resolves.toMatchObject({
      count: 1,
      skipped: 0,
    });
    expect(storagePut).toHaveBeenCalledTimes(1);
  });

  it("recognizes the -1 admin account during file finalization without querying students", async () => {
    const adminCaller = appRouter.createCaller(
      makeCtx(generateAdminToken("superadmin", "1h"))
    );

    await adminCaller.files.finalizeUpload({
      fileName: "admin-summary.pdf",
      fileType: "summary",
      subject: "ITOS301 - نظم التشغيل",
      year: 2025,
      semester: "Fall",
      doctorName: "د. اختبار",
      academicYear: "2024-2025",
      mimeType: "application/pdf",
      fileKey: "uploads/-1/admin-summary.pdf",
      fileHash: "a".repeat(64),
      fileSize: 16,
    });

    expect(getStudentByDbId).not.toHaveBeenCalledWith(-1);
    expect(createAcademicFile).toHaveBeenCalledWith(
      expect.objectContaining({
        uploadedByStudentID: -1,
        uploaderRole: "admin",
        source: "student",
        isApproved: true,
        status: "approved",
      })
    );
  });

  it("1.1) عزل القوائم: يمنع الأستاذ بـ FORBIDDEN من files.list وmyFiles وgetFavorites وgetMyPrivateFiles وtoggleFavorite", async () => {
    const profToken = generateToken("dr.mansour", 301, "professor", "1h");
    const profCaller = appRouter.createCaller(makeCtx(profToken));

    await expect(profCaller.files.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(profCaller.files.myFiles()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(profCaller.files.getFavorites()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(profCaller.files.getMyPrivateFiles()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(profCaller.files.toggleFavorite({ fileId: 501 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(profCaller.library.getOverview()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("1.2) عزل البحث: يمنع الأستاذ بـ FORBIDDEN من البحث والفلاتر في files.list وlibrary.getSubjectContent ويقصر getExistingLectures على منشوراته فقط", async () => {
    const profToken = generateToken("dr.mansour", 301, "professor", "1h");
    const profCaller = appRouter.createCaller(makeCtx(profToken));

    await expect(
      profCaller.files.list({
        search: "نظم",
        subject: "ITOS301 - نظم التشغيل",
        doctorName: "منصور الغرياني",
        fileType: "summary",
        year: 2025,
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      profCaller.library.getSubjectContent({ subjectId: "ITOS301" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Student file 501 has lectureNumber = 7; professor calling getExistingLectures must NOT see student lecture 7
    const profLectures = await profCaller.files.getExistingLectures({
      subject: "ITOS301",
      doctorName: "منصور الغرياني",
      academicYear: "2024-2025",
    });
    expect(profLectures).not.toContain(7);
  });

  it("1.3) عزل التنزيل والمعاينة والمشاركة: يمنع الأستاذ بـ FORBIDDEN وHTTP 403 عبر tRPC ومسار GET /api/files/download/:fileId", async () => {
    const profToken = generateToken("dr.mansour", 301, "professor", "1h");
    const profCaller = appRouter.createCaller(makeCtx(profToken));

    for (const targetFileId of [501, 502]) {
      await expect(profCaller.files.download({ fileId: targetFileId })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(profCaller.files.preview({ fileId: targetFileId })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(profCaller.files.shareDetails({ fileId: targetFileId })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(
        profCaller.analytics.getFileStats({ fileId: targetFileId })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        profCaller.files.openVideo({ fileId: targetFileId })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        profCaller.files.markProfessorNoteSeen({ fileId: targetFileId, version: 1 })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }

    // Live Express HTTP download endpoint check using resolveRequestActor + evaluateFileAccessForRequest
    const dlApp = express();
    dlApp.get("/api/files/download/:fileId", async (req, res) => {
      const file = mockFiles.get(Number(req.params.fileId));
      if (!file) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      const actor = await resolveRequestActor(req);
      const access = evaluateFileAccessForRequest(file, actor);
      if (!access.allowed) {
        res.status(access.status).json({ error: access.message });
        return;
      }
      res.status(200).json({ ok: true });
    });
    const dlSrv = http.createServer(dlApp);
    await new Promise<void>((r) => dlSrv.listen(0, "127.0.0.1", () => r()));
    const dlPort = (dlSrv.address() as any).port;
    try {
      const studentFileResp = await fetch(
        `http://127.0.0.1:${dlPort}/api/files/download/501`,
        { headers: { Authorization: `Bearer ${profToken}` } }
      );
      expect(studentFileResp.status).toBe(403);

      const ownFileResp = await fetch(
        `http://127.0.0.1:${dlPort}/api/files/download/601`,
        { headers: { Authorization: `Bearer ${profToken}` } }
      );
      expect(ownFileResp.status).toBe(200);
    } finally {
      dlSrv.close();
    }
  });

  it("1.4) عزل لوحة الصدارة: يمنع الأستاذ بـ FORBIDDEN من stats.getLeaderboard", async () => {
    const profToken = generateToken("dr.mansour", 301, "professor", "1h");
    const profCaller = appRouter.createCaller(makeCtx(profToken));

    await expect(profCaller.stats.getLeaderboard()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("1.5) عزل التعليقات والمراجعات والاقتباسات: يمنع الأستاذ بـ FORBIDDEN من جميع إجراءات comments وreviews وcitations", async () => {
    const profToken = generateToken("dr.mansour", 301, "professor", "1h");
    const profCaller = appRouter.createCaller(makeCtx(profToken));

    await expect(profCaller.comments.list({ fileId: 501 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      profCaller.comments.create({ fileId: 501, content: "محاولة تعليق" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      profCaller.comments.reply({ commentId: 1, content: "محاولة رد" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(profCaller.comments.delete({ commentId: 1 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(profCaller.comments.myComments()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(profCaller.reviews.listByFile({ fileId: 501 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      profCaller.reviews.create({ fileId: 501, rating: 5, comment: "تقييم" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(profCaller.citations.listByFile({ fileId: 501 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      profCaller.citations.add({ citingFileId: 601, citedFileId: 501 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("1.6) عزل المجموعات: يمنع الأستاذ بـ FORBIDDEN من جميع إجراءات collections حتى لو كانت المجموعة عامة", async () => {
    const profToken = generateToken("dr.mansour", 301, "professor", "1h");
    const profCaller = appRouter.createCaller(makeCtx(profToken));

    await expect(profCaller.collections.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      profCaller.collections.create({ name: "مجموعة", isPublic: true })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      profCaller.collections.update({ id: 1, name: "تعديل" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(profCaller.collections.delete({ id: 1 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      profCaller.collections.addFile({ collectionId: 1, fileId: 501 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      profCaller.collections.removeFile({ collectionId: 1, fileId: 501 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(profCaller.collections.getById({ id: 1 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("1.7) عزل RSS وإحصاءات الأستاذ: يغلق GET /api/rss/public-files بـ 410 Gone ويعيد للأستاذ إحصاءات محتواه فقط بلا أسماء طلاب", async () => {
    const profToken = generateToken("dr.mansour", 301, "professor", "1h");
    const profCaller = appRouter.createCaller(makeCtx(profToken));

    const rssPolicy = evaluatePublicFilesRssAccess();
    expect(rssPolicy.statusCode).toBe(410);
    expect(rssPolicy.body.error).toContain("RSS");

    const miniApp = express();
    miniApp.get("/api/rss/public-files", (_req, res) => {
      const rssAccess = evaluatePublicFilesRssAccess();
      res.status(rssAccess.statusCode).json(rssAccess.body);
    });
    const srv = http.createServer(miniApp);
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
    const port = (srv.address() as any).port;
    try {
      const anonRss = await fetch(`http://127.0.0.1:${port}/api/rss/public-files`);
      expect(anonRss.status).toBe(410);
      const anonBody = await anonRss.text();
      expect(anonBody).not.toContain("<rss");
      expect(anonBody).not.toContain("student-summary-os.pdf");

      const profRss = await fetch(`http://127.0.0.1:${port}/api/rss/public-files`, {
        headers: { Authorization: `Bearer ${profToken}` },
      });
      expect(profRss.status).toBe(410);
    } finally {
      srv.close();
    }

    mockDownloads.set("101:601", { userId: 101, fileId: 601, seenNoteVersion: 1 });
    mockDownloads.set("102:601", { userId: 102, fileId: 601, seenNoteVersion: 1 });

    const ownItems = await profCaller.professor.myFiles();
    expect(ownItems.length).toBe(1);
    expect(ownItems[0].id).toBe(601);
    expect(ownItems[0].uniqueStudentsCount).toBe(2);
    expect(JSON.stringify(ownItems)).not.toContain("أحمد الطالب السري");
    expect(JSON.stringify(ownItems)).not.toContain("20250101");

    const stats = await profCaller.professor.getStats();
    expect(stats.total).toBe(1);
    expect(stats.totalViews).toBe(25);
    expect(stats.totalDownloads).toBe(10);
    expect(stats.totalUniqueStudents).toBe(2);
  });

  it("2) يتحقق بصرامة من روابط يوتيوب ويخزّن youtubeId فقط ويفرض المواد المعيَّنة وحد 20 نشراً في الساعة والاعتماد الفوري", async () => {
    // Valid YouTube formats
    expect(
      extractStrictYoutubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12s")
    ).toBe("dQw4w9WgXcQ");
    expect(extractStrictYoutubeId("https://youtu.be/dQw4w9WgXcQ?si=xyz")).toBe(
      "dQw4w9WgXcQ"
    );
    expect(
      extractStrictYoutubeId("https://m.youtube.com/shorts/AbCdEfGhI_1")
    ).toBe("AbCdEfGhI_1");
    expect(
      extractStrictYoutubeId("https://youtube.com/embed/ZyXwVuTsR-9")
    ).toBe("ZyXwVuTsR-9");

    // Hostile / invalid URLs MUST be rejected
    expect(
      extractStrictYoutubeId("https://evil-youtube.com/watch?v=dQw4w9WgXcQ")
    ).toBeNull();
    expect(
      extractStrictYoutubeId("https://youtube.com.attacker.org/watch?v=dQw4w9WgXcQ")
    ).toBeNull();
    expect(extractStrictYoutubeId("https://vimeo.com/12345678901")).toBeNull();
    expect(extractStrictYoutubeId("javascript:alert(1)")).toBeNull();
    expect(
      extractStrictYoutubeId("https://youtu.be/short123")
    ).toBeNull();

    // Facade URLs use i.ytimg.com & youtube-nocookie.com WITHOUT autoplay
    expect(buildYoutubeThumbnailUrl("dQw4w9WgXcQ")).toBe(
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
    );
    const embedUrl = buildYoutubeNocookieEmbedUrl("dQw4w9WgXcQ");
    expect(embedUrl).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0");
    expect(embedUrl).not.toContain("autoplay");

    const profToken = generateToken("dr.mansour", 301, "professor", "1h");
    const profCaller = appRouter.createCaller(makeCtx(profToken));

    // Publishing in an UNASSIGNED subject -> FORBIDDEN
    await expect(
      profCaller.professor.publishVideo({
        title: "محاضرة قواعد البيانات",
        youtubeUrl: "https://youtu.be/dQw4w9WgXcQ",
        subject: "ITDB201 - قواعد البيانات",
        fileType: "summary",
        year: 2025,
        semester: "Fall",
        academicYear: "2024-2025",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Publishing in ASSIGNED subject -> stores ONLY youtubeId, auto-approved immediately
    const pubRes = await profCaller.professor.publishVideo({
      title: "المحاضرة المرئية الثانية — جدولة المعالج",
      youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      subject: "ITOS301 - نظم التشغيل",
      fileType: "summary",
      year: 2025,
      semester: "Fall",
      academicYear: "2024-2025",
      professorNote: "ركزوا على خوارزمية Round Robin",
    });
    expect(pubRes.success).toBe(true);
    expect(pubRes.youtubeId).toBe("dQw4w9WgXcQ");
    expect(pubRes.professorNoteVersion).toBe(1);

    const createdVideo = mockFiles.get(fileIdSeq);
    expect(createdVideo.kind).toBe("video");
    expect(createdVideo.youtubeId).toBe("dQw4w9WgXcQ");
    expect(createdVideo.fileUrl).toBe("");
    expect(createdVideo.isApproved).toBe(true);
    expect(createdVideo.status).toBe("approved");

    // Rate limit: 20 publications/hour allowed (1 already consumed above -> 19 more succeed, 21st throws TOO_MANY_REQUESTS)
    for (let i = 2; i <= 20; i++) {
      await profCaller.professor.publishVideo({
        title: `محاضرة رقم ${i}`,
        youtubeUrl: "https://youtu.be/dQw4w9WgXcQ",
        subject: "ITOS301 - نظم التشغيل",
        fileType: "summary",
        year: 2025,
        semester: "Fall",
        academicYear: "2024-2025",
      });
    }
    await expect(
      profCaller.professor.publishVideo({
        title: "المحاضرة الحادية والعشرون فوق الحد",
        youtubeUrl: "https://youtu.be/dQw4w9WgXcQ",
        subject: "ITOS301 - نظم التشغيل",
        fileType: "summary",
        year: 2025,
        semester: "Fall",
        academicYear: "2024-2025",
      })
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("3) يطبّق قواعد رسالة الأستاذ وتتبّع نسختها وإخفاء وسم الطلاب وإغلاق التعليقات على محتوى الدكتور مع بقاء الإبلاغ متاحاً", async () => {
    // Plain-text validation: blocks HTML & URLs, enforces <= 500 chars
    expect(validateProfessorNote("<b>نص</b>").valid).toBe(false);
    expect(
      validateProfessorNote("راجعوا الرابط https://example.com").valid
    ).toBe(false);
    expect(validateProfessorNote("زوروا www.google.com").valid).toBe(false);
    expect(validateProfessorNote("أ".repeat(501)).valid).toBe(false);
    expect(validateProfessorNote("ملاحظة واضحة للطلاب بدون روابط").valid).toBe(
      true
    );
    expect(formatProfessorBadgeLabel("منصور الغرياني")).toBe("د. منصور الغرياني");
    expect(formatProfessorBadgeLabel("د. منصور الغرياني")).toBe(
      "د. منصور الغرياني"
    );

    const stuToken = generateToken("20250101", 101, "student", "1h");
    const stuCaller = appRouter.createCaller(makeCtx(stuToken));
    const stu2Token = generateToken("20250102", 102, "student", "1h");
    const stu2Caller = appRouter.createCaller(makeCtx(stu2Token));

    // Student listing files: professor item has `د. منصور الغرياني`, student item has NO badge & NO uploader name!
    const listed = await stuCaller.files.list();
    const studentItem = listed.find((f: any) => f.id === 501);
    const profItem = listed.find((f: any) => f.id === 601);
    expect(studentItem?.doctorDisplayBadge).toBeNull();
    expect(studentItem?.uploadedBy).toBeNull();
    expect(profItem?.doctorDisplayBadge).toBe("د. منصور الغرياني");

    // Student 102 downloads Professor 301's file 601 (version 1) -> `shouldShowProfessorNote = true`
    const dl1 = await stu2Caller.files.download({ fileId: 601 });
    expect(dl1.shouldShowProfessorNote).toBe(true);
    expect(dl1.professorNoteVersion).toBe(1);
    expect(dl1.doctorDisplayBadge).toBe("د. منصور الغرياني");

    // Student 102 marks version 1 as seen -> second download has `shouldShowProfessorNote = false`
    await stu2Caller.files.markProfessorNoteSeen({ fileId: 601, version: 1 });
    const dl2 = await stu2Caller.files.download({ fileId: 601 });
    expect(dl2.shouldShowProfessorNote).toBe(false);

    // Phase 5 listener hook test when Professor updates note -> version bumps to 2 & notifies prior downloader 102!
    const hookPayloads: any[] = [];
    const unregister = registerProfessorNoteUpdatedListener(async (payload) => {
      hookPayloads.push(payload);
    });
    try {
      const f601 = mockFiles.get(601);
      // Update note directly through versioned helper flow
      f601.professorNote = "تحديث مهم: أُجّل تسليم الواجب للأسبوع القادم";
      f601.professorNoteVersion = 2;
      const { notifyProfessorNoteUpdated } = await import("../db");
      const notifiedIds = await notifyProfessorNoteUpdated({
        fileId: 601,
        collegeId: 1,
        professorId: 301,
        professorName: "منصور الغرياني",
        fileName: f601.title,
        subject: f601.subject,
        version: 2,
      });
      expect(notifiedIds).toEqual([102]);
      expect(hookPayloads.length).toBe(1);
      expect(hookPayloads[0].version).toBe(2);
      expect(hookPayloads[0].priorDownloaderIds).toEqual([102]);
    } finally {
      unregister();
    }

    // Now Student 102 downloads again -> `shouldShowProfessorNote = true` because version 2 > seen version 1!
    const dl3 = await stu2Caller.files.download({ fileId: 601 });
    expect(dl3.shouldShowProfessorNote).toBe(true);
    expect(dl3.professorNoteVersion).toBe(2);

    // Comments on professor content (601) are CLOSED for students (`FORBIDDEN`), while `files.report` remains open!
    await expect(
      stu2Caller.comments.create({
        fileId: 601,
        content: "سؤال على ملف الدكتور",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const repOnProfFile = await stu2Caller.files.report({
      fileId: 601,
      reasonCategory: "wrong_year",
      details: "مكتوب 2025 وهو من العام الماضي",
    });
    expect(repOnProfFile.success).toBe(true);
  });
});
