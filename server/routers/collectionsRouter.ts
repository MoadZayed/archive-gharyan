import { z } from "zod";
import { router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { collections, collectionItems, academicFiles, students } from "../../drizzle/schema";
import { eq, and, desc, isNull } from "drizzle-orm";
import { studentProcedure, evaluateFileAccess, assertNotProfessorRole } from "../_core/procedures";

const nonProfStudentProcedure = studentProcedure.use(async ({ ctx, next }) => {
  assertNotProfessorRole(ctx.student);
  return next();
});

export const collectionsRouter = router({
  create: nonProfStudentProcedure
    .input(z.object({ name: z.string().min(1), description: z.string().optional(), isPublic: z.boolean().default(false) }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [result] = await db.insert(collections).values({
        studentId: ctx.student.studentDbId as number,
        name: input.name,
        description: input.description,
        isPublic: input.isPublic,
      });
      return { success: true, collectionId: result.insertId };
    }),

  update: nonProfStudentProcedure
    .input(z.object({ id: z.number(), name: z.string().optional(), description: z.string().optional(), isPublic: z.boolean().optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      
      const [col] = await db.select().from(collections).where(eq(collections.id, input.id));
      if (!col) throw new TRPCError({ code: "NOT_FOUND" });
      if (col.studentId !== ctx.student.studentDbId && !ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      const updates: any = {};
      if (input.name !== undefined) updates.name = input.name;
      if (input.description !== undefined) updates.description = input.description;
      if (input.isPublic !== undefined) updates.isPublic = input.isPublic;

      await db.update(collections).set(updates).where(eq(collections.id, input.id));
      return { success: true };
    }),

  delete: nonProfStudentProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [col] = await db.select().from(collections).where(eq(collections.id, input.id));
      if (!col) throw new TRPCError({ code: "NOT_FOUND" });
      if (col.studentId !== ctx.student.studentDbId && !ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      await db.delete(collections).where(eq(collections.id, input.id));
      return { success: true };
    }),

  addFile: nonProfStudentProcedure
    .input(z.object({ collectionId: z.number(), fileId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [col] = await db.select().from(collections).where(eq(collections.id, input.collectionId));
      if (!col) throw new TRPCError({ code: "NOT_FOUND" });
      if (col.studentId !== ctx.student.studentDbId && !ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      // Check if file exists and caller is allowed to access it (blocks private/pending/cross-college leaks)
      const [file] = await db.select().from(academicFiles).where(eq(academicFiles.id, input.fileId));
      if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
      const access = evaluateFileAccess(file, ctx.student);
      if (!access.allowed) {
        throw new TRPCError({ code: access.code, message: access.message });
      }

      // Check for duplicate in collection
      const [existing] = await db.select().from(collectionItems).where(
        and(eq(collectionItems.collectionId, input.collectionId), eq(collectionItems.fileId, input.fileId))
      );
      if (existing) return { success: true };

      await db.insert(collectionItems).values({ collectionId: input.collectionId, fileId: input.fileId });
      return { success: true };
    }),

  removeFile: nonProfStudentProcedure
    .input(z.object({ collectionId: z.number(), fileId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [col] = await db.select().from(collections).where(eq(collections.id, input.collectionId));
      if (!col) throw new TRPCError({ code: "NOT_FOUND" });
      if (col.studentId !== ctx.student.studentDbId && !ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      await db.delete(collectionItems).where(
        and(eq(collectionItems.collectionId, input.collectionId), eq(collectionItems.fileId, input.fileId))
      );
      return { success: true };
    }),

  list: nonProfStudentProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const cols = await db.select().from(collections)
      .where(eq(collections.studentId, ctx.student.studentDbId as number))
      .orderBy(desc(collections.createdAt));
    return cols;
  }),

  getById: nonProfStudentProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [col] = await db.select().from(collections).where(eq(collections.id, input.id));
      if (!col) throw new TRPCError({ code: "NOT_FOUND" });

      const [owner] = await db.select({ collegeId: students.collegeId })
        .from(students)
        .where(and(eq(students.id, col.studentId), isNull(students.deletedAt)))
        .limit(1);
      if (!owner || owner.collegeId !== ctx.student.collegeId) {
        throw new TRPCError({ code: "NOT_FOUND", message: "المجموعة غير موجودة في كليتك" });
      }
      
      // Privacy check
      if (!col.isPublic && col.studentId !== ctx.student.studentDbId && !ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      const items = await db.select({
        file: {
          id: academicFiles.id,
          fileName: academicFiles.fileName,
          fileType: academicFiles.fileType,
          subject: academicFiles.subject,
          courseCode: academicFiles.courseCode,
          doctorName: academicFiles.doctorName,
          year: academicFiles.year,
          semester: academicFiles.semester,
          description: academicFiles.description,
          uploadedByStudentID: academicFiles.uploadedByStudentID,
          fileSize: academicFiles.fileSize,
          mimeType: academicFiles.mimeType,
          views: academicFiles.views,
          downloads: academicFiles.downloads,
          createdAt: academicFiles.createdAt,
          status: academicFiles.status,
          isApproved: academicFiles.isApproved,
          visibility: academicFiles.visibility,
          deletedAt: academicFiles.deletedAt,
          collegeId: academicFiles.collegeId,
        },
      })
      .from(collectionItems)
      .innerJoin(academicFiles, eq(collectionItems.fileId, academicFiles.id))
      .where(eq(collectionItems.collectionId, input.id))
      .orderBy(desc(collectionItems.addedAt));

      const { studentId, ...safeCollection } = col;
      return {
        ...safeCollection,
        files: items
          .map(i => i.file)
          .filter(f => evaluateFileAccess(f, ctx.student).allowed)
          .map(({ uploadedByStudentID, status, isApproved, visibility, deletedAt, collegeId, ...safeFile }) => safeFile),
      };
    }),
});
