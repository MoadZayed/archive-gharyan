import { z } from "zod";
import { router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { citations, academicFiles } from "../../drizzle/schema";
import { eq, desc, and } from "drizzle-orm";
import { verifiedProcedure, evaluateFileAccess, assertNotProfessorRole } from "../_core/procedures";

const nonProfVerifiedProcedure = verifiedProcedure.use(async ({ ctx, next }) => {
  assertNotProfessorRole(ctx.student);
  return next();
});

const citationFileInput = z.object({
  citingFileId: z.number().int().positive(),
  citedFileId: z.number().int().positive(),
});

const safeFileColumns = {
  id: academicFiles.id,
  fileName: academicFiles.fileName,
  fileType: academicFiles.fileType,
  subject: academicFiles.subject,
  year: academicFiles.year,
  academicYear: academicFiles.academicYear,
  title: academicFiles.title,
  abstract: academicFiles.abstract,
  keywords: academicFiles.keywords,
  language: academicFiles.language,
  pages: academicFiles.pages,
  citationCount: academicFiles.citationCount,
  createdAt: academicFiles.createdAt,
  uploadedByStudentID: academicFiles.uploadedByStudentID,
  visibility: academicFiles.visibility,
  isApproved: academicFiles.isApproved,
  status: academicFiles.status,
  deletedAt: academicFiles.deletedAt,
  collegeId: academicFiles.collegeId,
};

export const citationsRouter = router({
  add: nonProfVerifiedProcedure
    .input(citationFileInput)
    .mutation(async ({ input, ctx }) => {
      if (input.citingFileId === input.citedFileId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن الاستشهاد بنفس الملف" });
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [citingFile] = await db.select().from(academicFiles)
        .where(eq(academicFiles.id, input.citingFileId)).limit(1);
      const [citedFile] = await db.select().from(academicFiles)
        .where(eq(academicFiles.id, input.citedFileId)).limit(1);

      if (!citingFile || !citedFile) {
        throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
      }

      const citingAccess = evaluateFileAccess(citingFile, ctx.student);
      if (!citingAccess.allowed) {
        throw new TRPCError({ code: citingAccess.code, message: citingAccess.message });
      }
      const citedAccess = evaluateFileAccess(citedFile, ctx.student);
      if (!citedAccess.allowed) {
        throw new TRPCError({ code: citedAccess.code, message: citedAccess.message });
      }

      if (citingFile.uploadedByStudentID !== ctx.student.studentDbId) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "يجب أن تكون مالك الملف الذي يستشهد بالملفات الأخرى",
        });
      }

      const [existing] = await db.select({ id: citations.id }).from(citations).where(
        and(
          eq(citations.citingFileId, input.citingFileId),
          eq(citations.citedFileId, input.citedFileId),
        )
      ).limit(1);
      if (existing) return { success: true };

      await db.insert(citations).values({
        citingFileId: input.citingFileId,
        citedFileId: input.citedFileId,
      });

      await db.update(academicFiles)
        .set({ citationCount: citedFile.citationCount + 1 })
        .where(eq(academicFiles.id, input.citedFileId));

      return { success: true };
    }),

  listByFile: nonProfVerifiedProcedure
    .input(z.object({
      fileId: z.number().int().positive(),
      type: z.enum(["citing", "cited"]).default("cited"),
    }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [anchorFile] = await db.select().from(academicFiles)
        .where(eq(academicFiles.id, input.fileId)).limit(1);
      if (!anchorFile) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
      const anchorAccess = evaluateFileAccess(anchorFile, ctx.student);
      if (!anchorAccess.allowed) {
        throw new TRPCError({ code: anchorAccess.code, message: anchorAccess.message });
      }

      const records = input.type === "cited"
        ? await db.select(safeFileColumns)
          .from(citations)
          .innerJoin(academicFiles, eq(citations.citingFileId, academicFiles.id))
          .where(eq(citations.citedFileId, input.fileId))
          .orderBy(desc(citations.createdAt))
          .limit(100)
        : await db.select(safeFileColumns)
          .from(citations)
          .innerJoin(academicFiles, eq(citations.citedFileId, academicFiles.id))
          .where(eq(citations.citingFileId, input.fileId))
          .orderBy(desc(citations.createdAt))
          .limit(100);

      return records
        .filter((file) => evaluateFileAccess(file, ctx.student).allowed)
        .map(({ uploadedByStudentID, visibility, isApproved, status, deletedAt, collegeId, ...safeFile }) => safeFile);
    }),
});
