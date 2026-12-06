import { router } from "../_core/trpc";
import { studentProcedure, evaluateFileRestorePolicy } from "../_core/procedures";
import { getDb, deleteAcademicFile, restoreAcademicFile } from "../db";

const professorProcedure = studentProcedure.use(async ({ ctx, next }) => {
  if (ctx.student.role !== 'professor') {
    throw new TRPCError({ code: "FORBIDDEN", message: "غير مسموح" });
  }
  return next();
});
import { z } from "zod";
import { students, academicFiles } from "../../drizzle/schema";
import { eq, and, isNull } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { PROFESSORS } from "../../client/src/constants/academicData";
import { permanentlyDeleteAcademicFile } from "../_core/fileStorageCleanup";
import { serverCache } from "../cache";

export const professorRouter = router({
  completeOnboarding: professorProcedure
    .input(z.object({
      professorName: z.string(),
      subjects: z.array(z.string()).min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      // 1. Verify Name
      if (!PROFESSORS.includes(input.professorName)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "الاسم المختار غير موجود في قائمة الأساتذة" });
      }

      await ctx.db.update(students)
        .set({
          professorName: input.professorName,
          professorSubjects: JSON.stringify(input.subjects),
          professorOnboardingCompleted: true
        })
        .where(eq(students.id, ctx.student.studentDbId));

      return { success: true };
    }),

  me: professorProcedure
    .query(async ({ ctx }) => {
      const student = await ctx.db.query.students.findFirst({
        where: eq(students.id, ctx.student.studentDbId),
      });

      if (!student) throw new TRPCError({ code: "NOT_FOUND" });

      let subjects: string[] = [];
      try {
        if (student.professorSubjects) {
          subjects = JSON.parse(student.professorSubjects);
        }
      } catch (e) {}

      return {
        id: student.id,
        professorName: student.professorName,
        professorSubjects: subjects,
        onboardingCompleted: student.professorOnboardingCompleted,
        fullName: student.fullName,
      };
    }),

  myFiles: professorProcedure
    .input(z.object({
      subject: z.string().optional()
    }).optional())
    .query(async ({ ctx, input }) => {
      let conditions = and(
        eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId),
        eq(academicFiles.source, 'professor')
      );

      if (input?.subject && input.subject !== 'all') {
        conditions = and(conditions, eq(academicFiles.subject, input.subject));
      }

      const files = await ctx.db.query.academicFiles.findMany({
        where: conditions,
        orderBy: (academicFiles, { desc }) => [desc(academicFiles.createdAt)],
      });

      return files;
    }),

  getStats: professorProcedure
    .query(async ({ ctx }) => {
      const db = ctx.db ?? (await getDb());
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const files = await db.select({ status: academicFiles.status })
        .from(academicFiles)
        .where(and(
          eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId),
          eq(academicFiles.source, 'professor'),
          isNull(academicFiles.deletedAt)
        ));

      const total = files.length;
      const pending = files.filter(f => f.status === 'pending').length;
      const approved = files.filter(f => f.status === 'approved').length;
      const rejected = files.filter(f => f.status === 'rejected').length;

      return { total, pending, approved, rejected };
    }),

  deleteMyFile: professorProcedure
    .input(z.object({ fileId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = ctx.db ?? (await getDb());
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const file = await db.query.academicFiles.findFirst({
        where: and(
          eq(academicFiles.id, input.fileId),
          eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId),
          eq(academicFiles.source, 'professor')
        )
      });

      if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });

      // Never allow overwriting admin/moderator/legacy soft-delete provenance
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
        deletedBy: ctx.student.studentDbId,
        deletedByRole: "professor",
      });
      serverCache.clear();

      return { success: true };
    }),

  restoreMyFile: professorProcedure
    .input(z.object({ fileId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = ctx.db ?? (await getDb());
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const file = await db.query.academicFiles.findFirst({
        where: and(
          eq(academicFiles.id, input.fileId),
          eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId),
          eq(academicFiles.source, 'professor')
        )
      });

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
      const db = ctx.db ?? (await getDb());
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const file = await db.query.academicFiles.findFirst({
        where: and(
          eq(academicFiles.id, input.fileId),
          eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId),
          eq(academicFiles.source, 'professor')
        )
      });

      if (!file) return { success: true, alreadyDeleted: true };

      const result = await permanentlyDeleteAcademicFile(db, input.fileId);
      if (!result.success) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: result.error || "تعذّر حذف الملف نهائياً من التخزين، يرجى المحاولة مرة أخرى.",
        });
      }

      return { success: true, alreadyDeleted: Boolean(result.alreadyDeleted) };
    }),
});
