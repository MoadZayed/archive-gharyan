import { z } from "zod";
import { router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { reviews, academicFiles, students } from "../../drizzle/schema";
import { eq, desc, and } from "drizzle-orm";
import { studentProcedure, verifiedProcedure, evaluateFileAccess, assertNotProfessorRole } from "../_core/procedures";

const nonProfStudentProcedure = studentProcedure.use(async ({ ctx, next }) => {
  assertNotProfessorRole(ctx.student);
  return next();
});

export const reviewsRouter = router({
  create: verifiedProcedure
    .input(z.object({ fileId: z.number(), rating: z.number().min(1).max(5), comment: z.string().optional() }))
    .mutation(async ({ input, ctx }) => {
      assertNotProfessorRole(ctx.student);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [file] = await db.select().from(academicFiles).where(eq(academicFiles.id, input.fileId));
      if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
      const access = evaluateFileAccess(file, ctx.student);
      if (!access.allowed) {
        throw new TRPCError({ code: access.code, message: access.message });
      }

      // Check if user already reviewed
      const [existing] = await db.select().from(reviews).where(
        and(eq(reviews.fileId, input.fileId), eq(reviews.studentId, ctx.student.studentDbId as number))
      );
      if (existing) throw new TRPCError({ code: "CONFLICT", message: "لقد قمت بتقييم هذا الملف مسبقاً" });

      await db.insert(reviews).values({
        fileId: input.fileId,
        studentId: ctx.student.studentDbId as number,
        rating: input.rating,
        comment: input.comment,
      });

      return { success: true };
    }),

  delete: nonProfStudentProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [rev] = await db.select().from(reviews).where(eq(reviews.id, input.id));
      if (!rev) throw new TRPCError({ code: "NOT_FOUND" });

      if (rev.studentId !== ctx.student.studentDbId && !ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      await db.delete(reviews).where(eq(reviews.id, input.id));
      return { success: true };
    }),

  listByFile: nonProfStudentProcedure
    .input(z.object({ fileId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [file] = await db.select().from(academicFiles).where(eq(academicFiles.id, input.fileId));
      if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
      const access = evaluateFileAccess(file, ctx.student);
      if (!access.allowed) {
        throw new TRPCError({ code: access.code, message: access.message });
      }

      const revs = await db.select({
        id: reviews.id,
        rating: reviews.rating,
        comment: reviews.comment,
        createdAt: reviews.createdAt,
        student: {
          id: students.id,
          fullName: students.fullName,
          avatarUrl: students.avatarUrl,
        }
      })
      .from(reviews)
      .innerJoin(students, eq(reviews.studentId, students.id))
      .where(eq(reviews.fileId, input.fileId))
      .orderBy(desc(reviews.createdAt));

      // Calculate average
      const avg = revs.length > 0 ? revs.reduce((acc, r) => acc + r.rating, 0) / revs.length : 0;

      return { reviews: revs, averageRating: avg, totalReviews: revs.length };
    }),
});
