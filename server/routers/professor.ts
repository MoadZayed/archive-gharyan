import { router } from "../_core/trpc";
import { studentProcedure } from "../_core/procedures";

const professorProcedure = studentProcedure.use(async ({ ctx, next }) => {
  if (ctx.student.role !== 'professor') {
    throw new TRPCError({ code: "FORBIDDEN", message: "غير مسموح" });
  }
  return next();
});
import { z } from "zod";
import { students, academicFiles } from "../../drizzle/schema";
import { eq, and } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { PROFESSORS } from "../../client/src/constants/academicData";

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
      const files = await ctx.db.query.academicFiles.findMany({
        where: and(
          eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId),
          eq(academicFiles.source, 'professor')
        )
      });

      const total = files.length;
      const pending = files.filter(f => f.status === 'pending').length;
      const approved = files.filter(f => f.status === 'approved').length;
      const rejected = files.filter(f => f.status === 'rejected').length;

      return { total, pending, approved, rejected };
    }),

  deleteMyFile: professorProcedure
    .input(z.object({ fileId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const file = await ctx.db.query.academicFiles.findFirst({
        where: and(
          eq(academicFiles.id, input.fileId),
          eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId),
          eq(academicFiles.source, 'professor')
        )
      });

      if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });

      // Soft delete using status (or deletedAt if we use deletedAt)
      await ctx.db.update(academicFiles)
        .set({ deletedAt: new Date(), status: 'rejected' }) // marking rejected or handled by admin
        .where(eq(academicFiles.id, input.fileId));

      return { success: true };
    })
});
