import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure } from "../_core/trpc";
import { optionalStudentProcedure, adminProcedure } from "../_core/procedures";
import { DEFAULT_COLLEGE_ID } from "../../drizzle/schema";
import {
  ACADEMIC_TERMS,
  normalizeAcademicTerm,
  normalizeAcademicYear,
} from "../../shared/examPolicy";
import {
  getAppSettingsForCollege,
  upsertAppSettingsForCollege,
  createTakedownRequestRecord,
  listTakedownRequestsRecords,
  updateTakedownRequestStatusRecord,
  recordAuditLog,
} from "../db";

/**
 * Strips non-printable control characters while preserving plain-text Arabic/English characters.
 * Ensures user-authored takedown fields and admin notes are stored and rendered strictly as plain text.
 */
export function normalizePlainUserText(raw: string, allowNewlines: boolean = false): string {
  const withoutControls = allowNewlines
    ? raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    : raw.replace(/[\u0000-\u001F\u007F]/g, " ");
  return withoutControls.trim();
}

const academicYearInputSchema = z
  .string()
  .trim()
  .min(4, "يرجى إدخال السنة الأكاديمية بصيغة صحيحة مثل 2025-2026")
  .max(20)
  .transform((v) => normalizeAcademicYear(v))
  .refine((v) => /^\d{4}-\d{4}$/.test(v), {
    message: "يجب أن تكون السنة الأكاديمية بصيغة YYYY-YYYY (مثل 2025-2026)",
  });

const academicTermInputSchema = z
  .string()
  .trim()
  .min(1, "يرجى اختيار الفصل الدراسي")
  .max(50)
  .transform((v) => normalizeAcademicTerm(v))
  .refine((v): v is (typeof ACADEMIC_TERMS)[number] => (ACADEMIC_TERMS as readonly string[]).includes(v), {
    message: "الفصل الدراسي يجب أن يكون ربيع أو خريف أو صيف",
  });

export const settingsRouter = router({
  /**
   * Public/authenticated read of the caller college's exam upload policy (`app_settings`).
   * Admins may optionally pass `collegeId` to inspect a specific college's settings.
   */
  getExamPolicy: optionalStudentProcedure
    .input(
      z
        .object({
          collegeId: z.number().int().positive().optional(),
        })
        .optional()
    )
    .query(async ({ input, ctx }) => {
      const targetCollegeId =
        ctx.student?.isAdmin && input?.collegeId
          ? input.collegeId
          : (ctx.student?.collegeId ?? DEFAULT_COLLEGE_ID);

      const settings = await getAppSettingsForCollege(targetCollegeId);
      return {
        collegeId: settings.collegeId,
        currentAcademicYear: settings.currentAcademicYear,
        currentTerm: settings.currentTerm,
        allowCurrentTermExams: settings.allowCurrentTermExams,
        trustedUploaderThreshold: settings.trustedUploaderThreshold,
        updatedAt: settings.updatedAt ? settings.updatedAt.toISOString() : null,
      };
    }),

  /**
   * Admin-only update of `app_settings` (`currentAcademicYear`, `currentTerm`, `allowCurrentTermExams`).
   */
  updateExamPolicy: adminProcedure
    .input(
      z.object({
        collegeId: z.number().int().positive().default(DEFAULT_COLLEGE_ID),
        currentAcademicYear: academicYearInputSchema,
        currentTerm: academicTermInputSchema,
        allowCurrentTermExams: z.boolean(),
        trustedUploaderThreshold: z.number().int().min(1).max(50).optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN", message: "هذه الصلاحية مخصصة لمدير النظام فقط" });
      }

      const targetCollegeId = ctx.student.studentDbId === -1 ? input.collegeId : ctx.student.collegeId;
      const updated = await upsertAppSettingsForCollege(targetCollegeId, {
        currentAcademicYear: input.currentAcademicYear,
        currentTerm: input.currentTerm,
        allowCurrentTermExams: input.allowCurrentTermExams,
        trustedUploaderThreshold: input.trustedUploaderThreshold,
        updatedBy: ctx.student.studentID || "admin",
      });

      await recordAuditLog({
        collegeId: targetCollegeId,
        actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
        actorRole: "admin",
        actorLabel: ctx.student.studentID || "المدير العام",
        action: "settings.update",
        entityType: "settings",
        entityId: targetCollegeId,
        meta: {
          currentAcademicYear: updated.currentAcademicYear,
          currentTerm: updated.currentTerm,
          allowCurrentTermExams: updated.allowCurrentTermExams,
          trustedUploaderThreshold: updated.trustedUploaderThreshold,
        },
      });

      return {
        success: true,
        settings: {
          collegeId: updated.collegeId,
          currentAcademicYear: updated.currentAcademicYear,
          currentTerm: updated.currentTerm,
          allowCurrentTermExams: updated.allowCurrentTermExams,
          trustedUploaderThreshold: updated.trustedUploaderThreshold,
          updatedAt: updated.updatedAt ? updated.updatedAt.toISOString() : null,
        },
      };
    }),
});

