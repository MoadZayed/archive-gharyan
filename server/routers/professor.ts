import crypto from "node:crypto";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { eq, and } from "drizzle-orm";
import { router } from "../_core/trpc";
import { studentProcedure, evaluateFileRestorePolicy } from "../_core/procedures";
import { enforceProfessorHourlyPublishLimit } from "../_core/authRateLimit";
import {
  getDb,
  createAcademicFile,
  deleteAcademicFile,
  restoreAcademicFile,
  getAssignedSubjectsForProfessor,
  syncProfessorSubjectsInDb,
  getProfessorOwnContentWithStats,
  notifyProfessorNoteUpdated,
  recordAuditLog,
  getAppSettingsForCollege,
} from "../db";
import {
  students,
  academicFiles,
  DEFAULT_COLLEGE_ID,
} from "../../drizzle/schema";
import { PROFESSORS } from "../../client/src/constants/academicData";
import { permanentlyDeleteAcademicFile } from "../_core/fileStorageCleanup";
import { serverCache } from "../cache";
import { normalizePlainUserText } from "./phase0Router";
import {
  extractStrictYoutubeId,
  MAX_PROFESSOR_VIDEO_TITLE_LENGTH,
  validateProfessorNote,
} from "../../shared/professorPortal";
import { evaluateExamUploadPolicy, isExamFileType } from "../../shared/examPolicy";

const professorProcedure = studentProcedure.use(async ({ ctx, next }) => {
  if (ctx.student.role !== "professor") {
    throw new TRPCError({ code: "FORBIDDEN", message: "هذا المسار مخصص لحسابات الأساتذة فقط" });
  }
  return next();
});

