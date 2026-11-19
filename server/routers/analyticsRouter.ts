import { z } from "zod";
import { router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { academicFiles, students, reviews, citations } from "../../drizzle/schema";
import { eq, sql } from "drizzle-orm";
import { studentProcedure } from "../_core/procedures";

export const analyticsRouter = router({
  getFileStats: studentProcedure
    .input(z.object({ fileId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [file] = await db.select({
        views: academicFiles.views,
        downloads: academicFiles.downloads,
        citationCount: academicFiles.citationCount,
      }).from(academicFiles).where(eq(academicFiles.id, input.fileId));

      if (!file) throw new TRPCError({ code: "NOT_FOUND" });

      const revs = await db.select({ rating: reviews.rating }).from(reviews).where(eq(reviews.fileId, input.fileId));
      const avg = revs.length > 0 ? revs.reduce((acc, r) => acc + r.rating, 0) / revs.length : 0;

      // For timeline, we would normally query a timeseries table, but we'll return mock/aggregated data for now
      const timeline = [
        { month: "Jan", views: Math.floor(file.views * 0.1), downloads: Math.floor(file.downloads * 0.1) },
        { month: "Feb", views: Math.floor(file.views * 0.2), downloads: Math.floor(file.downloads * 0.2) },
        { month: "Mar", views: Math.floor(file.views * 0.7), downloads: Math.floor(file.downloads * 0.7) },
      ];

      return {
        ...file,
        averageRating: avg,
        totalReviews: revs.length,
        timeline,
      };
    }),

  getUserStats: studentProcedure
    .input(z.object({ studentId: z.number().optional() }))
    .query(async ({ input, ctx }) => {
      const targetId = input.studentId || (ctx.student.studentDbId as number);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [student] = await db.select({ petals: students.petals }).from(students).where(eq(students.id, targetId));
      if (!student) throw new TRPCError({ code: "NOT_FOUND" });

      const userFiles = await db.select({
        downloads: academicFiles.downloads,
        views: academicFiles.views,
      }).from(academicFiles).where(eq(academicFiles.uploadedByStudentID, targetId));

      const totalUploads = userFiles.length;
      const totalDownloads = userFiles.reduce((acc, f) => acc + f.downloads, 0);
      const totalViews = userFiles.reduce((acc, f) => acc + f.views, 0);

      return {
        totalUploads,
        totalDownloads,
        totalViews,
        petals: student.petals,
      };
    }),
});
