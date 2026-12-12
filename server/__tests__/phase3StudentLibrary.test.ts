import { describe, it, expect, vi, beforeEach } from "vitest";

vi.hoisted(() => {
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || "vitest-phase3-student-jwt-secret-32-chars";
  process.env.ADMIN_JWT_SECRET =
    process.env.ADMIN_JWT_SECRET || "vitest-phase3-admin-jwt-secret-32-chars";
  process.env.RESET_TOKEN_SECRET =
    process.env.RESET_TOKEN_SECRET || "vitest-phase3-reset-secret-32-chars";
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
const mockStudentCourses = new Map<
  number,
  Array<{ collegeId: number; studentId: string; courseId: string }>
>();
const mockUserCourses = new Map<
  number,
  Array<{
    collegeId: number;
    studentID: number;
    courseCode: string;
    courseName: string;
  }>
>();
const mockFileViews = new Map<
  string,
  { userId: number; fileId: number; lastOpenedAt: Date; openCount: number }
>();
const mockFileReviews = new Set<string>();

vi.mock("../db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db")>();
  const {
    doesFileMatchSubject,
    MAX_STUDENT_SELECTED_COURSES,
    resolveSubjectMetadata,
  } = await import("../../shared/libraryCatalog");
  const { formatProfessorBadgeLabel } = await import(
    "../../shared/professorPortal"
  );

  const getSelected = async (studentDbId: number, collegeId = 1) => {
    const sc = (mockStudentCourses.get(studentDbId) ?? []).filter(
      (r) => r.collegeId === collegeId
    );
    const uc = (mockUserCourses.get(studentDbId) ?? []).filter(
      (r) => r.collegeId === collegeId
    );
    const raw: string[] = [
      ...sc.map((x) => x.courseId),
      ...uc.map((x) => `${x.courseCode} - ${x.courseName}`),
    ];
    const seen = new Set<string>();
    const out = [];
    for (const item of raw) {
      const m = resolveSubjectMetadata(item);
      if (seen.has(m.id.toUpperCase())) continue;
      seen.add(m.id.toUpperCase());
      out.push(m);
      if (out.length >= MAX_STUDENT_SELECTED_COURSES) break;
    }
    return out;
  };

  return {
    ...actual,
    getStudentByDbId: vi.fn(async (id: number) => mockStudents.get(id) ?? null),
    getAcademicFileById: vi.fn(async (id: number) => mockFiles.get(id) ?? null),
    incrementFileViews: vi.fn(async (id: number) => {
      const f = mockFiles.get(id);
      if (f) f.views = (f.views || 0) + 1;
    }),
    getStudentSelectedCoursesFromDb: vi.fn(getSelected),
    syncStudentSelectedCoursesInDb: vi.fn(
      async (studentDbId: number, collegeId: number, rawSubjects: string[]) => {
        const seen = new Set<string>();
        const resolved = [];
        for (const r of rawSubjects) {
          const m = resolveSubjectMetadata(r);
          if (seen.has(m.id.toUpperCase())) continue;
          seen.add(m.id.toUpperCase());
          resolved.push(m);
        }
        if (resolved.length > MAX_STUDENT_SELECTED_COURSES) {
          throw new Error("تجاوز الحد الأقصى");
        }
        mockStudentCourses.set(
          studentDbId,
          resolved.map((c) => ({
            collegeId,
            studentId: String(studentDbId),
            courseId: c.canonicalLabel,
          }))
        );
        mockUserCourses.set(
          studentDbId,
          resolved.map((c) => ({
            collegeId,
            studentID: studentDbId,
            courseCode: c.code,
            courseName: c.name,
          }))
        );
        const stu = mockStudents.get(studentDbId);
        if (stu) {
          stu.enrolledCourses =
            resolved.length > 0
              ? JSON.stringify(resolved.map((c) => c.canonicalLabel))
              : null;
          stu.onboardingCompleted = resolved.length > 0;
        }
        return resolved;
      }
    ),
    recordStudentFileViewInDb: vi.fn(async (userId: number, fileId: number) => {
      const key = `${userId}:${fileId}`;
      const existing = mockFileViews.get(key);
      const now = new Date(Date.now() + mockFileViews.size * 10);
      if (!existing) {
        mockFileViews.set(key, {
          userId,
          fileId,
          lastOpenedAt: now,
          openCount: 1,
        });
        return { isFirstOpen: true };
      }
      existing.lastOpenedAt = now;
      existing.openCount += 1;
      return { isFirstOpen: false };
    }),
    toggleStudentFileReviewedInDb: vi.fn(
      async (
        userId: number,
        fileId: number,
        _collegeId: number,
        force?: boolean
      ) => {
        const key = `${userId}:${fileId}`;
        const has = mockFileReviews.has(key);
        const next = force !== undefined ? force : !has;
        if (next) mockFileReviews.add(key);
        else mockFileReviews.delete(key);
        return { isReviewed: next };
      }
    ),
    setStudentDataSaverInDb: vi.fn(async (userId: number, enabled: boolean) => {
      const stu = mockStudents.get(userId);
      if (stu) stu.dataSaverEnabled = enabled;
      return enabled;
    }),
    getStudentLibraryOverviewFromDb: vi.fn(
      async (userId: number, collegeId: number) => {
        const selected = await getSelected(userId, collegeId);
        const collegeFiles = Array.from(mockFiles.values()).filter(
          (f) =>
            f.collegeId === collegeId &&
            f.visibility === "public" &&
            f.isApproved &&
            !f.deletedAt
        );
        const subjects = selected.map((sub) => {
          const matched = collegeFiles.filter((f) =>
            doesFileMatchSubject(f, sub)
          );
          const reviewedCount = matched.filter((f) =>
            mockFileReviews.has(`${userId}:${f.id}`)
          ).length;
          const unopenedCount = matched.filter(
            (f) => !mockFileViews.has(`${userId}:${f.id}`)
          ).length;
          const progressPercent =
            matched.length > 0
              ? Math.round((reviewedCount / matched.length) * 100)
              : 0;
          return {
            ...sub,
            doctorName: "د. منصور الغرياني",
            totalFilesCount: matched.length,
            reviewedCount,
            unopenedCount,
            hasNew: unopenedCount > 0,
            progressPercent,
          };
        });

        const viewsForUser = Array.from(mockFileViews.values())
          .filter((v) => v.userId === userId)
          .sort(
            (a, b) => b.lastOpenedAt.getTime() - a.lastOpenedAt.getTime()
          );
        let lastViewedFile = null;
        for (const v of viewsForUser) {
          const f = mockFiles.get(v.fileId);
          if (f && f.collegeId === collegeId && !f.deletedAt) {
            const sub = resolveSubjectMetadata(f.subject);
            lastViewedFile = {
              id: f.id,
              fileName: f.title || f.fileName,
              fileUrl: f.fileUrl,
              mimeType: f.mimeType,
              fileSize: f.fileSize,
              kind: f.kind ?? "file",
              youtubeId: f.youtubeId ?? null,
              source: f.source,
              uploaderRole: f.uploaderRole,
              professorNote: f.professorNote ?? null,
              professorNoteVersion: f.professorNoteVersion ?? 0,
              doctorDisplayBadge:
                f.source === "professor"
                  ? formatProfessorBadgeLabel(f.doctorName)
                  : null,
              uploadedByStudentID: f.uploadedByStudentID,
              subjectId: sub.id,
              subjectCode: sub.code,
              subjectName: sub.name,
              lastOpenedAt: v.lastOpenedAt.toISOString(),
            };
            break;
          }
        }

        return {
          subjects,
          lastViewedFile,
          dataSaverEnabled: Boolean(mockStudents.get(userId)?.dataSaverEnabled),
        };
      }
    ),
    getSubjectLibraryContentFromDb: vi.fn(
      async (
        userId: number,
        collegeId: number,
        rawSubjectId: string,
        filters?: { year?: number; doctorName?: string }
      ) => {
        const subject = resolveSubjectMetadata(rawSubjectId);
        const selected = await getSelected(userId, collegeId);
        const isEnrolled = selected.some(
          (s) => s.id.toUpperCase() === subject.id.toUpperCase()
        );
        const allMatched = Array.from(mockFiles.values()).filter(
          (f) =>
            f.collegeId === collegeId &&
            f.visibility === "public" &&
            f.isApproved &&
            !f.deletedAt &&
            doesFileMatchSubject(f, subject)
        );
        const totalCount = allMatched.length;
        const reviewedCount = allMatched.filter((f) =>
          mockFileReviews.has(`${userId}:${f.id}`)
        ).length;
        const availableYears = Array.from(
          new Set(allMatched.map((f) => f.year))
        ).sort((a: any, b: any) => b - a);
        const availableDoctors = Array.from(
          new Set(allMatched.map((f) => f.doctorName).filter(Boolean))
        );

        const filtered = allMatched
          .filter((f) => {
            if (filters?.year !== undefined && f.year !== filters.year)
              return false;
            if (filters?.doctorName && f.doctorName !== filters.doctorName)
              return false;
            return true;
          })
          .map((f) => {
            const isProf =
              f.source === "professor" || f.uploaderRole === "professor";
            return {
              ...f,
              rawFileName: f.fileName,
              fileName: f.title || f.fileName,
              uploadedBy: null,
              doctorDisplayBadge: isProf
                ? formatProfessorBadgeLabel(f.doctorName)
                : null,
              seenNoteVersion: 0,
              isViewed: mockFileViews.has(`${userId}:${f.id}`),
              isReviewed: mockFileReviews.has(`${userId}:${f.id}`),
              isFavorite: false,
              createdAt: f.createdAt.toISOString(),
            };
          });

        const fromDoctor = filtered.filter(
          (f) => f.source === "professor" || f.uploaderRole === "professor"
        );
        const summariesAndSheets = filtered.filter(
          (f) =>
            f.source !== "professor" &&
            f.uploaderRole !== "professor" &&
            f.fileType === "summary"
        );
        const examsMap = new Map<number, any[]>();
        for (const ex of filtered.filter(
          (f) => f.fileType === "exam_mid" || f.fileType === "exam_final"
        )) {
          const list = examsMap.get(ex.year) ?? [];
          list.push(ex);
          examsMap.set(ex.year, list);
        }
        const examsByYear = Array.from(examsMap.entries())
          .sort((a, b) => b[0] - a[0])
          .map(([year, items]) => ({ year, items }));
        const curriculum = filtered.filter((f) => f.fileType === "curriculum");

        return {
          subject: { ...subject, isEnrolled },
          availableYears,
          availableDoctors,
          progress: {
            totalCount,
            reviewedCount,
            progressPercent:
              totalCount > 0
                ? Math.round((reviewedCount / totalCount) * 100)
                : 0,
          },
          fromDoctor,
          summariesAndSheets,
          examsByYear,
          curriculum,
        };
      }
    ),
  };
});

