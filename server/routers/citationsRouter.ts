import { z } from "zod";
import { router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { citations, academicFiles } from "../../drizzle/schema";
import { eq, desc, and } from "drizzle-orm";
import { studentProcedure } from "../_core/procedures";

export const citationsRouter = router({
  add: studentProcedure
    .input(z.object({ citingFileId: z.number(), citedFileId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (input.citingFileId === input.citedFileId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن الاستشهاد بنفس الملف" });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // Verify files exist
      const [citingFile] = await db.select().from(academicFiles).where(eq(academicFiles.id, input.citingFileId));
      const [citedFile] = await db.select().from(academicFiles).where(eq(academicFiles.id, input.citedFileId));

      if (!citingFile || !citedFile) {
        throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
      }

      // Check authorization: Can only add citation if you own the citing file or are admin
      if (citingFile.uploadedByStudentID !== ctx.student.studentDbId && !ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN", message: "يجب أن تكون مالك الملف الذي يستشهد بالملفات الأخرى" });
      }

      // Check if citation already exists
      const [existing] = await db.select().from(citations).where(
        and(eq(citations.citingFileId, input.citingFileId), eq(citations.citedFileId, input.citedFileId))
      );
      if (existing) {
        return { success: true };
      }

      await db.insert(citations).values({
        citingFileId: input.citingFileId,
        citedFileId: input.citedFileId,
      });

      // Update citation count
      await db.update(academicFiles)
        .set({ citationCount: citedFile.citationCount + 1 })
        .where(eq(academicFiles.id, input.citedFileId));

      return { success: true };
    }),

  listByFile: studentProcedure
    .input(z.object({ fileId: z.number(), type: z.enum(["citing", "cited"]).default("cited") }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      if (input.type === "cited") {
        // Files that cite THIS file
        const records = await db.select({
          file: academicFiles
        })
        .from(citations)
        .innerJoin(academicFiles, eq(citations.citingFileId, academicFiles.id))
        .where(eq(citations.citedFileId, input.fileId))
        .orderBy(desc(citations.createdAt));

        return records.map(r => r.file);
      } else {
        // Files that THIS file cites
        const records = await db.select({
          file: academicFiles
        })
        .from(citations)
        .innerJoin(academicFiles, eq(citations.citedFileId, academicFiles.id))
        .where(eq(citations.citingFileId, input.fileId))
        .orderBy(desc(citations.createdAt));

        return records.map(r => r.file);
      }
    }),
});
