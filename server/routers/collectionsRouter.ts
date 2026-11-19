import { z } from "zod";
import { router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { collections, collectionItems, academicFiles } from "../../drizzle/schema";
import { eq, and, desc } from "drizzle-orm";
import { studentProcedure } from "../_core/procedures";

export const collectionsRouter = router({
  create: studentProcedure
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

  update: studentProcedure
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

  delete: studentProcedure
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

  addFile: studentProcedure
    .input(z.object({ collectionId: z.number(), fileId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [col] = await db.select().from(collections).where(eq(collections.id, input.collectionId));
      if (!col) throw new TRPCError({ code: "NOT_FOUND" });
      if (col.studentId !== ctx.student.studentDbId && !ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      // Check if file exists
      const [file] = await db.select().from(academicFiles).where(eq(academicFiles.id, input.fileId));
      if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });

      // Check for duplicate in collection
      const [existing] = await db.select().from(collectionItems).where(
        and(eq(collectionItems.collectionId, input.collectionId), eq(collectionItems.fileId, input.fileId))
      );
      if (existing) return { success: true };

      await db.insert(collectionItems).values({ collectionId: input.collectionId, fileId: input.fileId });
      return { success: true };
    }),

  removeFile: studentProcedure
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

  list: studentProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const cols = await db.select().from(collections)
      .where(eq(collections.studentId, ctx.student.studentDbId as number))
      .orderBy(desc(collections.createdAt));
    return cols;
  }),

  getById: studentProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [col] = await db.select().from(collections).where(eq(collections.id, input.id));
      if (!col) throw new TRPCError({ code: "NOT_FOUND" });
      
      // Privacy check
      if (!col.isPublic && col.studentId !== ctx.student.studentDbId && !ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      const items = await db.select({
        file: academicFiles
      })
      .from(collectionItems)
      .innerJoin(academicFiles, eq(collectionItems.fileId, academicFiles.id))
      .where(eq(collectionItems.collectionId, input.id))
      .orderBy(desc(collectionItems.addedAt));

      return { ...col, files: items.map(i => i.file) };
    }),
});
