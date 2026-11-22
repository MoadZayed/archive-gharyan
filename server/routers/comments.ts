import { z } from "zod";
import { router } from "../_core/trpc";
import { studentProcedure } from "../_core/procedures";
import { getDb, getStudentComments } from "../db.ts";
import { comments, students, academicFiles } from "../../drizzle/schema.ts";
import { eq, and, desc, asc, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";

/**
 * Normalizes plain-text comment input WITHOUT HTML-encoding or tag-stripping.
 * Comments are stored verbatim as plain text (stripping only unsafe ASCII control characters),
 * and output escaping is handled exclusively by React JSX text rendering — preventing XSS
 * without double-encoding characters such as `&`, `<`, or `>`.
 */
export function normalizePlainTextComment(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

export const commentsRouter = router({
  list: studentProcedure
    .input(z.object({ fileId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "لا يوجد اتصال بقاعدة البيانات" });

      // Fetch all comments for the file
      const allComments = await db
        .select({
          id: comments.id,
          content: comments.content,
          isDeleted: comments.isDeleted,
          createdAt: comments.createdAt,
          parentId: comments.parentId,
          studentId: comments.studentId,
          studentName: students.fullName,
        })
        .from(comments)
        .leftJoin(students, eq(comments.studentId, students.id))
        .where(eq(comments.fileId, input.fileId))
        .orderBy(asc(comments.createdAt));

      // Build hierarchy
      const commentMap = new Map();
      const rootComments: any[] = [];

      // Process deleted comments text and initialize replies array
      allComments.forEach(c => {
        const formatted = {
          ...c,
          content: c.isDeleted ? "تم حذف هذا التعليق" : c.content,
          replies: []
        };
        commentMap.set(c.id, formatted);
      });

      // Link replies
      commentMap.forEach(c => {
        if (c.parentId) {
          const parent = commentMap.get(c.parentId);
          if (parent) {
            parent.replies.push(c);
          }
        } else {
          rootComments.push(c);
        }
      });

      return rootComments;
    }),

  create: studentProcedure
    .input(z.object({ fileId: z.number(), content: z.string().trim().min(1, "التعليق لا يمكن أن يكون فارغاً").max(500, "الحد الأقصى للتعليق 500 حرف") }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const cleanContent = normalizePlainTextComment(input.content);
      if (!cleanContent) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "محتوى التعليق غير صالح" });
      }

      // Check file exists and is approved
      const [file] = await db.select().from(academicFiles).where(eq(academicFiles.id, input.fileId));
      if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
      if (!file.isApproved && file.status !== "approved") {
        throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن التعليق على ملف غير معتمد بعد" });
      }

      if (
        !ctx.student.isAdmin &&
        (ctx.student.verificationStatus !== "VERIFIED" || ctx.student.registrationStatus !== "approved")
      ) {
        throw new TRPCError({ code: "FORBIDDEN", message: "حسابك قيد المراجعة، لا يمكنك إضافة تعليقات حتى يتم التفعيل." });
      }

      const id = (ctx.student.studentDbId as string | number) === "super-admin" ? -1 : ctx.student.studentDbId;
      if (typeof id !== "number" || id === -1) throw new TRPCError({ code: "FORBIDDEN" });

      await db.insert(comments).values({
        fileId: input.fileId,
        studentId: id,
        content: cleanContent,
      });

      return { success: true };
    }),

  reply: studentProcedure
    .input(z.object({ commentId: z.number(), content: z.string().trim().min(1, "الرد لا يمكن أن يكون فارغاً").max(500, "الحد الأقصى للرد 500 حرف") }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const cleanContent = normalizePlainTextComment(input.content);
      if (!cleanContent) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "محتوى الرد غير صالح" });
      }

      const id = (ctx.student.studentDbId as string | number) === "super-admin" ? -1 : ctx.student.studentDbId;
      if (typeof id !== "number" || id === -1) throw new TRPCError({ code: "FORBIDDEN" });

      // Get comment to find fileId
      const [parentComment] = await db.select().from(comments).where(eq(comments.id, input.commentId));
      if (!parentComment) throw new TRPCError({ code: "NOT_FOUND", message: "التعليق غير موجود" });

      // Check if user is uploader of the file
      const [file] = await db.select().from(academicFiles).where(eq(academicFiles.id, parentComment.fileId));
      if (!file || file.uploadedByStudentID !== id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "فقط صاحب الملف يمكنه الرد على التعليقات" });
      }

      await db.insert(comments).values({
        fileId: parentComment.fileId,
        studentId: id,
        parentId: parentComment.id,
        content: cleanContent,
      });

      return { success: true };
    }),

  delete: studentProcedure
    .input(z.object({ commentId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [comment] = await db.select().from(comments).where(eq(comments.id, input.commentId));
      if (!comment) throw new TRPCError({ code: "NOT_FOUND", message: "التعليق غير موجود" });

      const id = (ctx.student.studentDbId as string | number) === "super-admin" ? -1 : ctx.student.studentDbId;
      
      // Allow if owner, or admin
      if (comment.studentId !== id && !ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك صلاحية حذف هذا التعليق" });
      }

      await db.update(comments)
        .set({ isDeleted: true })
        .where(eq(comments.id, input.commentId));

      return { success: true };
    }),

  myComments: studentProcedure.query(async ({ ctx }) => {
    const list = await getStudentComments(ctx.student.studentDbId as number);
    return list.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() }));
  }),
});
