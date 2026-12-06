import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router } from "../_core/trpc";
import { adminProcedure, moderatorProcedure } from "../_core/procedures";
import { DEFAULT_COLLEGE_ID, students } from "../../drizzle/schema";
import { normalizeModeratorPermissions } from "../../shared/moderationPolicy";
import { normalizePlainUserText } from "./phase0Router";
import {
  getDb,
  getAcademicFileById,
  getStudentByDbId,
  deleteAcademicFile,
  resetAcademicFileReports,
  listAuditLogsRecords,
  listReportedFilesRecords,
  applyTrustedUploaderEventInDb,
  recordAuditLog,
} from "../db";
import { serverCache } from "../cache";
import { eq } from "drizzle-orm";

export const auditRouter = router({
  /**
   * Admin-only paginated audit log viewer (`audit_log`), respecting `collegeId`.
   */
  list: adminProcedure
    .input(
      z
        .object({
          collegeId: z.number().int().positive().optional(),
          action: z.string().trim().max(80).optional(),
          entityType: z.string().trim().max(50).optional(),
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

      const { items, total } = await listAuditLogsRecords({
        collegeId: scopedCollegeId,
        action: input?.action || undefined,
        entityType: input?.entityType || undefined,
        limit: input?.limit ?? 25,
        offset: input?.offset ?? 0,
      });

      return {
        items: items.map((row) => {
          let parsedMeta: Record<string, unknown> | null = null;
          if (row.meta) {
            try {
              parsedMeta = JSON.parse(row.meta);
            } catch {
              parsedMeta = { raw: row.meta };
            }
          }
          const actorDisplay =
            row.actorName ||
            (typeof parsedMeta?.actorLabel === "string" ? parsedMeta.actorLabel : null) ||
            "المدير العام";

          return {
            id: row.id,
            collegeId: row.collegeId,
            actorId: row.actorId,
            actorDisplay,
            action: row.action,
            entityType: row.entityType,
            entityId: row.entityId,
            meta: parsedMeta,
            createdAt: row.createdAt.toISOString(),
          };
        }),
        total,
      };
    }),
});

export const moderationRouter = router({
  /**
   * Lists public files with active reports (`reportsCount > 0`) for Moderators (within their college) & Admins.
   */
  listReportedFiles: moderatorProcedure
    .input(
      z
        .object({
          limit: z.number().int().min(1).max(100).default(25),
          offset: z.number().int().min(0).max(100_000).default(0),
        })
        .optional()
    )
    .query(async ({ input, ctx }) => {
      if (!ctx.student.isAdmin) {
        const perms = normalizeModeratorPermissions((ctx.student as any).moderatorPermissions);
        if (!perms.can_approve_files && !perms.can_delete_files) {
          throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية معالجة البلاغات" });
        }
      }

      const scopedCollegeId = ctx.student.isAdmin ? undefined : ctx.student.collegeId;
      const { items, total } = await listReportedFilesRecords({
        collegeId: scopedCollegeId,
        limit: input?.limit ?? 25,
        offset: input?.offset ?? 0,
      });

      return {
        items: items.map((f) => ({
          ...f,
          createdAt: f.createdAt.toISOString(),
          reports: f.reports.map((r) => ({
            ...r,
            createdAt: r.createdAt.toISOString(),
          })),
        })),
        total,
      };
    }),

  /**
   * Resolves reports on a file:
   * - `confirm_and_hide`: confirms the report, hides the file (soft-delete), revokes trusted uploader status on the student uploader, and writes to `audit_log`.
   * - `dismiss`: clears false reports on the file and writes to `audit_log`.
   */
  resolveFileReports: moderatorProcedure
    .input(
      z.object({
        fileId: z.number().int().positive(),
        decision: z.enum(["confirm_and_hide", "dismiss"]),
        note: z
          .string()
          .transform((v) => normalizePlainUserText(v, false))
          .pipe(z.string().max(500))
          .optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!ctx.student.isAdmin) {
        const perms = normalizeModeratorPermissions((ctx.student as any).moderatorPermissions);
        if (!perms.can_approve_files && !perms.can_delete_files) {
          throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية معالجة البلاغات" });
        }
      }

      const file = await getAcademicFileById(input.fileId);
      if (!file || file.deletedAt) {
        throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود أو تم إخفاؤه مسبقاً" });
      }
      if (file.visibility === "private") {
        throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن معالجة بلاغات على ملف خاص" });
      }
      if (!ctx.student.isAdmin && (file.collegeId ?? DEFAULT_COLLEGE_ID) !== ctx.student.collegeId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بمعالجة بلاغات كلية أخرى" });
      }

      const actorId = ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null;
      const actorRole = ctx.student.isAdmin ? "admin" : "moderator";
      const actorLabel = ctx.student.studentID || (ctx.student.isAdmin ? "المدير العام" : "مشرف");

      if (input.decision === "confirm_and_hide") {
        const reasonText =
          input.note && input.note.length > 0
            ? input.note
            : "إخفاء الملف بعد تأكيد بلاغ مخالف";

        await deleteAcademicFile(file.id, {
          deletedBy: actorId,
          deletedByRole: actorRole,
          deletionReason: reasonText,
        });
        await resetAcademicFileReports(file.id);

        if (file.uploadedByStudentID) {
          await applyTrustedUploaderEventInDb({
            uploaderStudentId: file.uploadedByStudentID,
            event: "report_confirmed",
            actorId,
            actorRole,
            actorLabel,
            triggerFileId: file.id,
          });
        }

        await recordAuditLog({
          collegeId: file.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId,
          actorRole,
          actorLabel,
          action: "file.report_confirmed",
          entityType: "file",
          entityId: file.id,
          meta: {
            fileName: file.fileName,
            subject: file.subject,
            note: reasonText,
          },
        });

        serverCache.clear();
        return { success: true, message: "تم تأكيد البلاغ وإخفاء الملف مؤقتاً" };
      }

      await resetAcademicFileReports(file.id);
      await recordAuditLog({
        collegeId: file.collegeId ?? DEFAULT_COLLEGE_ID,
        actorId,
        actorRole,
        actorLabel,
        action: "file.report_dismissed",
        entityType: "file",
        entityId: file.id,
        meta: {
          fileName: file.fileName,
          subject: file.subject,
          note: input.note || null,
        },
      });

      serverCache.clear();
      return { success: true, message: "تمت تبرئة الملف وتصفير البلاغات عليه" };
    }),

  /**
   * Admin-only endpoint to link a Professor account to their assigned subjects (`ويربط الأستاذ بموادّه`).
   */
  assignProfessorSubjects: adminProcedure
    .input(
      z.object({
        professorId: z.number().int().positive(),
        subjects: z
          .array(
            z
              .string()
              .transform((v) => normalizePlainUserText(v, false))
              .pipe(z.string().min(1).max(255))
          )
          .max(30),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (!ctx.student.isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN", message: "هذه الصلاحية مخصصة لمدير النظام فقط" });
      }

      const target = await getStudentByDbId(input.professorId);
      if (!target || target.role !== "professor") {
        throw new TRPCError({ code: "NOT_FOUND", message: "حساب الأستاذ غير موجود" });
      }
      if (
        ctx.student.studentDbId !== -1 &&
        (target.collegeId ?? DEFAULT_COLLEGE_ID) !== ctx.student.collegeId
      ) {
        throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بتعديل مواد أستاذ في كلية أخرى" });
      }

      const uniqueSubjects = Array.from(new Set(input.subjects));
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      await db
        .update(students)
        .set({
          professorSubjects: JSON.stringify(uniqueSubjects),
          professorOnboardingCompleted: uniqueSubjects.length > 0,
        })
        .where(eq(students.id, target.id));

      await recordAuditLog({
        collegeId: target.collegeId ?? DEFAULT_COLLEGE_ID,
        actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
        actorRole: "admin",
        actorLabel: ctx.student.studentID || "المدير العام",
        action: "professor.subjects_update",
        entityType: "professor",
        entityId: target.id,
        meta: {
          professorName: target.fullName,
          subjectsCount: uniqueSubjects.length,
          subjects: uniqueSubjects,
        },
      });

      return {
        success: true,
        subjects: uniqueSubjects,
      };
    }),
});
