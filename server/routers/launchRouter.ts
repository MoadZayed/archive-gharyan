import { reviewPendingStudents } from "../studentReview";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { router } from "../_core/trpc";
import { adminProcedure, optionalStudentProcedure } from "../_core/procedures";
import { getDb } from "../db";
import { appSettings, auditLog, DEFAULT_COLLEGE_ID } from "../../drizzle/schema";
import { supportContactSchema } from "../../shared/launchPolicy";

export const launchRouter = router({
  getSupport: optionalStudentProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const [settings] = await db.select({ contact: appSettings.supportContact }).from(appSettings)
      .where(eq(appSettings.collegeId, ctx.student?.collegeId ?? DEFAULT_COLLEGE_ID)).limit(1);
    const contact = supportContactSchema.safeParse(settings?.contact ?? "");
    return { contact: contact.success ? contact.data : "" };
  }),
  setSupport: adminProcedure.input(z.object({ contact: supportContactSchema })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    await db.transaction(async tx => {
      await tx.insert(appSettings).values({ collegeId: ctx.student.collegeId, supportContact: input.contact || null })
        .onDuplicateKeyUpdate({ set: { supportContact: input.contact || null, updatedBy: ctx.student.studentID } });
      await tx.insert(auditLog).values({ collegeId: ctx.student.collegeId, actorId: null, action: "settings.support",
        entityType: "settings", entityId: String(ctx.student.collegeId), meta: JSON.stringify({ configured: Boolean(input.contact) }) });
    });
    return { success: true };
  }),
  reviewStudents: adminProcedure.input(z.object({
    ids: z.array(z.number().int().positive()).min(1).max(600),
    action: z.enum(["approve", "reject"]),
    reason: z.string().trim().min(3).max(500).optional(),
  }).refine(input => input.action !== "reject" || Boolean(input.reason), { message: "اكتب سبب الرفض" }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return reviewPendingStudents(db, input, ctx.student.studentDbId);
    }),
});
