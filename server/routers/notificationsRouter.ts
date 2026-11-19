import { z } from "zod";
import { router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { notifications } from "../../drizzle/schema";
import { eq, desc, and } from "drizzle-orm";
import { studentProcedure } from "../_core/procedures";

export const notificationsRouter = router({
  getUnreadNotifications: studentProcedure
    .input(z.object({ limit: z.number().min(1).max(100).default(20), cursor: z.number().optional() }).optional())
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const limitNum = input?.limit ?? 20;

      let query = db.select().from(notifications)
        .where(and(eq(notifications.studentId, ctx.student.studentDbId as number), eq(notifications.isRead, false)))
        .orderBy(desc(notifications.createdAt))
        .limit(limitNum); 

      const items = await query;
      
      // Map to frontend expected shape if necessary
      return items.map(n => ({
        id: n.id,
        message: n.title,
        createdAt: n.createdAt.toISOString(),
        isRead: n.isRead,
        type: n.type
      }));
    }),

  markAsRead: studentProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [note] = await db.select().from(notifications).where(eq(notifications.id, input.id));
      if (!note) throw new TRPCError({ code: "NOT_FOUND" });
      if (note.studentId !== ctx.student.studentDbId) throw new TRPCError({ code: "FORBIDDEN" });

      await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, input.id));
      return { success: true };
    }),

  markAllAsRead: studentProcedure.mutation(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    await db.update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.studentId, ctx.student.studentDbId as number));
    
    return { success: true };
  }),
});