export const takedownRouter = router({
  /**
   * Public takedown request submission (`/takedown`).
   * Rate-limited to 5 submissions / 15 minutes per IP in `authRateLimit.ts`.
   */
  submit: publicProcedure
    .input(
      z.object({
        collegeId: z.number().int().positive().default(DEFAULT_COLLEGE_ID),
        requesterName: z
          .string()
          .transform((v) => normalizePlainUserText(v, false))
          .pipe(z.string().min(2, "يرجى كتابة الاسم الكامل").max(150)),
        requesterRole: z.enum(["professor", "administration", "rights_holder", "student", "other"]),
        targetReference: z
          .string()
          .transform((v) => normalizePlainUserText(v, false))
          .pipe(z.string().min(3, "يرجى تحديد المادة أو الملف المقصود").max(500)),
        fileId: z.number().int().positive().nullable().optional(),
        reason: z
          .string()
          .transform((v) => normalizePlainUserText(v, true))
          .pipe(z.string().min(10, "يرجى توضيح سبب طلب الإزالة (10 أحرف على الأقل)").max(3000)),
        contactInfo: z
          .string()
          .transform((v) => normalizePlainUserText(v, false))
          .pipe(z.string().min(4, "يرجى إدخال وسيلة تواصل صالحة (بريد أو هاتف أو معرف)").max(255)),
      })
    )
    .mutation(async ({ input }) => {
      const created = await createTakedownRequestRecord({
        collegeId: input.collegeId,
        requesterName: input.requesterName,
        requesterRole: input.requesterRole,
        targetReference: input.targetReference,
        fileId: input.fileId ?? null,
        reason: input.reason,
        contactInfo: input.contactInfo,
      });

      return {
        success: true,
        requestId: created.id,
        message: "تم استلام طلب الإزالة بنجاح، وستتم مراجعته من إدارة المنصة في أقرب وقت.",
      };
    }),

  /**
   * Admin-only paginated list of takedown requests, respecting `collegeId`.
   */
  list: adminProcedure
    .input(
      z
        .object({
          collegeId: z.number().int().positive().optional(),
          status: z.enum(["new", "in_progress", "resolved"]).optional(),
          limit: z.number().int().min(1).max(100).default(25),
          offset: z.number().int().min(0).max(100_000).default(0),
        })
        .optional()
    )
    .query(async ({ input, ctx }) => {
      if (!ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN", message: "هذه الصلاحية مخصصة لمدير النظام فقط" });
      }

      const scopedCollegeId =
        ctx.student.studentDbId === -1 ? input?.collegeId : ctx.student.collegeId;

      const { items, total } = await listTakedownRequestsRecords({
        collegeId: scopedCollegeId,
        status: input?.status,
        limit: input?.limit ?? 25,
        offset: input?.offset ?? 0,
      });

      return {
        items: items.map((row) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
        })),
        total,
      };
    }),

  /**
   * Admin-only status transition (`new` | `in_progress` | `resolved`) + plain-text admin notes.
   */
  updateStatus: adminProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        status: z.enum(["new", "in_progress", "resolved"]),
        adminNotes: z
          .string()
          .transform((v) => normalizePlainUserText(v, true))
          .pipe(z.string().max(1000))
          .nullable()
          .optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN", message: "هذه الصلاحية مخصصة لمدير النظام فقط" });
      }

      const scopedCollegeId =
        ctx.student.studentDbId === -1 ? undefined : ctx.student.collegeId;

      const updated = await updateTakedownRequestStatusRecord({
        id: input.id,
        collegeId: scopedCollegeId,
        status: input.status,
        adminNotes: input.adminNotes === undefined ? undefined : input.adminNotes,
        resolvedBy: ctx.student.studentID || "admin",
      });

      if (updated === "FORBIDDEN_COLLEGE") {
        throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بإدارة طلبات كلية أخرى" });
      }
      if (!updated) {
        throw new TRPCError({ code: "NOT_FOUND", message: "طلب الإزالة غير موجود" });
      }

      return {
        success: true,
        item: {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
          resolvedAt: updated.resolvedAt ? updated.resolvedAt.toISOString() : null,
        },
      };
    }),
});