export const professorRouter = router({
  completeOnboarding: professorProcedure
    .input(
      z.object({
        professorName: z.string().trim().min(2).max(150),
        subjects: z.array(z.string().trim().min(1).max(255)).min(1).max(30),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!PROFESSORS.includes(input.professorName)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "الاسم المختار غير موجود في قائمة الأساتذة",
        });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const collegeId = ctx.student.collegeId ?? DEFAULT_COLLEGE_ID;
      const preAssigned = await getAssignedSubjectsForProfessor(
        ctx.student.studentDbId as number,
        collegeId
      );

      // If Admin already assigned subjects to this professor, preserve Admin's assignment
      const finalSubjects =
        preAssigned.length > 0
          ? preAssigned
          : await syncProfessorSubjectsInDb(
              ctx.student.studentDbId as number,
              collegeId,
              input.subjects
            );

      await db
        .update(students)
        .set({
          professorName: input.professorName,
          professorSubjects: JSON.stringify(finalSubjects),
          professorOnboardingCompleted: true,
        })
        .where(eq(students.id, ctx.student.studentDbId as number));

      return { success: true, subjects: finalSubjects };
    }),

  me: professorProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const [student] = await db
      .select()
      .from(students)
      .where(eq(students.id, ctx.student.studentDbId as number))
      .limit(1);

    if (!student) throw new TRPCError({ code: "NOT_FOUND" });

    const subjects = await getAssignedSubjectsForProfessor(
      student.id,
      student.collegeId ?? DEFAULT_COLLEGE_ID
    );

    return {
      id: student.id,
      professorName: student.professorName,
      professorSubjects: subjects,
      onboardingCompleted: student.professorOnboardingCompleted,
      fullName: student.fullName,
    };
  }),

  myFiles: professorProcedure
    .input(
      z
        .object({
          subject: z.string().optional(),
        })
        .optional()
    )
    .query(async ({ ctx, input }) => {
      return await getProfessorOwnContentWithStats(
        ctx.student.studentDbId as number,
        ctx.student.collegeId ?? DEFAULT_COLLEGE_ID,
        input?.subject
      );
    }),

  getStats: professorProcedure.query(async ({ ctx }) => {
    const items = await getProfessorOwnContentWithStats(
      ctx.student.studentDbId as number,
      ctx.student.collegeId ?? DEFAULT_COLLEGE_ID
    );
    const activeItems = items.filter((f) => !f.deletedAt);
    const hiddenItems = items.filter((f) => Boolean(f.deletedAt));

    return {
      total: activeItems.length,
      approved: activeItems.filter((f) => f.status === "approved").length,
      pending: activeItems.filter((f) => f.status === "pending").length,
      rejected: activeItems.filter((f) => f.status === "rejected").length,
      hidden: hiddenItems.length,
      totalViews: activeItems.reduce((sum, f) => sum + (f.views || 0), 0),
      totalDownloads: activeItems.reduce((sum, f) => sum + (f.downloads || 0), 0),
      totalUniqueStudents: activeItems.reduce(
        (sum, f) => sum + (f.uniqueStudentsCount || 0),
        0
      ),
    };
  }),

  /**
   * Publishes a YouTube lecture video (`kind = "video"`):
   * - Validates host (`youtube.com` / `www.youtube.com` / `m.youtube.com` / `youtu.be`) & format (`watch` / `youtu.be` / `shorts` / `embed`)
   * - Stores ONLY the 11-char `youtubeId` (never the URL) and makes ZERO server HTTP calls to YouTube
   * - Enforces mandatory manual `title` (<= 120 chars), assigned subjects only, 20/hour rate limit, and plain-text `professorNote`
   * - Auto-approved immediately (`isApproved = true`, `status = "approved"`)
   */
  publishVideo: professorProcedure
    .input(
      z.object({
        title: z
          .string()
          .transform((v) => normalizePlainUserText(v, false))
          .pipe(
            z
              .string()
              .min(2, "يرجى كتابة عنوان الفيديو يدوياً")
              .max(MAX_PROFESSOR_VIDEO_TITLE_LENGTH, "عنوان الفيديو لا يتجاوز 120 حرفاً")
          ),
        youtubeUrl: z.string().trim().min(5).max(500),
        subject: z.string().trim().min(1).max(255),
        fileType: z.enum(["summary", "curriculum", "exam_mid", "exam_final"]).default("summary"),
        year: z.number().int().min(2000).max(2200),
        semester: z.string().trim().min(1).max(50),
        academicYear: z.string().trim().min(4).max(20),
        lectureNumber: z.number().int().positive().nullable().optional(),
        description: z.string().max(5000).optional(),
        professorNote: z.string().max(600).nullable().optional(),
        confirmPastExam: z.boolean().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const profId = ctx.student.studentDbId as number;
      const collegeId = ctx.student.collegeId ?? DEFAULT_COLLEGE_ID;

      const assignedSubjects = await getAssignedSubjectsForProfessor(profId, collegeId);
      if (!assignedSubjects.includes(input.subject)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "يمكنك النشر في موادك المعيَّنة لك فقط.",
        });
      }

      const youtubeId = extractStrictYoutubeId(input.youtubeUrl);
      if (!youtubeId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "رابط يوتيوب غير صالح. يُقبل فقط youtube.com أو youtu.be بصيغ watch أو shorts أو embed بمعرّف من 11 خانة.",
        });
      }

      if (isExamFileType(input.fileType)) {
        const examPolicy = await getAppSettingsForCollege(collegeId);
        const check = evaluateExamUploadPolicy({
          fileType: input.fileType,
          academicYear: input.academicYear,
          semester: input.semester,
          confirmPastExam: input.confirmPastExam,
          policy: examPolicy,
        });
        if (!check.allowed) {
          throw new TRPCError({ code: check.code, message: check.message });
        }
      }

      const noteCheck = validateProfessorNote(input.professorNote);
      if (!noteCheck.valid) {
        throw new TRPCError({ code: "BAD_REQUEST", message: noteCheck.message });
      }

      enforceProfessorHourlyPublishLimit(profId);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [profRow] = await db
        .select({ professorName: students.professorName, fullName: students.fullName })
        .from(students)
        .where(eq(students.id, profId))
        .limit(1);

      const doctorName = profRow?.professorName || profRow?.fullName || "أستاذ المادة";
      const courseCode = input.subject.includes(" - ")
        ? input.subject.split(" - ")[0].trim()
        : undefined;

      // Store ONLY `youtubeId` — never store the raw YouTube URL
      const syntheticKey = `youtube:${youtubeId}:${crypto.randomUUID().slice(0, 8)}`;

      await createAcademicFile({
        collegeId,
        fileName: input.title,
        title: input.title,
        fileType: input.fileType,
        subject: input.subject,
        courseCode,
        doctorName,
        year: input.year,
        semester: input.semester,
        academicYear: input.academicYear,
        lectureNumber: input.lectureNumber ?? null,
        description: input.description
          ? normalizePlainUserText(input.description, true)
          : undefined,
        uploadedByStudentID: profId,
        fileKey: syntheticKey,
        fileUrl: "",
        fileHash: null,
        fileSize: 0,
        mimeType: "video/youtube",
        visibility: "public",
        source: "professor",
        uploaderRole: "professor",
        kind: "video",
        youtubeId,
        professorNote: noteCheck.value,
        professorNoteVersion: noteCheck.value ? 1 : 0,
        isApproved: true,
        status: "approved",
        approvedAt: new Date(),
      } as any);

      serverCache.clear();
      return {
        success: true,
        youtubeId,
        professorNoteVersion: noteCheck.value ? 1 : 0,
      };
    }),

  /**
   * Adds, updates, or clears the plain-text Professor Note (`professorNote`) on an owned file or video.
   * Every non-empty addition or edit increments `professorNoteVersion` by +1 and triggers the Phase 5 hook.
   */
  updateNote: professorProcedure
    .input(
      z.object({
        fileId: z.number().int().positive(),
        professorNote: z.string().max(600).nullable(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const profId = ctx.student.studentDbId as number;
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [file] = await db
        .select()
        .from(academicFiles)
        .where(
          and(
            eq(academicFiles.id, input.fileId),
            eq(academicFiles.uploadedByStudentID, profId),
            eq(academicFiles.source, "professor")
          )
        )
        .limit(1);

      if (!file) {
        throw new TRPCError({ code: "NOT_FOUND", message: "العنصر غير موجود في منشوراتك" });
      }

      const noteCheck = validateProfessorNote(input.professorNote);
      if (!noteCheck.valid) {
        throw new TRPCError({ code: "BAD_REQUEST", message: noteCheck.message });
      }

      const currentNote = file.professorNote ?? null;
      const currentVersion = Number(file.professorNoteVersion ?? 0);

      if (noteCheck.value === currentNote) {
        return {
          success: true,
          professorNote: currentNote,
          professorNoteVersion: currentVersion,
          priorDownloadersCount: 0,
        };
      }

      const nextVersion = noteCheck.value ? currentVersion + 1 : currentVersion;

      await db
        .update(academicFiles)
        .set({
          professorNote: noteCheck.value,
          professorNoteVersion: nextVersion,
        })
        .where(eq(academicFiles.id, file.id));

      serverCache.clear();

      let notifiedIds: number[] = [];
      if (noteCheck.value) {
        const [profRow] = await db
          .select({ professorName: students.professorName, fullName: students.fullName })
          .from(students)
          .where(eq(students.id, profId))
          .limit(1);

        notifiedIds = await notifyProfessorNoteUpdated({
          fileId: file.id,
          collegeId: file.collegeId ?? DEFAULT_COLLEGE_ID,
          professorId: profId,
          professorName: profRow?.professorName || profRow?.fullName || "أستاذ المادة",
          fileName: file.title || file.fileName,
          subject: file.subject,
          version: nextVersion,
        });
      }

      return {
        success: true,
        professorNote: noteCheck.value,
        professorNoteVersion: nextVersion,
        priorDownloadersCount: notifiedIds.length,
      };
    }),

  deleteMyFile: professorProcedure
    .input(z.object({ fileId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [file] = await db
        .select()
        .from(academicFiles)
        .where(
          and(
            eq(academicFiles.id, input.fileId),
            eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId as number),
            eq(academicFiles.source, "professor")
          )
        )
        .limit(1);

      if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });

      if (file.deletedAt) {
        if (file.deletedByRole !== "professor") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "هذا الملف تم إخفاؤه من قبل الإدارة أو المشرفين ولا يمكن تعديل حالة إخفائه",
          });
        }
        return { success: true };
      }

      await deleteAcademicFile(input.fileId, {
        deletedBy: ctx.student.studentDbId as number,
        deletedByRole: "professor",
      });
      serverCache.clear();

      return { success: true };
    }),

  restoreMyFile: professorProcedure
    .input(z.object({ fileId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [file] = await db
        .select()
        .from(academicFiles)
        .where(
          and(
            eq(academicFiles.id, input.fileId),
            eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId as number),
            eq(academicFiles.source, "professor")
          )
        )
        .limit(1);

      if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });

      const policy = evaluateFileRestorePolicy(file, ctx.student);
      if (!policy.allowed) {
        throw new TRPCError({ code: policy.code, message: policy.message });
      }

      await restoreAcademicFile(input.fileId);
      serverCache.clear();

      return { success: true };
    }),

  hardDeleteMyFile: professorProcedure
    .input(z.object({ fileId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [file] = await db
        .select()
        .from(academicFiles)
        .where(
          and(
            eq(academicFiles.id, input.fileId),
            eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId as number),
            eq(academicFiles.source, "professor")
          )
        )
        .limit(1);

      if (!file) return { success: true, alreadyDeleted: true };

      if (file.kind === "video") {
        await db.delete(academicFiles).where(eq(academicFiles.id, file.id));
        await recordAuditLog({
          collegeId: file.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId as number,
          actorRole: "professor",
          action: "file.hard_delete",
          entityType: "file",
          entityId: file.id,
          meta: { fileName: file.fileName, kind: "video" },
        });
        serverCache.clear();
        return { success: true, alreadyDeleted: false };
      }

      const result = await permanentlyDeleteAcademicFile(db, input.fileId);
      if (!result.success) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: result.error || "تعذّر حذف الملف نهائياً من التخزين، يرجى المحاولة مرة أخرى.",
        });
      }

      serverCache.clear();
      return { success: true, alreadyDeleted: Boolean(result.alreadyDeleted) };
    }),
});