import {
  doesFileMatchSubject,
  formatFileSizeAr,
  getBookCoverCssVars,
  resolveSubjectMetadata,
  sanitizeInternalRedirectPath,
} from "../../shared/libraryCatalog";
import {
  applyPendingMigrations,
  discoverOrderedMigrations,
  resolveAndAuthorizeMigrationTarget,
} from "../../scripts/apply-migrations.mjs";
import { appRouter } from "../routers";
import { generateToken } from "../auth";

function makeCtx(token?: string, ip = "10.93.0.1") {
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

describe("Phase 3: Student Library (`مكتبتي`), Subject Tabs, Views/Reviews Progress & Data-Saver", () => {
  beforeEach(() => {
    mockStudents.clear();
    mockFiles.clear();
    mockStudentCourses.clear();
    mockUserCourses.clear();
    mockFileViews.clear();
    mockFileReviews.clear();

    // Student 101 in College 1
    mockStudents.set(101, {
      id: 101,
      collegeId: 1,
      studentID: "20250101",
      fullName: "طالب تقنية المعلومات",
      role: "student",
      registrationStatus: "approved",
      verificationStatus: "VERIFIED",
      isApproved: true,
      onboardingCompleted: false,
      dataSaverEnabled: false,
      deletedAt: null,
    });

    // Professor 301 in College 1 (must be blocked from student library!)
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
      deletedAt: null,
    });

    // Files in ITSE303 (نظم تشغيل) — College 1
    mockFiles.set(801, {
      id: 801,
      collegeId: 1,
      fileName: "lecture-video-1",
      title: "المحاضرة المرئية الأولى — إدارة الذاكرة",
      fileType: "summary",
      subject: "ITSE303 - نظم تشغيل",
      courseCode: "ITSE303",
      doctorName: "منصور الغرياني",
      year: 2025,
      fileSize: 0,
      fileUrl: "",
      mimeType: "video/youtube",
      visibility: "public",
      source: "professor",
      uploaderRole: "professor",
      kind: "video",
      youtubeId: "dQw4w9WgXcQ",
      professorNote: "شاهدوا الدقائق العشر الأولى بتركيز",
      professorNoteVersion: 1,
      uploadedByStudentID: 301,
      isApproved: true,
      status: "approved",
      views: 10,
      downloads: 5,
      deletedAt: null,
      createdAt: new Date(),
    });

    mockFiles.set(802, {
      id: 802,
      collegeId: 1,
      fileName: "os-sheet-student.pdf",
      title: "ملخص خوارزميات الجدولة",
      fileType: "summary",
      subject: "نظم تشغيل",
      courseCode: null,
      doctorName: "منصور الغرياني",
      year: 2025,
      fileSize: 2 * 1024 * 1024, // 2 MB
      fileUrl: "https://example.invalid/os-sheet.pdf",
      mimeType: "application/pdf",
      visibility: "public",
      source: "student",
      uploaderRole: "student",
      kind: "file",
      youtubeId: null,
      professorNote: null,
      professorNoteVersion: 0,
      uploadedByStudentID: 101,
      isApproved: true,
      status: "approved",
      views: 4,
      downloads: 2,
      deletedAt: null,
      createdAt: new Date(),
    });

    mockFiles.set(803, {
      id: 803,
      collegeId: 1,
      fileName: "os-mid-2023.pdf",
      title: "امتحان نصفي 2023",
      fileType: "exam_mid",
      subject: "ITSE303 - نظم تشغيل",
      courseCode: "ITSE303",
      doctorName: "وليد التواري",
      year: 2023,
      fileSize: 512 * 1024,
      fileUrl: "https://example.invalid/os-mid-2023.pdf",
      mimeType: "application/pdf",
      visibility: "public",
      source: "student",
      uploaderRole: "student",
      kind: "file",
      youtubeId: null,
      professorNote: null,
      professorNoteVersion: 0,
      uploadedByStudentID: 101,
      isApproved: true,
      status: "approved",
      views: 9,
      downloads: 6,
      deletedAt: null,
      createdAt: new Date(),
    });

    mockFiles.set(804, {
      id: 804,
      collegeId: 1,
      fileName: "os-final-2025.pdf",
      title: "امتحان نهائي 2025",
      fileType: "exam_final",
      subject: "ITSE303",
      courseCode: "ITSE303",
      doctorName: "منصور الغرياني",
      year: 2025,
      fileSize: 1536 * 1024,
      fileUrl: "https://example.invalid/os-final-2025.pdf",
      mimeType: "application/pdf",
      visibility: "public",
      source: "student",
      uploaderRole: "student",
      kind: "file",
      youtubeId: null,
      professorNote: null,
      professorNoteVersion: 0,
      uploadedByStudentID: 101,
      isApproved: true,
      status: "approved",
      views: 15,
      downloads: 11,
      deletedAt: null,
      createdAt: new Date(),
    });

    mockFiles.set(805, {
      id: 805,
      collegeId: 1,
      fileName: "os-syllabus.pdf",
      title: "مفردات مقرر نظم التشغيل",
      fileType: "curriculum",
      subject: "ITSE303 - نظم تشغيل",
      courseCode: "ITSE303",
      doctorName: "منصور الغرياني",
      year: 2025,
      fileSize: 300 * 1024,
      fileUrl: "https://example.invalid/os-syllabus.pdf",
      mimeType: "application/pdf",
      visibility: "public",
      source: "student",
      uploaderRole: "student",
      kind: "file",
      youtubeId: null,
      professorNote: null,
      professorNoteVersion: 0,
      uploadedByStudentID: 101,
      isApproved: true,
      status: "approved",
      views: 7,
      downloads: 3,
      deletedAt: null,
      createdAt: new Date(),
    });

    // Cross-college file in College 2 (same course code ITSE303 — MUST NEVER leak into College 1!)
    mockFiles.set(899, {
      id: 899,
      collegeId: 2,
      fileName: "college2-secret.pdf",
      title: "ملف كلية أخرى",
      fileType: "summary",
      subject: "ITSE303 - نظم تشغيل",
      courseCode: "ITSE303",
      doctorName: "دكتور كلية ثانية",
      year: 2025,
      fileSize: 900 * 1024,
      fileUrl: "https://example.invalid/col2.pdf",
      mimeType: "application/pdf",
      visibility: "public",
      source: "student",
      uploaderRole: "student",
      kind: "file",
      youtubeId: null,
      professorNote: null,
      professorNoteVersion: 0,
      uploadedByStudentID: 999,
      isApproved: true,
      status: "approved",
      views: 1,
      downloads: 1,
      deletedAt: null,
      createdAt: new Date(),
    });
  });

  it("1) يعيد استخدام studentCourses وuserCourses معاً، ويفرض حد 6 مواد، ويدعم الحالة الفارغة، ويمنع الأستاذ من كل مسارات library.*", async () => {
    const profToken = generateToken("dr.mansour", 301, "professor", "1h");
    const profCaller = appRouter.createCaller(makeCtx(profToken));

    // Professor strictly blocked from ALL Phase 3 student library endpoints
    await expect(profCaller.library.getOverview()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      profCaller.library.getSubjectContent({ subjectId: "ITSE303" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      profCaller.library.recordFileView({ fileId: 802 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      profCaller.library.toggleFileReviewed({ fileId: 802 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      profCaller.library.updateMySubjects({ subjects: ["ITSE303 - نظم تشغيل"] })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Student starts with 0 selected subjects -> Empty state
    const stuToken = generateToken("20250101", 101, "student", "1h");
    const stuCaller = appRouter.createCaller(makeCtx(stuToken));

    const emptyOverview = await stuCaller.library.getOverview();
    expect(emptyOverview.subjects).toEqual([]);
    expect(emptyOverview.lastViewedFile).toBeNull();

    // Exceeding 6 subjects MUST fail Zod validation
    await expect(
      stuCaller.library.updateMySubjects({
        subjects: [
          "ITGS111 - مقدمة في تقنية المعلومات",
          "ITGS112 - الحلول التقنية",
          "ITMM111 - رياضة 1",
          "ITPH111 - فيزياء",
          "ITAR111 - لغة عربية 1",
          "ITEL111 - لغة انجليزية 1",
          "ITSE303 - نظم تشغيل",
        ],
      })
    ).rejects.toThrow();

    // Selecting 2 subjects populates BOTH `studentCourses` and `userCourses`
    const saved = await stuCaller.library.updateMySubjects({
      subjects: ["ITSE303 - نظم تشغيل", "ITGS111"],
    });
    expect(saved.count).toBe(2);
    expect(mockStudentCourses.get(101)?.length).toBe(2);
    expect(mockUserCourses.get(101)?.length).toBe(2);
    expect(mockUserCourses.get(101)?.[0]).toMatchObject({
      courseCode: "ITSE303",
      courseName: "نظم تشغيل",
    });
  });

  it("2) يتتبّع نقطة «جديد» و«تابع من حيث توقفت» (file_views) وشريط التقدّم «راجعتها» (file_reviews) ووضع توفير البيانات", async () => {
    const stuToken = generateToken("20250101", 101, "student", "1h");
    const stuCaller = appRouter.createCaller(makeCtx(stuToken));

    await stuCaller.library.updateMySubjects({
      subjects: ["ITSE303 - نظم تشغيل"],
    });

    // Initially all 5 College-1 files in ITSE303 are unopened & unreviewed (College 2 file 899 is excluded!)
    const ov1 = await stuCaller.library.getOverview();
    expect(ov1.subjects.length).toBe(1);
    expect(ov1.subjects[0]).toMatchObject({
      code: "ITSE303",
      totalFilesCount: 5,
      unopenedCount: 5,
      hasNew: true,
      reviewedCount: 0,
      progressPercent: 0,
    });

    // Student opens file 802 -> `lastViewedFile` updates & unopened drops to 4
    await stuCaller.library.recordFileView({ fileId: 802 });
    const ov2 = await stuCaller.library.getOverview();
    expect(ov2.lastViewedFile?.id).toBe(802);
    expect(ov2.lastViewedFile?.fileSize).toBe(2 * 1024 * 1024);
    expect(ov2.subjects[0].unopenedCount).toBe(4);
    expect(ov2.subjects[0].hasNew).toBe(true);

    // Opening remaining 4 files clears `hasNew` (`false`)!
    for (const fid of [801, 803, 804, 805]) {
      await stuCaller.library.recordFileView({ fileId: fid });
    }
    const ov3 = await stuCaller.library.getOverview();
    expect(ov3.subjects[0].unopenedCount).toBe(0);
    expect(ov3.subjects[0].hasNew).toBe(false);
    expect(ov3.lastViewedFile?.id).toBe(805);

    // Cross-college file 899 MUST be rejected on recordFileView & toggleFileReviewed
    await expect(
      stuCaller.library.recordFileView({ fileId: 899 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      stuCaller.library.toggleFileReviewed({ fileId: 899 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Student marks 2 of 5 files as reviewed -> progressPercent = 40%
    await stuCaller.library.toggleFileReviewed({ fileId: 801 });
    await stuCaller.library.toggleFileReviewed({ fileId: 802 });
    const ov4 = await stuCaller.library.getOverview();
    expect(ov4.subjects[0].reviewedCount).toBe(2);
    expect(ov4.subjects[0].progressPercent).toBe(40);

    // Un-marking file 802 -> progressPercent = 20%
    const unrev = await stuCaller.library.toggleFileReviewed({ fileId: 802 });
    expect(unrev.isReviewed).toBe(false);
    const ov5 = await stuCaller.library.getOverview();
    expect(ov5.subjects[0].progressPercent).toBe(20);

    // Data-Saver toggle persists
    await stuCaller.library.setDataSaver({ enabled: true });
    const ov6 = await stuCaller.library.getOverview();
    expect(ov6.dataSaverEnabled).toBe(true);
  });

  it("3) يصنّف صفحة المادة /subject/:id إلى التبويبات الأربعة ويرتّب الامتحانات حسب السنة تنازلياً ويفحص متغيرات ألوان الكتب والروابط الآمنة", async () => {
    const stuToken = generateToken("20250101", 101, "student", "1h");
    const stuCaller = appRouter.createCaller(makeCtx(stuToken));

    const content = await stuCaller.library.getSubjectContent({
      subjectId: "ITSE303",
    });

    // Tab 1: من الدكتور -> file 801 with `د. منصور الغرياني` badge & note
    expect(content.fromDoctor.length).toBe(1);
    expect(content.fromDoctor[0].id).toBe(801);
    expect(content.fromDoctor[0].doctorDisplayBadge).toBe("د. منصور الغرياني");

    // Tab 2: ملخصات وشيتات -> student file 802 with NO uploader badge & fileSize preserved
    expect(content.summariesAndSheets.length).toBe(1);
    expect(content.summariesAndSheets[0].id).toBe(802);
    expect(content.summariesAndSheets[0].doctorDisplayBadge).toBeNull();
    expect(content.summariesAndSheets[0].uploadedBy).toBeNull();
    expect(content.summariesAndSheets[0].fileSize).toBe(2 * 1024 * 1024);

    // Tab 3: نصفي ونهائي -> grouped by year newest first (2025 before 2023!)
    expect(content.examsByYear.map((g: any) => g.year)).toEqual([2025, 2023]);
    expect(content.examsByYear[0].items[0].id).toBe(804);
    expect(content.examsByYear[1].items[0].id).toBe(803);

    // Tab 4: المنهج -> file 805
    expect(content.curriculum.length).toBe(1);
    expect(content.curriculum[0].id).toBe(805);

    // Lightweight filter by year = 2023 returns ONLY 2023 exam while keeping availableYears = [2025, 2023]
    const filtered2023 = await stuCaller.library.getSubjectContent({
      subjectId: "ITSE303",
      year: 2023,
    });
    expect(filtered2023.availableYears).toEqual([2025, 2023]);
    expect(filtered2023.examsByYear.map((g: any) => g.year)).toEqual([2023]);
    expect(filtered2023.fromDoctor.length).toBe(0);

    // Theme variables helper uses ONLY `var(--book-*)` CSS variables (zero hardcoded hex)
    const vars = getBookCoverCssVars("ITSE303");
    expect(vars.coverBg).toMatch(/^var\(--book-cover-[1-6]\)$/);
    expect(vars.spineBg).toMatch(/^var\(--book-spine-[1-6]\)$/);
    expect(vars.accentColor).toMatch(/^var\(--book-accent-[1-6]\)$/);
    expect(doesFileMatchSubject({ subject: "نظم تشغيل" }, resolveSubjectMetadata("ITSE303"))).toBe(true);
    expect(formatFileSizeAr(2 * 1024 * 1024, "file")).toBe("2.00 MB");
    expect(formatFileSizeAr(0, "video")).toBe("فيديو مدمج");

    // Post-login redirect sanitizer preserves ONLY relative internal paths & blocks ALL Open Redirects
    expect(sanitizeInternalRedirectPath("/subject/ITSE303?file=802#top")).toBe(
      "/subject/ITSE303?file=802#top"
    );
    expect(sanitizeInternalRedirectPath("/files?file=802-os")).toBe(
      "/files?file=802-os"
    );
    expect(sanitizeInternalRedirectPath("https://evil.example/phish")).toBe(
      "/library"
    );
    expect(sanitizeInternalRedirectPath("http://127.0.0.1:4000/files")).toBe(
      "/library"
    );
    expect(sanitizeInternalRedirectPath("javascript:alert(1)")).toBe("/library");
    expect(sanitizeInternalRedirectPath("data:text/html,<script>1</script>")).toBe(
      "/library"
    );
    expect(sanitizeInternalRedirectPath("//evil.example")).toBe("/library");
    expect(sanitizeInternalRedirectPath("///evil.example")).toBe("/library");
    expect(sanitizeInternalRedirectPath("/\\evil.example")).toBe("/library");
    expect(sanitizeInternalRedirectPath("/subject\\evil")).toBe("/library");
    expect(sanitizeInternalRedirectPath("/subject/\tevil")).toBe("/library");
    expect(sanitizeInternalRedirectPath("/subject/../admin")).toBe("/library");
    expect(sanitizeInternalRedirectPath("/%2fevil.example")).toBe("/library");
    expect(sanitizeInternalRedirectPath("/%5cevil.example")).toBe("/library");
    expect(sanitizeInternalRedirectPath("evil.example/files")).toBe("/library");
    expect(sanitizeInternalRedirectPath("/login")).toBe("/library");
    expect(sanitizeInternalRedirectPath("/login/callback")).toBe("/library");
  });

  it("4) يرتّب أداة الترحيل 0010 ثم 0012..0018 مع تجاهل 0011، ويحمي الإنتاج من التشغيل بلا تأكيد، ويتوقف عند أول خطأ", async () => {
    const discovered = discoverOrderedMigrations();
    expect(discovered.skippedOptional).toEqual([
      "0011_multi_college_contract_optional.sql",
    ]);
    expect(discovered.runnable.map((m: any) => m.name)).toEqual([
      "0010_multi_college_expand.sql",
      "0012_announcement_presentation.sql",
      "0013_announcement_image.sql",
      "0014_deletion_source_and_file_reports.sql",
      "0015_phase0_settings_and_takedowns.sql",
      "0016_phase1_audit_trusted_reports.sql",
      "0017_phase2_professor_portal.sql",
      "0018_phase3_student_library.sql",
      "0019_invite_codes_hidden_at.sql",
      "0020_system_archive_uploader.sql",
      "0021_launch_terms_support.sql",
    ]);

    // Production guard blocks running on DATABASE_URL without --confirm-production (and never leaks password!)
    let guardErr = "";
    try {
      resolveAndAuthorizeMigrationTarget({
        env: {
          DATABASE_URL:
            "mysql://u:SuperSecret99@gateway01.prod.aws.tidbcloud.com:4000/test",
        },
        dryRun: false,
        confirmProduction: false,
      });
    } catch (e: any) {
      guardErr = e.message;
    }
    expect(guardErr).toMatch(/Production protection guard/i);
    expect(guardErr).not.toContain("SuperSecret99");

    // Dry-run is allowed without --confirm-production
    const dryTarget = resolveAndAuthorizeMigrationTarget({
      env: {
        DATABASE_URL:
          "mysql://u:SuperSecret99@gateway01.prod.aws.tidbcloud.com:4000/test",
      },
      dryRun: true,
      confirmProduction: false,
    });
    expect(dryTarget.mode).toBe("production");

    // Explicit --confirm-production authorizes execution
    const confirmedTarget = resolveAndAuthorizeMigrationTarget({
      env: {
        DATABASE_URL:
          "mysql://u:SuperSecret99@gateway01.prod.aws.tidbcloud.com:4000/test",
      },
      dryRun: false,
      confirmProduction: true,
    });
    expect(confirmedTarget.mode).toBe("production");

    // Staging guard rejects matching production DATABASE_URL
    expect(() =>
      resolveAndAuthorizeMigrationTarget({
        env: {
          DATABASE_URL: "mysql://u:p@host:4000/gita_db",
          STAGING_DATABASE_URL: "mysql://u:p@host:4000/gita_db",
        },
        staging: true,
      })
    ).toThrow(/same database as production/i);

    // Stop-on-first-error verification
    const executedSql: string[] = [];
    const recordedMigrations: string[] = [];
    const fakeConn = {
      async query(sqlStr: string, params?: any[]) {
        if (sqlStr.includes("SELECT `name`, `sha256` FROM `_gita_migrations`")) {
          return [recordedMigrations.map((name) => ({ name }))];
        }
        if (sqlStr.startsWith("INSERT INTO `_gita_migrations`")) {
          recordedMigrations.push(params![0]);
          return [{ affectedRows: 1 }];
        }
        if (sqlStr.includes("CREATE TABLE IF NOT EXISTS `_gita_migrations`")) {
          return [{}];
        }
        executedSql.push(sqlStr.trim());
        if (sqlStr.includes("BROKEN_SQL")) {
          throw new Error("Syntax error near BROKEN_SQL");
        }
        return [{}];
      },
    };

    let caughtFailure: any = null;
    try {
      await applyPendingMigrations({
        connection: fakeConn,
        logger: { log: () => {} },
        migrationsList: [
          { name: "0010_first.sql", sql: "SELECT 1;", sha256: "a".repeat(64) },
          {
            name: "0012_second_broken.sql",
            sql: "SELECT 2; BROKEN_SQL;",
            sha256: "b".repeat(64),
          },
          {
            name: "0013_third_must_not_run.sql",
            sql: "SELECT 3;",
            sha256: "c".repeat(64),
          },
        ],
      });
    } catch (err) {
      caughtFailure = err;
    }

    expect(caughtFailure).not.toBeNull();
    expect(caughtFailure.failedMigration).toBe("0012_second_broken.sql");
    expect(caughtFailure.failedStatementIndex).toBe(2);
    expect(recordedMigrations).toEqual(["0010_first.sql"]);
    expect(executedSql).not.toContain("SELECT 3");
  });
});
