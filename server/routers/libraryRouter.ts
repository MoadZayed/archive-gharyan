import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router } from "../_core/trpc";
import {
  studentProcedure,
  assertNotProfessorRole,
  evaluateFileAccess,
} from "../_core/procedures";
import {
  getAcademicFileById,
  getStudentLibraryOverviewFromDb,
  getSubjectLibraryContentFromDb,
  incrementFileViews,
  recordStudentFileViewInDb,
  setStudentDataSaverInDb,
  syncStudentSelectedCoursesInDb,
  toggleStudentFileReviewedInDb,
} from "../db";
import { DEFAULT_COLLEGE_ID } from "../../drizzle/schema";
import { MAX_STUDENT_SELECTED_COURSES } from "../../shared/libraryCatalog";

/**
 * Phase 3 Student Library Router (`library.*`):
 * - Strictly blocked for `professor` accounts via `assertNotProfessorRole` (preserving one-way isolation).
 * - Scoped by `ctx.student.collegeId` on every query and mutation.
 * - Reuses `studentCourses` + `userCourses` (no duplicate course tables).
 */
const libraryStudentProcedure = studentProcedure.use(async ({ ctx, next }) => {
  assertNotProfessorRole(ctx.student);
  return next();
});

export const libraryRouter = router({
  getOverview: libraryStudentProcedure.query(async ({ ctx }) => {
    const userId = ctx.student.studentDbId;
    if (typeof userId !== "number" || userId <= 0) {
      return {
        subjects: [],
        lastViewedFile: null,
        dataSaverEnabled: false,
      };
    }
    return await getStudentLibraryOverviewFromDb(
      userId,
      ctx.student.collegeId ?? DEFAULT_COLLEGE_ID
    );
  }),

  getSubjectContent: libraryStudentProcedure
    .input(
      z.object({
        subjectId: z.string().trim().min(1).max(255),
        year: z.number().int().min(1990).max(2200).optional(),
        doctorName: z.string().trim().max(255).optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const userId =
        typeof ctx.student.studentDbId === "number" && ctx.student.studentDbId > 0
          ? ctx.student.studentDbId
          : 0;
      return await getSubjectLibraryContentFromDb(
        userId,
        ctx.student.collegeId ?? DEFAULT_COLLEGE_ID,
        input.subjectId,
        {
          year: input.year,
          doctorName: input.doctorName || undefined,
        }
      );
    }),

  recordFileView: libraryStudentProcedure
    .input(z.object({ fileId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.student.studentDbId;
      if (typeof userId !== "number" || userId <= 0) {
        return { success: true, isFirstOpen: false };
      }

      const file = await getAcademicFileById(input.fileId);
      if (!file || file.deletedAt) {
        throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
      }
      const access = evaluateFileAccess(file, ctx.student);
      if (!access.allowed) {
        throw new TRPCError({ code: access.code, message: access.message });
      }

      const res = await recordStudentFileViewInDb(
        userId,
        input.fileId,
        ctx.student.collegeId ?? DEFAULT_COLLEGE_ID
      );
      if (res.isFirstOpen) {
        await incrementFileViews(input.fileId);
      }
      return { success: true, isFirstOpen: res.isFirstOpen };
    }),

  toggleFileReviewed: libraryStudentProcedure
    .input(
      z.object({
        fileId: z.number().int().positive(),
        reviewed: z.boolean().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.student.studentDbId;
      if (typeof userId !== "number" || userId <= 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "لا يمكن تسجيل المراجعة لحساب الإدارة",
        });
      }

      const file = await getAcademicFileById(input.fileId);
      if (!file || file.deletedAt) {
        throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
      }
      const access = evaluateFileAccess(file, ctx.student);
      if (!access.allowed) {
        throw new TRPCError({ code: access.code, message: access.message });
      }

      const res = await toggleStudentFileReviewedInDb(
        userId,
        input.fileId,
        ctx.student.collegeId ?? DEFAULT_COLLEGE_ID,
        input.reviewed
      );
      return { success: true, isReviewed: res.isReviewed };
    }),

  updateMySubjects: libraryStudentProcedure
    .input(
      z.object({
        subjects: z
          .array(z.string().trim().min(1).max(255))
          .max(
            MAX_STUDENT_SELECTED_COURSES,
            `لا يمكنك اختيار أكثر من ${MAX_STUDENT_SELECTED_COURSES} مواد`
          ),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.student.studentDbId;
      if (typeof userId !== "number" || userId <= 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "تعديل المواد مخصص لحسابات الطلاب",
        });
      }

      const normalizedLower = input.subjects.map((s) =>
        s.trim().toLocaleLowerCase("ar")
      );
      if (new Set(normalizedLower).size !== normalizedLower.length) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "لا يمكن اختيار المادة نفسها أكثر من مرة",
        });
      }

      const updated = await syncStudentSelectedCoursesInDb(
        userId,
        ctx.student.collegeId ?? DEFAULT_COLLEGE_ID,
        input.subjects
      );

      return {
        success: true,
        subjects: updated.map((c) => c.canonicalLabel),
        count: updated.length,
      };
    }),

  setDataSaver: libraryStudentProcedure
    .input(z.object({ enabled: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.student.studentDbId;
      if (typeof userId !== "number" || userId <= 0) {
        return { success: true, dataSaverEnabled: input.enabled };
      }
      const saved = await setStudentDataSaverInDb(userId, input.enabled);
      return { success: true, dataSaverEnabled: saved };
    }),
});
