console.log("🛣️ [Startup] Routers Module Loading...");
import { fileTypeFromBuffer } from "file-type";
import { statsRouter } from "./statsRouter";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router, GENERIC_SERVER_ERROR_MSG } from "./_core/trpc";
import { z } from "zod";
// Routers moved down to avoid circular dependency with studentProcedure
import {
  getStudentByID,
  getStudentByDbId,
  getStudentByEmail,
  getStudentByGoogleId,
  getStudentByTeacherUsername,
  createAccount,
  createStudent,
  updateStudent,
  getAllAcademicFiles,
  getStudentFiles,
  createAcademicFile,
  deleteAcademicFile,
  getAcademicFileById,
  approveAcademicFile,
  updateAcademicFile,
  addCommentToDb,
  getCommentsByFileId,
  getStudentComments,
  getAdminStats,
  getAllFilesWithUploader,
  getAllStudents,
  resetAllStudentsCourses,
  resetStudentCourses,
  toggleFavoriteInDb,
  getStudentFavoritesFromDb,
  deleteStudentFromDb,
  archiveAndReleaseStudentIdentifiers,
  reportAcademicFile,
  resetAcademicFileReports,
  getFileByHash,
  restoreAcademicFile,
  hardDeleteAcademicFile,
  getUnreadNotifications,
  markNotificationsAsRead,
  getDeletedAcademicFiles,
  incrementFileViews,
  incrementFileDownloads,
  getDb,
  getAdvancedSystemStats,
  getExistingLectureNumbers,
  getStudentByResetToken,
} from "./db";
import { ENV } from "./_core/env";
import {
  hashPassword,
  verifyPassword,
  generateToken,
  verifyToken,
  generateAdminToken,
  verifyAdminToken,
  verifyAdminTotpOrBackupCode,
  constantTimeStringEqual,
  DUMMY_BCRYPT_HASH,
  generateResetToken,
  verifyResetToken,
  hashResetToken,
} from "./auth";
import {
  storagePut,
  storageGetSignedUrl,
  storageDelete,
  storageGetSignedPutUrl,
  storageHeadObject,
  storageGetFirstBytes,
  storageGetFullObject,
  withOfficeInspectionSlot,
  verifyMagicBytes,
  isOfficeUpload,
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_UPLOAD_SIZE_BYTES,
  MAX_OFFICE_FILE_SIZE_BYTES,
} from "./storage";
import { TRPCError } from "@trpc/server";
import crypto from "crypto";
import { invokeLLM } from "./_core/llm";
import type { InvokeResult } from "./_core/llm";
import { eq, sql, and, isNull } from "drizzle-orm";
import { academicFiles, students, adminNotifications, notifications } from "../drizzle/schema";
import DOMPurify from "isomorphic-dompurify";
import { appendStudentToGoogleSheet, buildStudentsXlsxBuffer, toSafeStudentExportRow } from "./studentExport";
import {
  studentIdSchema,
  teacherUsernameSchema,
  passwordMinSchema,
  validatePasswordAgainstPolicy,
  optionalEmailSchema,
  inviteCodeInputSchema,
} from "../shared/authValidation";
import {
  bindInviteCodeToProfessor,
  computeInviteExpiryDate,
  consumeProfessorInviteCodeAtomically,
  DEFAULT_INVITE_EXPIRY_DAYS,
  extractInviteCodePrefix,
  generateUniqueInviteCodeBatch,
  hashInviteCode,
  MAX_INVITE_EXPIRY_DAYS,
  releaseConsumedInviteCode,
} from "./inviteCodes";
import {
  GOOGLE_STUDENTS_ONLY_MSG,
  consumeGoogleLoginExchangeCode,
  verifyGoogleOnboardingTicket,
} from "./googleAuth";

const sanitize = (text: string) =>
  DOMPurify.sanitize(text, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });

function extractAssistantText(result: InvokeResult): string {
  const raw = result.choices[0]?.message?.content;
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    return raw
      .filter(
        (p): p is { type: "text"; text: string } =>
          typeof p === "object" && p !== null && "type" in p && p.type === "text"
      )
      .map((p) => p.text)
      .join("\n");
  }
  return "";
}

import {
  studentProcedure,
  optionalStudentProcedure,
  verifiedProcedure,
  adminProcedure,
  moderatorProcedure,
} from "./_core/procedures";
import { getClientIp } from "./_core/authRateLimit";

const STUDENT_INVALID_CREDENTIALS_MSG = "رقم القيد أو كلمة المرور غير صحيحة";
const ADMIN_INVALID_CREDENTIALS_MSG = "بيانات الدخول غير صحيحة";
const FORGOT_PASSWORD_GENERIC_MSG =
  "إذا كان البريد مسجلاً لدينا، ستصلك رسالة الاستعادة قريباً.";

function assertPasswordMatchesPolicy(
  password: string,
  context?: { studentID?: string | null; teacherUsername?: string | null }
): void {
  const result = validatePasswordAgainstPolicy(password, context);
  if (!result.valid) {
    throw new TRPCError({ code: "BAD_REQUEST", message: result.message });
  }
}

function rethrowOrWrapServerError(tag: string, err: unknown): never {
  if (err instanceof TRPCError && err.code !== "INTERNAL_SERVER_ERROR") {
    throw err;
  }
  console.error(`❌ [${tag}] Unexpected server/database error:`, err);
  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: GENERIC_SERVER_ERROR_MSG,
  });
}

export const authRouter = router({
  version: publicProcedure.query(() => "1.0.1"),

  completeOnboarding: studentProcedure
    .input(z.object({ enrolledCourses: z.any() }))
    .mutation(async ({ input, ctx }) => {
      const id = (ctx.student.studentDbId as string | number) === "super-admin" ? -1 : ctx.student.studentDbId;
      if (typeof id !== "number") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "معرف غير صالح" });
      }
      // Ensure enrolledCourses is stringified
      const coursesStr = typeof input.enrolledCourses === 'string' 
        ? input.enrolledCourses 
        : JSON.stringify(input.enrolledCourses);
        
      await updateStudent(id, {
        enrolledCourses: coursesStr,
        onboardingCompleted: true,
        coursesUpdatedAt: new Date(),
      });
      return { success: true };
    }),

  register: publicProcedure
    .input(
      z
        .object({
          studentID: studentIdSchema,
          fullName: z.string().trim().min(1, "يرجى إدخال الاسم الكامل"),
          email: optionalEmailSchema,
          password: passwordMinSchema,
          // Reject any client attempt to request non-student roles on the student registration route
          role: z.string().optional(),
        })
        .strict()
    )
    .mutation(async ({ input }) => {
      try {
        if (input.role !== undefined && input.role !== "student") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "لا يُسمح باختيار هذا الدور من مسار تسجيل الطلبة",
          });
        }

        assertPasswordMatchesPolicy(input.password, { studentID: input.studentID });

        const existing = await getStudentByID(input.studentID);
        if (existing) throw new TRPCError({ code: "CONFLICT", message: "رقم القيد مسجل مسبقاً" });
        const existingEmail = input.email ? await getStudentByEmail(input.email) : null;
        if (existingEmail) throw new TRPCError({ code: "CONFLICT", message: "البريد الإلكتروني مسجل مسبقاً" });

        const passwordHash = await hashPassword(input.password);
        // Role is strictly server-enforced as "student"; starts as pending until admin approval
        await createStudent(
          input.studentID,
          passwordHash,
          sanitize(input.fullName),
          null,
          null,
          "student",
          input.email ? sanitize(input.email) : null,
          {
            teacherUsername: null,
            mustChangePassword: false,
            registrationStatus: "pending",
            verificationStatus: "PENDING",
            isApproved: false,
          }
        );
        const student = await getStudentByID(input.studentID);
        if (!student) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: GENERIC_SERVER_ERROR_MSG });

        const db_inst = await getDb();
        if (db_inst) {
          await db_inst.insert(adminNotifications).values({
            type: "NEW_STUDENT",
            title: "طالب جديد ينتظر المراجعة",
            message: `انضم الطالب ${sanitize(input.fullName)} (${input.studentID}) للمنصة وهو بانتظار الاعتماد.`,
            referenceId: student.id.toString(),
          });
        }

        try {
          const safeRow = toSafeStudentExportRow(student);
          void appendStudentToGoogleSheet(safeRow).catch((sheetErr) => {
            console.error("⚠️ [GoogleSheet] Unhandled background error:", sheetErr);
          });
        } catch (syncErr) {
          console.error("⚠️ [GoogleSheet] Failed to schedule background sync:", syncErr);
        }

        return {
          success: true,
          message: "تم إرسال طلب التسجيل بنجاح، يرجى انتظار موافقة الإدارة لاعتماد كافة الصلاحيات.",
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.register", err);
      }
    }),

  registerStudent: publicProcedure
    .input(
      z
        .object({
          studentID: studentIdSchema,
          fullName: z.string().trim().min(1, "يرجى إدخال الاسم الكامل"),
          email: optionalEmailSchema,
          password: passwordMinSchema,
        })
        .strict()
    )
    .mutation(async ({ input }) => {
      try {
        assertPasswordMatchesPolicy(input.password, { studentID: input.studentID });

        const existing = await getStudentByID(input.studentID);
        if (existing) throw new TRPCError({ code: "CONFLICT", message: "رقم القيد مسجل مسبقاً" });
        const existingEmail = input.email ? await getStudentByEmail(input.email) : null;
        if (existingEmail) throw new TRPCError({ code: "CONFLICT", message: "البريد الإلكتروني مسجل مسبقاً" });

        const passwordHash = await hashPassword(input.password);
        await createStudent(
          input.studentID,
          passwordHash,
          sanitize(input.fullName),
          null,
          null,
          "student",
          input.email ? sanitize(input.email) : null,
          {
            teacherUsername: null,
            mustChangePassword: false,
            registrationStatus: "pending",
            verificationStatus: "PENDING",
            isApproved: false,
          }
        );
        const student = await getStudentByID(input.studentID);
        if (!student) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: GENERIC_SERVER_ERROR_MSG });

        const db_inst = await getDb();
        if (db_inst) {
          await db_inst.insert(adminNotifications).values({
            type: "NEW_STUDENT",
            title: "طالب جديد ينتظر المراجعة",
            message: `انضم الطالب ${sanitize(input.fullName)} (${input.studentID}) للمنصة وهو بانتظار الاعتماد.`,
            referenceId: student.id.toString(),
          });
        }

        try {
          const safeRow = toSafeStudentExportRow(student);
          void appendStudentToGoogleSheet(safeRow).catch((sheetErr) => {
            console.error("⚠️ [GoogleSheet] Unhandled background error:", sheetErr);
          });
        } catch (syncErr) {
          console.error("⚠️ [GoogleSheet] Failed to schedule background sync:", syncErr);
        }

        return {
          success: true,
          message: "تم إرسال طلب التسجيل بنجاح، يرجى انتظار موافقة الإدارة لاعتماد كافة الصلاحيات.",
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.registerStudent", err);
      }
    }),

  /**
   * Professor registration:
   * - Requires a valid, active, unexpired, single-use admin invite code (consumed atomically by SHA-256 hash).
   * - Uses unique `teacherUsername` (NOT student 8-digit studentID).
   * - Email is strictly OPTIONAL (`null` allowed).
   * - Server strictly forces `role = "professor"` (never accepts client role / never grants admin).
   */
  registerProfessor: publicProcedure
    .input(
      z
        .object({
          inviteCode: inviteCodeInputSchema,
          teacherUsername: teacherUsernameSchema,
          fullName: z.string().trim().min(2, "يرجى إدخال الاسم الكامل"),
          password: passwordMinSchema,
          email: optionalEmailSchema,
          role: z.string().optional(),
        })
        .strict()
    )
    .mutation(async ({ input }) => {
      try {
        if (input.role !== undefined && input.role !== "professor") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "كود الدعوة مخصص لإنشاء حساب أستاذ فقط ولا يمنح أي صلاحية أخرى",
          });
        }

        assertPasswordMatchesPolicy(input.password, { teacherUsername: input.teacherUsername });

        const existingTeacher = await getStudentByTeacherUsername(input.teacherUsername);
        if (existingTeacher) {
          throw new TRPCError({ code: "CONFLICT", message: "معرّف الأستاذ مسجّل مسبقاً، اختر معرّفاً آخر" });
        }
        if (input.email) {
          const existingEmail = await getStudentByEmail(input.email);
          if (existingEmail) {
            throw new TRPCError({ code: "CONFLICT", message: "البريد الإلكتروني مسجل مسبقاً" });
          }
        }

        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: GENERIC_SERVER_ERROR_MSG });

        // Atomically consume the invite code BEFORE creating the professor row to prevent concurrent reuse
        const consumption = await consumeProfessorInviteCodeAtomically(db_inst, input.inviteCode);
        if (!consumption.consumed) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "كود الدعوة غير صحيح أو منتهي الصلاحية أو مستخدم مسبقاً",
          });
        }

        const passwordHash = await hashPassword(input.password);
        try {
          await createAccount({
            studentID: null,
            teacherUsername: input.teacherUsername,
            googleId: null,
            passwordHash,
            mustChangePassword: false,
            fullName: sanitize(input.fullName),
            role: "professor",
            isModerator: false,
            email: input.email ? sanitize(input.email) : null,
            verificationStatus: "VERIFIED",
            registrationStatus: "approved",
            isApproved: true,
            approvedAt: new Date(),
          });
        } catch (insertErr: any) {
          // Restore the invite code ONLY if creating the professor row itself failed (e.g. race on teacherUsername)
          await releaseConsumedInviteCode(db_inst, consumption.inviteId).catch(() => {});
          const code = insertErr?.code || insertErr?.cause?.code || "";
          if (code === "ER_DUP_ENTRY") {
            throw new TRPCError({ code: "CONFLICT", message: "معرّف الأستاذ أو البريد مسجّل مسبقاً" });
          }
          throw insertErr;
        }

        const created = await getStudentByTeacherUsername(input.teacherUsername);
        if (!created) {
          await releaseConsumedInviteCode(db_inst, consumption.inviteId).catch(() => {});
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: GENERIC_SERVER_ERROR_MSG });
        }

        await bindInviteCodeToProfessor(db_inst, consumption.inviteId, created.id);

        await db_inst
          .insert(adminNotifications)
          .values({
            type: "NEW_STUDENT",
            title: "تسجيل أستاذ جديد بكود دعوة",
            message: `تم إنشاء حساب الأستاذ ${sanitize(input.fullName)} (@${input.teacherUsername}) باستخدام كود دعوة صالح.`,
            referenceId: created.id.toString(),
          })
          .catch(() => {});

        return {
          success: true,
          teacherUsername: created.teacherUsername,
          message: "تم إنشاء حساب الأستاذ بنجاح! يمكنك الآن تسجيل الدخول بمعرّف الأستاذ وكلمة المرور.",
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.registerProfessor", err);
      }
    }),

  forgotPassword: publicProcedure
    .input(z.object({ email: z.string().trim().email("يجب إدخال بريد إلكتروني صحيح") }).strict())
    .mutation(async ({ input }) => {
      try {
        const normalizedEmail = input.email.trim().toLowerCase();
        const student = await getStudentByEmail(normalizedEmail);
        if (
          !student ||
          !student.email ||
          student.registrationStatus === "rejected" ||
          student.registrationStatus === "suspended"
        ) {
          // Always return the exact same generic response to prevent email enumeration
          return { success: true, message: FORGOT_PASSWORD_GENERIC_MSG };
        }

        const frontendUrl = process.env.FRONTEND_URL?.trim();
        if (!frontendUrl) {
          console.error("⚠️ [auth.forgotPassword] FRONTEND_URL is not configured; returning generic response.");
          return { success: true, message: FORGOT_PASSWORD_GENERIC_MSG };
        }

        // Generate dedicated reset token (purpose="reset", never valid as session token)
        const token = generateResetToken(student.id);
        const tokenSha256 = hashResetToken(token);

        // Store only SHA-256 hash of the reset token in the database with 15m expiry
        await updateStudent(student.id, {
          resetToken: tokenSha256,
          resetTokenExpiry: new Date(Date.now() + 15 * 60 * 1000),
        });

        const { sendResetEmail } = await import("./mailer");
        const frontendBase = frontendUrl.replace(/\/+$/, "");
        const resetLink = `${frontendBase}/reset-password?token=${token}`;

        try {
          await sendResetEmail(student.email, resetLink);
        } catch (mailErr: any) {
          // Email API failure MUST NOT reveal whether the account exists
          console.error(
            "⚠️ [auth.forgotPassword] Brevo email delivery failed (returning generic response):",
            mailErr?.message || "delivery_error"
          );
        }

        return { success: true, message: FORGOT_PASSWORD_GENERIC_MSG };
      } catch (err) {
        console.error("⚠️ [auth.forgotPassword] Unexpected error (returning generic response):", err);
        return { success: true, message: FORGOT_PASSWORD_GENERIC_MSG };
      }
    }),

  resetPassword: publicProcedure
    .input(z.object({ token: z.string().min(1), newPassword: passwordMinSchema }).strict())
    .mutation(async ({ input }) => {
      try {
        const decoded = verifyResetToken(input.token);
        if (!decoded) {
          throw new TRPCError({ code: "FORBIDDEN", message: "الرابط منتهي الصلاحية أو غير صالح" });
        }
        const studentId = decoded.id;
        const tokenSha256 = hashResetToken(input.token);

        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: GENERIC_SERVER_ERROR_MSG });

        const [student] = await db.select().from(students).where(and(eq(students.id, studentId), isNull(students.deletedAt))).limit(1);

        if (!student || !student.resetToken || student.resetToken !== tokenSha256 || !student.resetTokenExpiry || student.resetTokenExpiry < new Date()) {
          throw new TRPCError({ code: "FORBIDDEN", message: "الرابط منتهي الصلاحية أو غير صالح" });
        }

        assertPasswordMatchesPolicy(input.newPassword, {
          studentID: student.studentID,
          teacherUsername: student.teacherUsername,
        });

        const passwordHash = await hashPassword(input.newPassword);
        // Single-use enforcement: atomically match resetToken hash and clear it
        const updateRes = await db
          .update(students)
          .set({
            passwordHash,
            mustChangePassword: false,
            resetToken: null,
            resetTokenExpiry: null,
          })
          .where(and(eq(students.id, studentId), eq(students.resetToken, tokenSha256)));

        if (!updateRes[0] || updateRes[0].affectedRows === 0) {
          throw new TRPCError({ code: "FORBIDDEN", message: "الرابط منتهي الصلاحية أو غير صالح" });
        }

        return { success: true, message: "تم تغيير كلمة المرور بنجاح" };
      } catch (err) {
        rethrowOrWrapServerError("auth.resetPassword", err);
      }
    }),

  login: publicProcedure
    .input(z.object({ studentID: studentIdSchema, password: z.string().min(1) }).strict())
    .mutation(async ({ input }) => {
      try {
        const student = await getStudentByID(input.studentID);
        if (!student || student.role === "professor" || student.role === "admin") {
          await verifyPassword(input.password, DUMMY_BCRYPT_HASH);
          throw new TRPCError({ code: "UNAUTHORIZED", message: STUDENT_INVALID_CREDENTIALS_MSG });
        }

        const valid = student.passwordHash
          ? await verifyPassword(input.password, student.passwordHash)
          : (await verifyPassword(input.password, DUMMY_BCRYPT_HASH)) && false;

        if (!valid) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: STUDENT_INVALID_CREDENTIALS_MSG });
        }

        const regStatus = (student as any).registrationStatus;
        if (regStatus === "rejected") {
          throw new TRPCError({ code: "FORBIDDEN", message: `تم رفض طلب تسجيلك: ${(student as any).rejectionReason || "بدون سبب مسجل"}` });
        }
        if (regStatus === "suspended") {
          throw new TRPCError({ code: "FORBIDDEN", message: "تم تعليق حسابك، يرجى التواصل مع الإدارة" });
        }

        await updateStudent(student.id, {
          lastInteractionAt: new Date(),
          lastLoginAt: new Date(),
        });

        const emailVal = (student.email || "").trim().toLowerCase();
        const requiresEmailUpdate =
          !emailVal ||
          emailVal.endsWith("@placeholder.local") ||
          emailVal.endsWith("@temp.local") ||
          emailVal.endsWith("@example.com");

        return {
          success: true,
          token: generateToken(student.studentID!, student.id, student.role, "180d", student.moderatorPermissions, student.isModerator),
          requiresEmailUpdate,
          mustChangePassword: Boolean(student.mustChangePassword),
          student: {
            id: student.id,
            studentID: student.studentID,
            fullName: student.fullName,
            role: student.role,
            registrationStatus: student.registrationStatus,
            verificationStatus: student.verificationStatus,
            isAdmin: false,
            moderatorPermissions: student.moderatorPermissions || null,
            isModerator: student.isModerator,
            requiresEmailUpdate,
            mustChangePassword: Boolean(student.mustChangePassword),
          },
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.login", err);
      }
    }),

  loginStudent: publicProcedure
    .input(z.object({ studentID: studentIdSchema, password: z.string().min(1) }).strict())
    .mutation(async ({ input }) => {
      try {
        const student = await getStudentByID(input.studentID);
        if (!student || student.role === "professor" || student.role === "admin") {
          await verifyPassword(input.password, DUMMY_BCRYPT_HASH);
          throw new TRPCError({ code: "UNAUTHORIZED", message: STUDENT_INVALID_CREDENTIALS_MSG });
        }

        const valid = student.passwordHash
          ? await verifyPassword(input.password, student.passwordHash)
          : (await verifyPassword(input.password, DUMMY_BCRYPT_HASH)) && false;

        if (!valid) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: STUDENT_INVALID_CREDENTIALS_MSG });
        }

        if (student.registrationStatus === "rejected") {
          throw new TRPCError({ code: "FORBIDDEN", message: `تم رفض طلب تسجيلك: ${student.rejectionReason || "بدون سبب مسجل"}` });
        }
        if (student.registrationStatus === "suspended") {
          throw new TRPCError({ code: "FORBIDDEN", message: "تم تعليق حسابك، يرجى التواصل مع الإدارة" });
        }

        await updateStudent(student.id, {
          lastInteractionAt: new Date(),
          lastLoginAt: new Date(),
        });

        const emailVal = (student.email || "").trim().toLowerCase();
        const requiresEmailUpdate =
          !emailVal ||
          emailVal.endsWith("@placeholder.local") ||
          emailVal.endsWith("@temp.local") ||
          emailVal.endsWith("@example.com");

        return {
          success: true,
          token: generateToken(student.studentID!, student.id, student.role, "180d", student.moderatorPermissions, student.isModerator),
          requiresEmailUpdate,
          mustChangePassword: Boolean(student.mustChangePassword),
          student: {
            id: student.id,
            studentID: student.studentID,
            fullName: student.fullName,
            role: student.role,
            registrationStatus: student.registrationStatus,
            verificationStatus: student.verificationStatus,
            isAdmin: false,
            moderatorPermissions: student.moderatorPermissions || null,
            isModerator: student.isModerator,
            requiresEmailUpdate,
            mustChangePassword: Boolean(student.mustChangePassword),
          },
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.loginStudent", err);
      }
    }),

  /**
   * Professor login:
   * Uses unique `teacherUsername` + password (never enforces student 8-digit studentID rule).
   * Invite code is NOT required for login.
   */
  loginProfessor: publicProcedure
    .input(z.object({ teacherUsername: teacherUsernameSchema, password: z.string().min(1) }).strict())
    .mutation(async ({ input }) => {
      try {
        const INVALID_PROF_MSG = "معرّف الأستاذ أو كلمة المرور غير صحيحة";
        const prof = await getStudentByTeacherUsername(input.teacherUsername);
        if (!prof || prof.role !== "professor") {
          await verifyPassword(input.password, DUMMY_BCRYPT_HASH);
          throw new TRPCError({ code: "UNAUTHORIZED", message: INVALID_PROF_MSG });
        }

        const valid = prof.passwordHash
          ? await verifyPassword(input.password, prof.passwordHash)
          : (await verifyPassword(input.password, DUMMY_BCRYPT_HASH)) && false;

        if (!valid) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: INVALID_PROF_MSG });
        }

        if (prof.registrationStatus === "rejected") {
          throw new TRPCError({ code: "FORBIDDEN", message: `تم رفض الحساب: ${prof.rejectionReason || "بدون سبب مسجل"}` });
        }
        if (prof.registrationStatus === "suspended") {
          throw new TRPCError({ code: "FORBIDDEN", message: "تم تعليق حسابك، يرجى التواصل مع الإدارة" });
        }

        await updateStudent(prof.id, {
          lastInteractionAt: new Date(),
          lastLoginAt: new Date(),
        });

        return {
          success: true,
          token: generateToken(prof.teacherUsername!, prof.id, "professor", "180d", null, false),
          mustChangePassword: Boolean(prof.mustChangePassword),
          student: {
            id: prof.id,
            studentID: prof.teacherUsername,
            teacherUsername: prof.teacherUsername,
            fullName: prof.fullName,
            role: "professor" as const,
            registrationStatus: prof.registrationStatus,
            verificationStatus: prof.verificationStatus,
            isAdmin: false,
            isModerator: false,
            moderatorPermissions: null,
            mustChangePassword: Boolean(prof.mustChangePassword),
          },
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.loginProfessor", err);
      }
    }),

  /**
   * Change password for authenticated student/professor (required when `mustChangePassword === true`).
   */
  changePassword: studentProcedure
    .input(
      z.object({
        currentPassword: z.string().min(1, "يرجى إدخال كلمة المرور الحالية"),
        newPassword: passwordMinSchema,
      })
    )
    .mutation(async ({ input, ctx }) => {
      try {
        const account = await getStudentByDbId(ctx.student.studentDbId);
        if (!account || !account.passwordHash) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "بيانات الحساب غير صالحة" });
        }

        const currentValid = await verifyPassword(input.currentPassword, account.passwordHash);
        if (!currentValid) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "كلمة المرور الحالية غير صحيحة" });
        }

        if (input.currentPassword === input.newPassword) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "يجب أن تختلف كلمة المرور الجديدة عن كلمة المرور المؤقتة الحالية",
          });
        }

        assertPasswordMatchesPolicy(input.newPassword, {
          studentID: account.studentID,
          teacherUsername: account.teacherUsername,
        });

        const newHash = await hashPassword(input.newPassword);
        await updateStudent(account.id, {
          passwordHash: newHash,
          mustChangePassword: false,
          resetToken: null,
          resetTokenExpiry: null,
        });

        return { success: true, message: "تم تحديث كلمة المرور بنجاح" };
      } catch (err) {
        rethrowOrWrapServerError("auth.changePassword", err);
      }
    }),

  /**
   * Professor recovery when no email is registered:
   * NEVER claims an email was sent when no email exists. Records an audited request for Administration.
   */
  requestProfessorRecovery: publicProcedure
    .input(z.object({ teacherUsername: teacherUsernameSchema }))
    .mutation(async ({ input, ctx }) => {
      try {
        const prof = await getStudentByTeacherUsername(input.teacherUsername);
        const clientIp = getClientIp(ctx.req);

        if (prof && prof.role === "professor") {
          const hasVerifiedEmail =
            Boolean(prof.email) &&
            !prof.email!.toLowerCase().endsWith(".local") &&
            !prof.email!.toLowerCase().endsWith("@example.com");

          if (hasVerifiedEmail) {
            return {
              success: true,
              emailSent: false,
              requiresAdminAssistance: false,
              hasEmail: true,
              message: "هذا الحساب مرتبط ببريد إلكتروني، يمكنك استخدام خيار استعادة كلمة المرور عبر البريد الإلكتروني.",
            };
          }

          const db_inst = await getDb();
          if (db_inst) {
            await db_inst
              .insert(adminNotifications)
              .values({
                type: "SYSTEM_ERROR",
                title: "طلب استعادة كلمة مرور أستاذ (بدون بريد)",
                message: `طلب الأستاذ ${prof.fullName} (@${prof.teacherUsername} - ID:${prof.id}) استعادة كلمة المرور بدون بريد إلكتروني | IP: ${clientIp} | الوقت: ${new Date().toISOString()}`,
                referenceId: `prof-recovery:${prof.id}`,
              })
              .catch(() => {});
          }
        }

        // Never claim an email was sent when no email exists
        return {
          success: true,
          emailSent: false,
          requiresAdminAssistance: true,
          hasEmail: false,
          message:
            "لا يتم إرسال رابط بريد للحسابات غير المرتبطة ببريد إلكتروني. تم تسجيل طلبك لدى الإدارة؛ يرجى التواصل مع الإدارة لإصدار كلمة مرور مؤقتة.",
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.requestProfessorRecovery", err);
      }
    }),

  /**
   * Inspects a verified 10-minute Google onboarding ticket (display-only metadata for the UI).
   */
  inspectGoogleTicket: publicProcedure
    .input(z.object({ ticket: z.string().min(1) }))
    .query(({ input }) => {
      const identity = verifyGoogleOnboardingTicket(input.ticket);
      if (!identity) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "انتهت صلاحية جلسة التحقق من Google، حاول مجدداً" });
      }
      return {
        email: identity.email,
        name: identity.name,
      };
    }),

  /**
   * Exchanges a single-use 60-second code issued by `/api/auth/google/callback` for a Student session JWT.
   * Strictly rejects professors/admins and NEVER bypasses pending admin approval.
   */
  exchangeGoogleCode: publicProcedure
    .input(z.object({ code: z.string().min(1) }))
    .mutation(async ({ input }) => {
      try {
        const studentDbId = consumeGoogleLoginExchangeCode(input.code);
        if (!studentDbId) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "رمز مصادقة Google غير صالح أو منتهي الصلاحية" });
        }

        const student = await getStudentByDbId(studentDbId);
        if (!student || !student.googleId) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "الحساب المرتبط غير موجود" });
        }

        if (student.role !== "student") {
          throw new TRPCError({ code: "FORBIDDEN", message: GOOGLE_STUDENTS_ONLY_MSG });
        }
        if (student.registrationStatus === "rejected") {
          throw new TRPCError({ code: "FORBIDDEN", message: `تم رفض طلب تسجيلك: ${student.rejectionReason || "بدون سبب مسجل"}` });
        }
        if (student.registrationStatus === "suspended") {
          throw new TRPCError({ code: "FORBIDDEN", message: "تم تعليق حسابك، يرجى التواصل مع الإدارة" });
        }

        await updateStudent(student.id, {
          lastInteractionAt: new Date(),
          lastLoginAt: new Date(),
        });

        return {
          success: true,
          token: generateToken(student.studentID!, student.id, "student", "180d", student.moderatorPermissions, student.isModerator),
          student: {
            id: student.id,
            studentID: student.studentID,
            fullName: student.fullName,
            role: "student" as const,
            registrationStatus: student.registrationStatus,
            verificationStatus: student.verificationStatus,
            isAdmin: false,
            isModerator: student.isModerator,
            moderatorPermissions: student.moderatorPermissions || null,
          },
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.exchangeGoogleCode", err);
      }
    }),

  /**
   * Links a verified Google `sub` to an EXISTING student account.
   * Requires strict proof of ownership: 8-digit studentID + password (`bcrypt`).
   * Strictly rejects professors/admins (`403`) and preserves existing approval status.
   */
  linkGoogleAccount: publicProcedure
    .input(
      z.object({
        ticket: z.string().min(1),
        studentID: studentIdSchema,
        password: z.string().min(1),
      })
    )
    .mutation(async ({ input }) => {
      try {
        const identity = verifyGoogleOnboardingTicket(input.ticket);
        if (!identity) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "انتهت صلاحية جلسة التحقق من Google، حاول مجدداً" });
        }

        const student = await getStudentByID(input.studentID);
        if (!student) {
          await verifyPassword(input.password, DUMMY_BCRYPT_HASH);
          throw new TRPCError({ code: "UNAUTHORIZED", message: STUDENT_INVALID_CREDENTIALS_MSG });
        }

        if (student.role !== "student") {
          await verifyPassword(input.password, DUMMY_BCRYPT_HASH);
          throw new TRPCError({ code: "FORBIDDEN", message: GOOGLE_STUDENTS_ONLY_MSG });
        }

        const validPassword = student.passwordHash
          ? await verifyPassword(input.password, student.passwordHash)
          : (await verifyPassword(input.password, DUMMY_BCRYPT_HASH)) && false;

        if (!validPassword) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: STUDENT_INVALID_CREDENTIALS_MSG });
        }

        if (student.registrationStatus === "rejected" || student.registrationStatus === "suspended") {
          throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن ربط حساب مرفوض أو معلّق" });
        }

        const existingBySub = await getStudentByGoogleId(identity.sub);
        if (existingBySub && existingBySub.id !== student.id) {
          throw new TRPCError({ code: "CONFLICT", message: "حساب Google هذا مرتبط بحساب طالب آخر بالفعل" });
        }
        if (student.googleId && student.googleId !== identity.sub) {
          throw new TRPCError({ code: "CONFLICT", message: "حساب الطالب مرتبط مسبقاً بحساب Google آخر" });
        }

        await updateStudent(student.id, {
          googleId: identity.sub,
          lastInteractionAt: new Date(),
          lastLoginAt: new Date(),
        });

        return {
          success: true,
          token: generateToken(student.studentID!, student.id, "student", "180d", student.moderatorPermissions, student.isModerator),
          student: {
            id: student.id,
            studentID: student.studentID,
            fullName: student.fullName,
            role: "student" as const,
            registrationStatus: student.registrationStatus,
            verificationStatus: student.verificationStatus,
            isAdmin: false,
            isModerator: student.isModerator,
            moderatorPermissions: student.moderatorPermissions || null,
          },
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.linkGoogleAccount", err);
      }
    }),

  /**
   * Registers a brand-new student account linked to a verified Google `sub`.
   * Enforces: 8-digit studentID, server-fixed role="student", and standard pending approval policy.
   */
  registerStudentWithGoogle: publicProcedure
    .input(
      z
        .object({
          ticket: z.string().min(1),
          studentID: studentIdSchema,
          fullName: z.string().trim().min(1, "يرجى إدخال الاسم الكامل"),
          password: passwordMinSchema,
        })
        .strict()
    )
    .mutation(async ({ input }) => {
      try {
        const identity = verifyGoogleOnboardingTicket(input.ticket);
        if (!identity) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "انتهت صلاحية جلسة التحقق من Google، حاول مجدداً" });
        }

        assertPasswordMatchesPolicy(input.password, { studentID: input.studentID });

        const existingBySub = await getStudentByGoogleId(identity.sub);
        if (existingBySub) {
          throw new TRPCError({ code: "CONFLICT", message: "حساب Google هذا مرتبط بحساب طالب مسجل بالفعل" });
        }

        const existingById = await getStudentByID(input.studentID);
        if (existingById) {
          throw new TRPCError({ code: "CONFLICT", message: "رقم القيد مسجل مسبقاً — استخدم خيار ربط حساب موجود مع كلمة المرور" });
        }

        const existingByEmail = await getStudentByEmail(identity.email);
        if (existingByEmail) {
          throw new TRPCError({ code: "CONFLICT", message: "البريد الإلكتروني مسجل مسبقاً — استخدم خيار ربط حساب موجود لإثبات الملكية" });
        }

        const passwordHash = await hashPassword(input.password);
        await createStudent(
          input.studentID,
          passwordHash,
          sanitize(input.fullName),
          null,
          null,
          "student",
          sanitize(identity.email),
          {
            googleId: identity.sub,
            teacherUsername: null,
            mustChangePassword: false,
            registrationStatus: "pending",
            verificationStatus: "PENDING",
            isApproved: false,
          }
        );

        const created = await getStudentByID(input.studentID);
        if (!created) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: GENERIC_SERVER_ERROR_MSG });

        const db_inst = await getDb();
        if (db_inst) {
          await db_inst
            .insert(adminNotifications)
            .values({
              type: "NEW_STUDENT",
              title: "طالب جديد ينتظر المراجعة (Google)",
              message: `انضم الطالب ${sanitize(input.fullName)} (${input.studentID}) عبر Google وهو بانتظار الاعتماد.`,
              referenceId: created.id.toString(),
            })
            .catch(() => {});
        }

        return {
          success: true,
          token: generateToken(created.studentID!, created.id, "student", "180d", null, false),
          message: "تم إنشاء حسابك وربطه بـ Google بنجاح. حسابك قيد مراجعة الإدارة لاعتماد كامل الصلاحيات.",
          student: {
            id: created.id,
            studentID: created.studentID,
            fullName: created.fullName,
            role: "student" as const,
            registrationStatus: created.registrationStatus,
            verificationStatus: created.verificationStatus,
            isAdmin: false,
            isModerator: false,
            moderatorPermissions: null,
          },
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.registerStudentWithGoogle", err);
      }
    }),

  /**
   * Direct authenticated Google link endpoint (strictly rejects professors & admins).
   */
  linkGoogleForCurrentUser: studentProcedure
    .input(z.object({ ticket: z.string().min(1), password: z.string().min(1) }))
    .mutation(async ({ input, ctx }) => {
      try {
        if (ctx.student.role !== "student") {
          throw new TRPCError({ code: "FORBIDDEN", message: GOOGLE_STUDENTS_ONLY_MSG });
        }
        const identity = verifyGoogleOnboardingTicket(input.ticket);
        if (!identity) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "انتهت صلاحية جلسة التحقق من Google، حاول مجدداً" });
        }
        const student = await getStudentByDbId(ctx.student.studentDbId);
        if (!student || student.role !== "student") {
          throw new TRPCError({ code: "FORBIDDEN", message: GOOGLE_STUDENTS_ONLY_MSG });
        }
        const valid = student.passwordHash
          ? await verifyPassword(input.password, student.passwordHash)
          : false;
        if (!valid) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: STUDENT_INVALID_CREDENTIALS_MSG });
        }
        const existingBySub = await getStudentByGoogleId(identity.sub);
        if (existingBySub && existingBySub.id !== student.id) {
          throw new TRPCError({ code: "CONFLICT", message: "حساب Google هذا مرتبط بحساب آخر بالفعل" });
        }
        await updateStudent(student.id, { googleId: identity.sub });
        return { success: true, message: "تم ربط حساب Google بنجاح" };
      } catch (err) {
        rethrowOrWrapServerError("auth.linkGoogleForCurrentUser", err);
      }
    }),

  updateEmail: studentProcedure
    .input(z.object({ email: z.string().email("يجب إدخال بريد إلكتروني صحيح") }))
    .mutation(async ({ input, ctx }) => {
      try {
        const id = ctx.student.studentDbId;
        if (typeof id !== "number" || id <= 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "معرف غير صالح" });
        }
        const normalized = sanitize(input.email.trim().toLowerCase());
        const existing = await getStudentByEmail(normalized);
        if (existing && existing.id !== id) {
          throw new TRPCError({ code: "CONFLICT", message: "البريد الإلكتروني مسجل مسبقاً" });
        }
        await updateStudent(id, { email: normalized });
        return { success: true };
      } catch (err) {
        rethrowOrWrapServerError("auth.updateEmail", err);
      }
    }),


  adminLogin: publicProcedure
    .input(
      z.object({
        username: z.string(),
        password: z.string(),
        totpCode: z.string().optional().default(""),
      })
    )
    .mutation(async ({ input, ctx }) => {
      try {
        const expectedUsername = (process.env.ADMIN_USERNAME || "admin").trim();
        const passwordHash = process.env.ADMIN_PASSWORD_HASH?.trim() || "";
        const totpSecret = process.env.ADMIN_TOTP_SECRET?.trim() || "";
        const clientIp = getClientIp(ctx.req);
        const timestampIso = new Date().toISOString();

        // Evaluate all factors in constant time so timing never leaks which factor failed
        const usernameOk = constantTimeStringEqual(input.username.trim(), expectedUsername);
        const passwordOk = await verifyPassword(input.password, passwordHash);
        const totpOk = await verifyAdminTotpOrBackupCode(input.totpCode, totpSecret, {
          commitReplay: usernameOk && passwordOk,
        });

        const isSuccess = usernameOk && passwordOk && totpOk;

        // Audit log every admin login attempt in adminNotifications (never logging password or TOTP)
        try {
          const db_inst = await getDb();
          if (db_inst) {
            await db_inst.insert(adminNotifications).values({
              type: "SYSTEM_ERROR",
              title: isSuccess ? "دخول ناجح للمدير العام" : "محاولة دخول فاشلة للمدير العام",
              message: `الحالة: ${isSuccess ? "نجاح" : "فشل"} | IP: ${clientIp} | الوقت: ${timestampIso}`,
              referenceId: "admin-auth",
            });
          }
        } catch (logErr: any) {
          console.warn("⚠️ [AdminAuthAudit] Failed to persist audit notification:", logErr?.message || logErr);
        }

        if (!isSuccess) {
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: ADMIN_INVALID_CREDENTIALS_MSG,
          });
        }

        return {
          success: true,
          token: generateAdminToken(expectedUsername, "2h"),
          student: {
            id: -1,
            studentID: expectedUsername,
            fullName: "المدير العام",
            role: "admin",
            isAdmin: true,
          },
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.adminLogin", err);
      }
    }),

  me: optionalStudentProcedure.query(async ({ ctx }) => {
    if (!ctx.student) return null;

    // Admin bypass: adminLogin issues tokens with studentDbId = -1
    // These don't exist in the DB, so handle them directly from JWT claims
    if (ctx.student.studentDbId === -1 && ctx.student.role === "admin") {
      return {
        ...ctx.student,
        id: -1,
        fullName: "المدير العام",
        onboardingCompleted: true,
        enrolledCourses: [],
        verificationStatus: "VERIFIED",
        coursesUpdatedAt: null,
        petals: 0,
        registrationStatus: "approved",
        rejectionReason: null,
        moderatorPermissions: null,
        isModerator: false,
        isAdmin: true,
      };
    }

    const student =
      typeof ctx.student.studentDbId === "number"
        ? await getStudentByDbId(ctx.student.studentDbId)
        : null;
    let parsedProfessorSubjects: string[] = [];
    try {
      if (student?.professorSubjects) {
        parsedProfessorSubjects = JSON.parse(student.professorSubjects);
      }
    } catch {}
    return {
      ...ctx.student,
      teacherUsername: student?.teacherUsername ?? null,
      email: student?.email ?? null,
      hasGoogleLinked: Boolean(student?.googleId),
      mustChangePassword: Boolean(student?.mustChangePassword),
      fullName: student?.fullName || ctx.student.studentID,
      onboardingCompleted: student?.onboardingCompleted ?? false,
      enrolledCourses: student?.enrolledCourses ? JSON.parse(student.enrolledCourses) : [],
      verificationStatus: student?.verificationStatus || "PENDING",
      coursesUpdatedAt: student?.coursesUpdatedAt ?? null,
      petals: student?.petals ?? 0,
      registrationStatus: student?.registrationStatus ?? "pending",
      rejectionReason: student?.rejectionReason ?? null,
      moderatorPermissions: (student as any)?.moderatorPermissions ?? (ctx.student as any).moderatorPermissions ?? null,
      isModerator: student?.isModerator ?? false,
      isAdmin: false,
      professorOnboardingCompleted: student?.professorOnboardingCompleted ?? false,
      professorName: student?.professorName ?? null,
      professorSubjects: parsedProfessorSubjects,
    };
  }),

  switchProfile: studentProcedure
    .input(z.object({ targetProfile: z.enum(["student", "moderator"]) }))
    .mutation(async ({ input, ctx }) => {
      const student = await getStudentByDbId(ctx.student.studentDbId as number);
      if (!student) throw new TRPCError({ code: "NOT_FOUND" });

      if (student.role === "professor") {
        throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن تبديل دور حساب الأستاذ" });
      }

      if (input.targetProfile === "moderator" && !student.isModerator) {
        throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك حساب إشراف" });
      }

      // Strictly only toggles between "moderator" (when student.isModerator is true) and "student"; NEVER "admin"
      const sessionRole = input.targetProfile === "moderator" ? "moderator" : "student";

      return {
        success: true,
        token: generateToken(student.studentID!, student.id, sessionRole, "180d", student.moderatorPermissions, student.isModerator),
        role: sessionRole
      };
    }),


  logout: publicProcedure.mutation(async () => ({ success: true })),

  checkSemesterStatus: studentProcedure.mutation(async ({ ctx }) => {
    if (typeof ctx.student.studentDbId !== "number")
      throw new TRPCError({ code: "BAD_REQUEST" });
    await updateStudent(ctx.student.studentDbId, { coursesUpdatedAt: new Date() });
    return { success: true };
  }),

  resetMyCourses: studentProcedure.mutation(async ({ ctx }) => {
    if (typeof ctx.student.studentDbId !== "number")
      throw new TRPCError({ code: "BAD_REQUEST" });
    await updateStudent(ctx.student.studentDbId, {
      enrolledCourses: null,
      onboardingCompleted: false,
      coursesUpdatedAt: new Date(),
    });
    return { success: true };
  }),

  resetSemester: studentProcedure.mutation(async ({ ctx }) => {
    await updateStudent(ctx.student.studentDbId as number, {
      enrolledCourses: null,
      onboardingCompleted: false,
      coursesUpdatedAt: new Date(),
    });
    return { success: true };
  }),

});

import { collectionsRouter } from "./routers/collectionsRouter";
import { reviewsRouter } from "./routers/reviewsRouter";
import { citationsRouter } from "./routers/citationsRouter";
import { analyticsRouter } from "./routers/analyticsRouter";
import { notificationsRouter } from "./routers/notificationsRouter";
import { commentsRouter } from "./routers/comments.ts";
import { professorRouter } from "./routers/professor";
export const appRouter = router({
  system: systemRouter,
  auth: authRouter,

  admin: router({
    generateInvites: adminProcedure
      .input(
        z.object({
          count: z.number().int().min(1).max(100),
          expiresInDays: z.number().int().min(1).max(MAX_INVITE_EXPIRY_DAYS).default(DEFAULT_INVITE_EXPIRY_DAYS),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { professorInviteCodes } = await import("../drizzle/schema");

        const plaintextCodes = generateUniqueInviteCodeBatch(input.count);
        const expiresAt = computeInviteExpiryDate(input.expiresInDays);
        const adminUsername = ctx.student.studentID || "admin";

        // Store ONLY SHA-256 hash + safe prefix in DB; NEVER store or log plaintext code
        await db_inst.insert(professorInviteCodes).values(
          plaintextCodes.map((rawCode) => ({
            code: null,
            codeHash: hashInviteCode(rawCode),
            codePrefix: extractInviteCodePrefix(rawCode),
            status: "active" as const,
            expiresAt,
            createdByAdmin: adminUsername,
          }))
        );

        await db_inst
          .insert(adminNotifications)
          .values({
            type: "NEW_STUDENT",
            title: "تدقيق: إنشاء أكواد دعوة للأساتذة",
            message: `أنشأ المدير (${adminUsername}) عدد ${plaintextCodes.length} كود دعوة جديد للأساتذة (تنتهي في ${expiresAt.toISOString()}).`,
            referenceId: "admin-invites",
          })
          .catch(() => {});

        // Plaintext codes are returned ONCE to the admin in this response only
        return {
          success: true,
          codes: plaintextCodes,
          expiresAt: expiresAt.toISOString(),
        };
      }),

    listAllInvites: adminProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { professorInviteCodes, students } = await import("../drizzle/schema");
      const { eq, desc } = await import("drizzle-orm");

      const records = await db_inst
        .select({
          id: professorInviteCodes.id,
          codePrefix: professorInviteCodes.codePrefix,
          status: professorInviteCodes.status,
          expiresAt: professorInviteCodes.expiresAt,
          createdByAdmin: professorInviteCodes.createdByAdmin,
          createdAt: professorInviteCodes.createdAt,
          usedAt: professorInviteCodes.usedAt,
          revokedAt: professorInviteCodes.revokedAt,
          studentName: students.fullName,
          teacherUsername: students.teacherUsername,
        })
        .from(professorInviteCodes)
        .leftJoin(students, eq(professorInviteCodes.usedByStudentId, students.id))
        .orderBy(desc(professorInviteCodes.createdAt));

      const now = Date.now();
      return records.map((r) => ({
        ...r,
        codePrefix: r.codePrefix || "PROF-****…",
        isExpired: Boolean(r.expiresAt && new Date(r.expiresAt).getTime() <= now),
      }));
    }),

    revokeInvite: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { professorInviteCodes } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");

        await db_inst
          .update(professorInviteCodes)
          .set({ status: "revoked", revokedAt: new Date() })
          .where(and(eq(professorInviteCodes.id, input.id), eq(professorInviteCodes.status, "active")));

        return { success: true };
      }),

    /**
     * Admin-assisted password recovery for professors (especially when no email is registered).
     * - Verifies target strictly has `role === "professor"`.
     * - Issues high-entropy one-time temporary password via `crypto.randomBytes`.
     * - Sets `mustChangePassword = true` so professor MUST choose a new password on next login.
     * - Audits the operation in `adminNotifications` (NEVER logging the temporary password).
     */
    issueProfessorTemporaryPassword: adminProcedure
      .input(z.object({ professorId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });

        const target = await getStudentByDbId(input.professorId);
        if (!target || target.role !== "professor") {
          throw new TRPCError({ code: "NOT_FOUND", message: "حساب الأستاذ غير موجود" });
        }

        const temporaryPassword = `Tmp-${crypto.randomBytes(12).toString("base64url")}`;
        const passwordHash = await hashPassword(temporaryPassword);

        await updateStudent(target.id, {
          passwordHash,
          mustChangePassword: true,
          resetToken: null,
          resetTokenExpiry: null,
        });

        const clientIp = getClientIp(ctx.req);
        const adminUsername = ctx.student.studentID || "admin";
        const db_inst = await getDb();
        if (db_inst) {
          await db_inst
            .insert(adminNotifications)
            .values({
              type: "SYSTEM_ERROR",
              title: "تدقيق: إصدار كلمة مرور مؤقتة لأستاذ",
              message: `أصدر المدير (${adminUsername}) كلمة مرور مؤقتة للأستاذ ${target.fullName} (@${target.teacherUsername || target.id}) مع إلزام التغيير عند الدخول | IP: ${clientIp} | الوقت: ${new Date().toISOString()}`,
              referenceId: `prof-temp-pass:${target.id}`,
            })
            .catch(() => {});
        }

        // Returned ONCE to the admin; never persisted or logged in plaintext
        return {
          success: true,
          professorId: target.id,
          teacherUsername: target.teacherUsername,
          fullName: target.fullName,
          temporaryPassword,
          mustChangePassword: true,
        };
      }),

    /**
     * Admin-assisted password recovery for students (alternative to email recovery):
     * - Verifies target is a student (or student-moderator) and NOT admin/professor.
     * - Issues high-entropy one-time temporary password via `crypto.randomBytes`.
     * - Sets `mustChangePassword = true` so student MUST set a personal password on next login.
     * - Audits the operation in `adminNotifications` (NEVER logging or persisting the temporary password).
     */
    issueStudentTemporaryPassword: adminProcedure
      .input(z.object({ studentDbId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });

        const target = await getStudentByDbId(input.studentDbId);
        if (!target || (target.role !== "student" && target.role !== "moderator")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "حساب الطالب غير موجود" });
        }
        if (target.registrationStatus === "rejected" || target.registrationStatus === "suspended") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "لا يمكن إصدار كلمة مرور مؤقتة لحساب مرفوض أو معلّق",
          });
        }

        const temporaryPassword = `Tmp-${crypto.randomBytes(12).toString("base64url")}`;
        const passwordHash = await hashPassword(temporaryPassword);

        await updateStudent(target.id, {
          passwordHash,
          mustChangePassword: true,
          resetToken: null,
          resetTokenExpiry: null,
        });

        const clientIp = getClientIp(ctx.req);
        const adminUsername = ctx.student.studentID || "admin";
        const db_inst = await getDb();
        if (db_inst) {
          await db_inst
            .insert(adminNotifications)
            .values({
              type: "SYSTEM_ERROR",
              title: "تدقيق: إصدار كلمة مرور مؤقتة لطالب",
              message: `أصدر المدير (${adminUsername}) كلمة مرور مؤقتة للطالب ${target.fullName} (رقم القيد: ${target.studentID || target.id}) مع إلزام التغيير عند الدخول | IP: ${clientIp} | الوقت: ${new Date().toISOString()}`,
              referenceId: `student-temp-pass:${target.id}`,
            })
            .catch(() => {});
        }

        // Returned ONCE to the admin; never persisted or logged in plaintext
        return {
          success: true,
          studentDbId: target.id,
          studentID: target.studentID,
          fullName: target.fullName,
          temporaryPassword,
          mustChangePassword: true,
        };
      }),
    getDashboardStats: adminProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      return await getAdminStats();
    }),
    getSystemStats: adminProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      return await getAdvancedSystemStats();
    }),
    getAllFiles: adminProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      const active = await getAllFilesWithUploader();
      const trashed = await getDeletedAcademicFiles();
      return [
        ...active.map((f) => ({ ...f, deletedAt: null as Date | null })),
        ...trashed,
      ];
    }),
    getAllStudents: adminProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      return await getAllStudents();
    }),
    exportStudentsXlsx: adminProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      const allStudents = await getAllStudents();
      const safeRows = allStudents.map((s) => toSafeStudentExportRow(s));
      const xlsxBuffer = buildStudentsXlsxBuffer(safeRows);
      return {
        fileName: `gita-students-${new Date().toISOString().slice(0, 10)}.xlsx`,
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        columns: ["id", "الاسم", "رقم القيد", "الإيميل", "التخصص", "التاريخ"],
        count: safeRows.length,
        base64: xlsxBuffer.toString("base64"),
      };
    }),
    verifyStudent: adminProcedure
      .input(
        z.object({
          studentDbId: z.number(),
          status: z.enum(["PENDING", "VERIFIED", "REJECTED"]),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Database connection failed",
          });

        if (input.status === "REJECTED") {
          await archiveAndReleaseStudentIdentifiers(input.studentDbId, {
            verificationStatus: "REJECTED",
            registrationStatus: "rejected",
            isApproved: false,
          });
        } else if (input.status === "VERIFIED") {
          await db_inst
            .update(students)
            .set({
              verificationStatus: "VERIFIED",
              registrationStatus: "approved",
              isApproved: true,
              approvedAt: new Date(),
              approvedBy:
                typeof ctx.student.studentDbId === "number" && ctx.student.studentDbId > 0
                  ? ctx.student.studentDbId
                  : null,
            })
            .where(eq(students.id, input.studentDbId));
        } else {
          await db_inst
            .update(students)
            .set({
              verificationStatus: "PENDING",
              registrationStatus: "pending",
              isApproved: false,
            })
            .where(eq(students.id, input.studentDbId));
        }

        return { success: true, message: "تم تحديث حالة الطالب بنجاح" };
      }),
    deleteFileAdmin: adminProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        await deleteAcademicFile(input.fileId);
        return { success: true };
      }),
    restoreFile: adminProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        await resetAcademicFileReports(input.fileId);
        return { success: true };
      }),
    restoreDeletedFile: adminProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        await restoreAcademicFile(input.fileId);
        return { success: true };
      }),
    hardDeleteFile: adminProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        
        // 1. Get file metadata to get the key
        const file = await getAcademicFileById(input.fileId);
        if (file && file.fileKey) {
          // 2. Delete physically from disk
          await storageDelete(file.fileKey);
        }

        // 3. Delete from database
        await hardDeleteAcademicFile(input.fileId);
        return { success: true };
      }),
    resetAllStudentsCourses: adminProcedure.mutation(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      await resetAllStudentsCourses();
      return { success: true };
    }),
    resetSingleStudentCourses: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        await resetStudentCourses(input.id);
        return { success: true };
      }),
    deleteStudent: adminProcedure
      .input(z.object({ studentDbId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        await deleteStudentFromDb(input.studentDbId);
        return { success: true };
      }),
    updateModeratorStatus: adminProcedure
      .input(z.object({ studentDbId: z.number(), isModerator: z.boolean() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

        if (input.isModerator) {
          const modCountResult = await db_inst
            .select({ count: sql<number>`count(*)` })
            .from(students)
            .where(and(eq(students.isModerator, true), isNull(students.deletedAt)));
          
          const currentCount = modCountResult[0]?.count || 0;
          if (currentCount >= 5) {
            throw new TRPCError({ 
              code: "FORBIDDEN", 
              message: "لا يمكنك إضافة أكثر من 5 مشرفين كحد أقصى. يرجى إزالة مشرف آخر أولاً." 
            });
          }
        }

        await db_inst
          .update(students)
          .set({ 
            isModerator: input.isModerator,
            role: input.isModerator ? "moderator" : "student" // Also update system role to match for legacy compat
          })
          .where(eq(students.id, input.studentDbId));
        return { success: true };
      }),
    bulkUploadFiles: adminProcedure
      .input(
        z.object({
          files: z.array(
            z.object({
              fileName: z.string(),
              fileContent: z.string(),
              mimeType: z.string(),
            })
          ),
          metadata: z.object({
            fileType: z.string(),
            subject: z.string(),
            year: z.number(),
            semester: z.string(),
            doctorName: z.string(),
          }),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const adminId = ctx.student.studentDbId;
        if (typeof adminId !== "number" && adminId !== "super-admin") {
          throw new TRPCError({ code: "BAD_REQUEST", message: `ID غير صالح: ${typeof adminId}` });
        }
        const numericAdminId = (adminId as string | number) === "super-admin" ? -1 : (adminId as number);

        const academicYear = `${input.metadata.year}-${input.metadata.year + 1}`;
        let count = 0;
        let skipped = 0;
        for (const f of input.files) {
          const buf = Buffer.from(f.fileContent, "base64");
          
          // ✅ Server-Side Magic Number Validation
          const detectedType = await fileTypeFromBuffer(buf);
          if (detectedType) {
            const forbiddenMimes = ["application/x-msdownload", "application/x-executable", "application/x-sh", "application/x-bat", "application/vnd.microsoft.portable-executable"];
            if (forbiddenMimes.includes(detectedType.mime)) {
              throw new TRPCError({ code: "BAD_REQUEST", message: `الملف المرفوع غير مسموح به أمنياً: ${f.fileName}` });
            }
          }

          const fileHash = crypto.createHash("sha256").update(buf).digest("hex");
          const dup = await getFileByHash(fileHash);
          if (dup) {
            skipped++;
            continue;
          }
          const store = await storagePut(`admin-seed/${f.fileName}`, buf, f.mimeType);
          await createAcademicFile({
            fileName: f.fileName,
            fileType: input.metadata.fileType,
            subject: input.metadata.subject,
            year: input.metadata.year,
            semester: input.metadata.semester,
            doctorName: input.metadata.doctorName,
            academicYear,
            mimeType: f.mimeType,
            fileKey: store.key,
            fileUrl: store.url,
            fileHash,
            fileSize: buf.length,
            uploadedByStudentID: numericAdminId,
            courseCode: input.metadata.subject.split(" - ")[0] || undefined,
            description: undefined,
            lectureNumber: null,
            isApproved: true,
            status: "approved",
            approvedAt: new Date(),
          } as Parameters<typeof createAcademicFile>[0]);
          count++;
        }
        return { count, skipped };
      }),

    // --- MODERATOR & APPROVAL ENDPOINTS ---
    
    getPendingStudents: moderatorProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin && (ctx.student.role as string) !== "moderator") throw new TRPCError({ code: "FORBIDDEN" });
       
      // Granular check: moderators need can_approve_students permission
      if (!ctx.student.isAdmin) {
        let perms: any = {};
        try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
        if (!perms.can_approve_students) throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية عرض طلبات التسجيل" });
      }

      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      
      const pending = await db_inst.select().from(students).where(and(eq(students.registrationStatus, 'pending'), isNull(students.deletedAt)));
      
      if (ctx.student.isAdmin) return pending;
      
      // Sanitized data for moderators — never expose studentID or email
      return pending.map(s => ({
        id: s.id,
        fullName: s.fullName,
        role: s.role,
        registrationStatus: s.registrationStatus,
        createdAt: s.createdAt,
        studentID: undefined as string | undefined,
      }));
    }),

    approveStudent: moderatorProcedure
      .input(z.object({ userId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin && (ctx.student.role as string) !== "moderator") throw new TRPCError({ code: "FORBIDDEN" });
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_approve_students) throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية قبول الطلاب" });
        }
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        await db_inst.update(students).set({
          registrationStatus: 'approved',
          verificationStatus: 'VERIFIED',
          isApproved: true,
          approvedAt: new Date(),
          approvedBy: typeof ctx.student.studentDbId === 'number' && ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null
        }).where(eq(students.id, input.userId));
        return { success: true, message: "تم قبول الطالب بنجاح" };
      }),

    rejectStudent: moderatorProcedure
      .input(z.object({ userId: z.number(), reason: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin && (ctx.student.role as string) !== "moderator") throw new TRPCError({ code: "FORBIDDEN" });
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_approve_students) throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية رفض الطلاب" });
        }
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

        // Archive studentID/email/googleId and free unique constraints so another registration can reuse them
        await archiveAndReleaseStudentIdentifiers(input.userId, {
          registrationStatus: "rejected",
          verificationStatus: "REJECTED",
          isApproved: false,
          rejectionReason: input.reason,
        });
        return { success: true, message: "تم رفض طلب التسجيل وتحرير رقم القيد والبريد الإلكتروني" };
      }),

    getPendingFiles: moderatorProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin && (ctx.student.role as string) !== "moderator") throw new TRPCError({ code: "FORBIDDEN" });
      if (!ctx.student.isAdmin) {
        let perms: any = {};
        try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
        if (!perms.can_approve_files && !perms.can_view_files) throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية عرض الملفات" });
      }
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      
      return await db_inst.select().from(academicFiles).where(eq(academicFiles.status, 'pending'));
    }),

    approveFile: moderatorProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin && (ctx.student.role as string) !== "moderator") throw new TRPCError({ code: "FORBIDDEN" });
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_approve_files) throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية قبول الملفات" });
        }
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        const updateResult = await db_inst.update(academicFiles).set({
          status: 'approved',
          isApproved: true,
          approvedAt: new Date(),
          approvedBy: typeof ctx.student.studentDbId === 'number' && ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null
        }).where(and(eq(academicFiles.id, input.fileId), eq(academicFiles.status, 'pending')));

        if (updateResult[0].affectedRows > 0) {
           const fileToApprove = await db_inst.select().from(academicFiles).where(eq(academicFiles.id, input.fileId)).limit(1);
           if (fileToApprove[0] && fileToApprove[0].uploadedByStudentID != null) {
              const studentInfo = await db_inst.select().from(students).where(eq(students.id, fileToApprove[0].uploadedByStudentID)).limit(1);
              if (studentInfo[0]) {
                await db_inst.update(students).set({ petals: studentInfo[0].petals + 1 }).where(eq(students.id, studentInfo[0].id));
                // Add notification
                const { notifications } = await import("../drizzle/schema");
                await db_inst.insert(notifications).values({
                  studentId: studentInfo[0].id,
                  type: 'file_approved',
                  title: `تمت الموافقة على ملفك 🎉`,
                  body: `تمت الموافقة على ملفك "${fileToApprove[0].fileName}" وهو متاح الآن للجميع!`,
                });
              }
           }
        }
        return { success: true, message: "تم قبول الملف ونشره للطلاب" };
      }),

    rejectFile: moderatorProcedure
      .input(z.object({ fileId: z.number(), reason: z.string().min(1) }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin && (ctx.student.role as string) !== "moderator") throw new TRPCError({ code: "FORBIDDEN" });
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_approve_files) throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية رفض الملفات" });
        }
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        const updateResult = await db_inst.update(academicFiles).set({
          status: 'rejected',
          rejectionReason: input.reason,
          rejectedAt: new Date(),
          rejectedBy: typeof ctx.student.studentDbId === 'number' && ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null
        }).where(eq(academicFiles.id, input.fileId));

        if (updateResult[0].affectedRows > 0) {
           const fileToReject = await db_inst.select().from(academicFiles).where(eq(academicFiles.id, input.fileId)).limit(1);
           if (fileToReject[0] && fileToReject[0].uploadedByStudentID != null) {
               const { notifications } = await import("../drizzle/schema");
               await db_inst.insert(notifications).values({
                 studentId: fileToReject[0].uploadedByStudentID,
                 type: 'file_rejected',
                 title: `تم رفض ملفك`,
                 body: `نأسف، تم رفض ملفك "${fileToReject[0].fileName}". السبب: ${input.reason}`,
               });
           }
        }
        return { success: true, message: "تم رفض الملف" };
      }),

    // --- SUPER ADMIN ONLY MODERATOR ENDPOINTS ---
    
    getAllModerators: adminProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      
      const mods = await db_inst.select().from(students).where(and(eq(students.role, 'moderator'), isNull(students.deletedAt)));
      return mods.map(m => ({
        ...m,
        email: m.email ? `${m.email.substring(0, 3)}***@***.com` : null
      }));
    }),
    
    createModerator: adminProcedure
      .input(z.object({
        name: z.string(),
        email: z.string().email(),
        password: z.string().min(8),
        permissions: z.any()
      }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        const passwordHash = await hashPassword(input.password);
        await db_inst.insert(students).values({
          fullName: sanitize(input.name),
          email: input.email,
          passwordHash: passwordHash,
          role: 'moderator',
          moderatorPermissions: JSON.stringify(input.permissions),
          verificationStatus: 'VERIFIED',
          registrationStatus: 'approved',
          isApproved: true,
          studentID: `MOD-${Date.now()}`
        } as any);
        return { success: true };
      }),

    updateModeratorPermissions: adminProcedure
      .input(z.object({ moderatorId: z.number(), permissions: z.any() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        await db_inst.update(students)
          .set({ moderatorPermissions: JSON.stringify(input.permissions) })
          .where(eq(students.id, input.moderatorId));
        return { success: true };
      }),

    toggleModeratorActive: adminProcedure
      .input(z.object({ moderatorId: z.number(), isActive: z.boolean() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        // Use isAccountLocked as the inverse of isActive
        await db_inst.update(students)
          .set({ isAccountLocked: !input.isActive })
          .where(eq(students.id, input.moderatorId));
        return { success: true };
      }),

    deleteModerator: adminProcedure
      .input(z.object({ moderatorId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        await deleteStudentFromDb(input.moderatorId);
        return { success: true };
      }),

    getNotifications: adminProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const { inArray, desc } = await import("drizzle-orm");
      const notifications = await db_inst
        .select()
        .from(adminNotifications)
        .where(inArray(adminNotifications.type, ['NEW_STUDENT', 'NEW_FILE', 'SYSTEM_ERROR']))
        .orderBy(desc(adminNotifications.createdAt))
        .limit(50);
      
      return notifications;
    }),

    markNotificationAsRead: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

        await db_inst
          .delete(adminNotifications)
          .where(eq(adminNotifications.id, input.id));
        return { success: true };
      }),

    markAllNotificationsAsRead: adminProcedure.mutation(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      await db_inst
        .delete(adminNotifications);
      return { success: true };
    }),
  }),

  announcements: router({
    create: moderatorProcedure
      .input(z.object({
        title: z.string().optional(),
        content: z.string().min(1),
        targetAudience: z.enum(["all", "students", "moderators"]).default("all")
      }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin && (ctx.student.role as string) !== "moderator") throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        // Dynamic import because schema was added
        const { announcements } = await import("../drizzle/schema");
        await db_inst.insert(announcements).values({
          title: input.title,
          content: input.content,
          targetAudience: input.targetAudience,
          createdBy: typeof ctx.student.studentDbId === 'number' ? ctx.student.studentDbId : -1,
        } as any);
        return { success: true };
      }),

    getAll: optionalStudentProcedure.query(async ({ ctx }) => {
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      
      const { announcements } = await import("../drizzle/schema");
      
      const role = ctx.student?.role || "student";
      const isAdmin = ctx.student?.isAdmin || false;
      
      let query = db_inst.select().from(announcements).where(eq(announcements.isActive, true));
      return await query;
    }),
  }),

  files: router({
    getMyPrivateFiles: studentProcedure.query(async ({ ctx }) => {
      const { getDb } = await import("./db");
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { academicFiles } = await import("../drizzle/schema");
      const { eq, and, desc } = await import("drizzle-orm");
      
      const files = await db_inst.select()
        .from(academicFiles)
        .where(
          and(
            eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId as number),
            eq(academicFiles.visibility, "private")
          )
        )
        .orderBy(desc(academicFiles.id));
      return files;
    }),
    makePublic: studentProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { academicFiles } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        
        const file = await getAcademicFileById(input.fileId);
        if (!file || file.uploadedByStudentID !== ctx.student.studentDbId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك صلاحية تعديل هذا الملف" });
        }
        
        await db_inst.update(academicFiles)
          .set({ visibility: "public", isApproved: false, status: "pending" })
          .where(eq(academicFiles.id, input.fileId));
        return { success: true };
      }),
    deleteMyPrivateFile: studentProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { academicFiles } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        
        const file = await getAcademicFileById(input.fileId);
        if (!file || file.uploadedByStudentID !== ctx.student.studentDbId || file.visibility !== "private") {
          throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك صلاحية لحذف هذا الملف" });
        }
        
        if (file.fileKey) {
          await storageDelete(file.fileKey);
        }
        
        await db_inst.delete(academicFiles).where(eq(academicFiles.id, input.fileId));
        return { success: true };
      }),
    list: optionalStudentProcedure
      .input(
        z.object({
          search: z.string().optional(),
          fileType: z.string().optional(),
          year: z.number().optional(),
          subject: z.string().optional(),
          subjects: z.string().optional(),
          doctorName: z.string().optional(),
          limit: z.number().default(20),
          offset: z.number().default(0),
        }).optional()
      )
      .query(async ({ input, ctx }) => {
        const viewerId =
          ctx.student && typeof ctx.student.studentDbId === "number"
            ? ctx.student.studentDbId
            : undefined;
        const files = await getAllAcademicFiles(
          false,
          viewerId,
          input?.limit ?? 12,
          input?.offset ?? 0,
          {
            search: input?.search,
            fileType: input?.fileType,
            year: input?.year,
            subject: input?.subject,
            subjects: input?.subjects ? input.subjects.split(",") : undefined,
            doctorName: input?.doctorName,
          }
        );
        let favSet = new Set<number>();
        if (typeof viewerId === "number") {
          const favs = await getStudentFavoritesFromDb(viewerId);
          favSet = new Set(favs.map((x) => x.id));
        }
        return files.map((f) => ({
          ...f,
          createdAt: f.createdAt.toISOString(),
          isFavorite: favSet.has(f.id),
        }));
      }),

    createUploadIntent: studentProcedure
      .input(
        z.object({
          fileName: z.string(),
          mimeType: z.string(),
          fileHash: z.string(),
          fileSize: z.number(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (!(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(input.mimeType)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "نوع الملف غير مدعوم" });
        }
        const isOffice = isOfficeUpload(input.mimeType, input.fileName);
        if (isOffice && input.fileSize >= MAX_OFFICE_FILE_SIZE_BYTES) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "حجم ملفات Office (docx/xlsx/pptx) يجب أن يكون أقل من 15 ميجابايت",
          });
        }
        if (input.fileSize <= 0 || input.fileSize > MAX_UPLOAD_SIZE_BYTES) {
           throw new TRPCError({ code: "BAD_REQUEST", message: "حجم الملف يتجاوز الحد المسموح به (50 ميجابايت)" });
        }
        
        const dupCheck = await getFileByHash(input.fileHash);
        if (dupCheck) {
          throw new TRPCError({ code: "CONFLICT", message: "هذا الملف موجود مسبقاً في الأرشيف" });
        }

        if (
          !ctx.student.isAdmin &&
          (ctx.student.verificationStatus !== "VERIFIED" || ctx.student.registrationStatus !== "approved")
        ) {
          throw new TRPCError({ code: "FORBIDDEN", message: "حسابك قيد المراجعة، لا يمكنك رفع الملفات حتى يتم الاعتماد من الإدارة." });
        }

        const safePrefix = `uploads/${ctx.student.studentDbId}/`;
        const { url, finalKey } = await storageGetSignedPutUrl(`${safePrefix}${input.fileName}`, input.mimeType, input.fileSize);
        return { uploadUrl: url, fileKey: finalKey };
      }),

    finalizeUpload: studentProcedure
      .input(
        z.object({
          fileName: z.string(),
          fileType: z.string(),
          subject: z.string(),
          courseCode: z.string().optional(),
          year: z.number(),
          semester: z.string(),
          doctorName: z.string(),
          academicYear: z.string(),
          mimeType: z.string(),
          fileKey: z.string(),
          fileHash: z.string(),
          fileSize: z.number(),
          description: z.string().optional(),
          lectureNumber: z.number().nullable().optional(),
          isPrivate: z.boolean().optional().default(false),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (
          !ctx.student.isAdmin &&
          (ctx.student.verificationStatus !== "VERIFIED" || ctx.student.registrationStatus !== "approved")
        ) {
          throw new TRPCError({ code: "FORBIDDEN", message: "حسابك قيد المراجعة، لا يمكنك إتمام رفع الملفات حتى يتم الاعتماد من الإدارة." });
        }

        // 1. Prefix Validation (Ensure they are not finalizing an arbitrary B2 key)
        const expectedPrefix = `uploads/${ctx.student.studentDbId}/`;
        if (!input.fileKey.startsWith(expectedPrefix)) {
           throw new TRPCError({ code: "BAD_REQUEST", message: "مسار الملف غير صحيح أو لا تملك صلاحية لرفعه" });
        }

        // 2. Head Object check on B2
        const headInfo = await storageHeadObject(input.fileKey);
        if (!headInfo.exists) {
           throw new TRPCError({ code: "NOT_FOUND", message: "لم يتم العثور على الملف الفعلي في التخزين، يرجى إعادة الرفع" });
        }
        if (headInfo.contentLength !== undefined && headInfo.contentLength !== input.fileSize) {
           await storageDelete(input.fileKey);
           throw new TRPCError({ code: "BAD_REQUEST", message: "حجم الملف لا يتطابق مع الحجم المرفوع فعلياً" });
        }
        if (headInfo.contentType !== undefined && headInfo.contentType !== input.mimeType) {
           await storageDelete(input.fileKey);
           throw new TRPCError({ code: "BAD_REQUEST", message: "نوع الملف الفعلي لا يطابق النوع المصرح به" });
        }

        // 2.b Inspect file binary type via `file-type`:
        // For Office files (docx/xlsx/pptx), require size < 15MB and read the ENTIRE file buffer.
        // For other allowed types (pdf, images), read only the first 4100 bytes.
        const isOffice = isOfficeUpload(input.mimeType, input.fileName);
        const actualSize = headInfo.contentLength ?? input.fileSize;
        if (isOffice && actualSize >= MAX_OFFICE_FILE_SIZE_BYTES) {
           await storageDelete(input.fileKey);
           throw new TRPCError({
             code: "BAD_REQUEST",
             message: "حجم ملفات Office (docx/xlsx/pptx) يجب أن يكون أقل من 15 ميجابايت لفحص المحتوى بالكامل، تم حذف الملف.",
           });
        }

        const magicResult = isOffice
          ? await withOfficeInspectionSlot(async () => {
              const inspectionBuffer = await storageGetFullObject(input.fileKey);
              return await verifyMagicBytes(inspectionBuffer, input.mimeType);
            })
          : await verifyMagicBytes(await storageGetFirstBytes(input.fileKey, 4100), input.mimeType);
        if (!magicResult.valid) {
           await storageDelete(input.fileKey);
           throw new TRPCError({
             code: "BAD_REQUEST",
             message: "محتوى الملف الفعلي (Magic Bytes) لا يطابق النوع المعلن، تم حذف الملف.",
           });
        }

        // 3. Dedup check (to protect against race conditions)
        const dupCheck = await getFileByHash(input.fileHash);
        if (dupCheck) {
           return { duplicate: true, existingFileId: dupCheck.id };
        }

        const descParts = [input.description, input.semester ? `الفصل: ${input.semester}` : ""].filter(
          Boolean
        );

        const userInDb = typeof ctx.student.studentDbId === "number" ? await getStudentByDbId(ctx.student.studentDbId) : null;
        const reallyIsAdmin = userInDb?.role === "admin";
        
        let visibility: "public" | "private" | "unlisted" = "public";
        let finalIsApproved = reallyIsAdmin;
        let finalStatus: "pending" | "approved" | "rejected" | "flagged" | "uploading" | "processing" | "failed" | "ready" = reallyIsAdmin ? "approved" : "pending";

        if (input.isPrivate) {
          const { getDb } = await import("./db");
          const db_inst = await getDb();
          if (db_inst) {
            const { academicFiles } = await import("../drizzle/schema");
            const { eq, and, sql } = await import("drizzle-orm");
            const result = await db_inst.select({ count: sql<number>`count(*)` })
              .from(academicFiles)
              .where(
                and(
                  eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId as number),
                  eq(academicFiles.visibility, "private")
                )
              );
            if (result[0].count >= 3) {
              throw new TRPCError({
                code: "FORBIDDEN",
                message: "لقد وصلت للحد المسموح للملفات الخاصة (الحد الأقصى: 3 ملفات). احذف ملفاً خاصاً لإضافة ملف آخر."
              });
            }
          }
          visibility = "private";
          finalIsApproved = true;
          finalStatus = "approved";
        }

        const fileUrl = `https://${process.env.B2_BUCKET_NAME}.s3.${process.env.B2_REGION}.backblazeb2.com/${input.fileKey}`;

        try {
          await createAcademicFile({
            fileName: input.fileName,
            fileType: input.fileType,
            subject: input.subject,
            courseCode: input.courseCode,
            year: input.year,
            doctorName: input.doctorName,
            academicYear: input.academicYear,
            mimeType: input.mimeType,
            fileKey: input.fileKey,
            fileUrl: fileUrl,
            fileHash: input.fileHash,
            fileSize: input.fileSize,
            description: descParts.length ? descParts.join("\n") : undefined,
            lectureNumber: input.lectureNumber ?? null,
            uploadedByStudentID: ctx.student.studentDbId as number,
            isApproved: reallyIsAdmin,
            status: reallyIsAdmin ? "approved" : "pending",
            failReason: null,
            source: ctx.student.role === "professor" ? "professor" : "student"
          } as Parameters<typeof createAcademicFile>[0]);

          const newFile = await getFileByHash(input.fileHash);
          const db = await getDb();
          
          if (newFile && (input.mimeType.startsWith("image/") || input.mimeType === "application/pdf")) {
             const { aiJobs } = await import("../drizzle/schema");
             await db.insert(aiJobs).values({
               fileId: newFile.id,
               status: "pending",
             } as any);
          }

          if (newFile && !reallyIsAdmin) {
            await db.insert(adminNotifications).values({
              type: "NEW_FILE",
              title: "ملف جديد بانتظار الاعتماد",
              message: `تم رفع ملف جديد بعنوان "${input.fileName}" في مادة ${input.subject} وهو بانتظار مراجعتك.`,
              referenceId: newFile.id.toString(),
            });
          }

          return { 
            success: true, 
            newStars: reallyIsAdmin ? 1 : 0,
            starGained: reallyIsAdmin
          };
        } catch (error: any) {
           console.error("Finalize upload DB error:", error);
           throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "فشل حفظ بيانات الملف، يرجى المحاولة مرة أخرى" });
        }
      }),

    edit: studentProcedure
      .input(
        z.object({
          fileId: z.number(),
          fileName: z.string().optional(),
          fileType: z.string().optional(),
          subject: z.string().optional(),
          doctorName: z.string().optional(),
          year: z.number().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });

        if (!ctx.student.isAdmin && file.uploadedByStudentID !== ctx.student.studentDbId) {
           throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك صلاحية تعديل بيانات هذا الملف" });
        }

        const updateData: any = {};
        if (input.fileName) updateData.fileName = input.fileName;
        if (input.fileType) updateData.fileType = input.fileType;
        if (input.subject) updateData.subject = input.subject;
        if (input.doctorName) updateData.doctorName = input.doctorName;
        if (input.year) updateData.year = input.year;

        await updateAcademicFile(input.fileId, updateData);

        return { success: true };
      }),

    acceptAiProposal: studentProcedure
      .input(z.object({ fileId: z.number(), notificationId: z.number(), proposal: z.string() }))
      .mutation(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file) throw new TRPCError({ code: "NOT_FOUND" });
        if (!ctx.student.isAdmin && file.uploadedByStudentID !== ctx.student.studentDbId) {
           throw new TRPCError({ code: "FORBIDDEN" });
        }
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        const newDesc = file.description ? `${file.description}\n\n[تحليل الذكاء الاصطناعي]: ${input.proposal}` : `[تحليل الذكاء الاصطناعي]: ${input.proposal}`;
        await updateAcademicFile(input.fileId, { description: newDesc });
        
        const { notifications } = await import("../drizzle/schema");
        await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, input.notificationId));
        
        return { success: true };
      }),

    approve: studentProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        await approveAcademicFile(input.fileId);
        return { success: true };
      }),

    analyzeDocument: studentProcedure
      .input(z.object({ fileData: z.string(), mimeType: z.string() }))
      .mutation(async ({ input }) => {
        // Limit base64 length (roughly 1MB) to prevent RAM exhaustion and timeouts
        if (input.fileData.length > 1.5 * 1024 * 1024) {
           throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "حجم الصورة كبير جداً للتحليل السريع." });
        }
        try {
          const result = await invokeLLM({
            messages: [
              {
                role: "user",
                content: [
                  {
                    type: "text",
                    text: "صف محتوى هذه الصورة الأكاديمي باختصار بالعربية (عنوان المادة أو الموضوع إن وجد).",
                  },
                  {
                    type: "image_url",
                    image_url: {
                      url: `data:${input.mimeType};base64,${input.fileData}`,
                    },
                  },
                ],
              },
            ],
          });
          const summary = extractAssistantText(result).trim();
          return { summary };
        } catch {
          return { summary: "" };
        }
      }),

    getExistingLectures: verifiedProcedure
      .input(
        z.object({
          subject: z.string(),
          doctorName: z.string(),
          academicYear: z.string(),
        })
      )
      .query(async ({ input }) => {
        return await getExistingLectureNumbers(
          input.subject,
          input.doctorName,
          input.academicYear
        );
      }),

    incrementViews: publicProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input }) => {
        await incrementFileViews(input.fileId);
        return { success: true };
      }),

    preview: publicProcedure
      .input(z.object({ fileId: z.number() }))
      .query(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });

        if (!file.isApproved || file.status !== "approved") {
          let isAllowed = false;
          const token = ctx.req?.headers?.authorization?.replace("Bearer ", "") || (ctx.req?.headers?.cookie?.match(/(?:^|;\s*)auth_token=([^;]*)/)?.[1]);
          if (token) {
            try {
              const payload = verifyToken(token) as any;
              if (payload && (payload.role === "admin" || payload.role === "moderator" || payload.isModerator || payload.openId === ENV.ownerOpenId || file.uploadedByStudentID === payload.studentDbId)) {
                isAllowed = true;
              }
            } catch (e) {}
          }
          if (!isAllowed) {
            throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بمعاينة ملف قيد المراجعة" });
          }
        }
        
        // No increment for preview
        const signedUrl = await storageGetSignedUrl(file.fileKey);
        
        if (!signedUrl) {
          throw new TRPCError({ 
            code: "INTERNAL_SERVER_ERROR", 
            message: "فشل في توليد رابط المعاينة، يرجى المحاولة لاحقاً" 
          });
        }

        return { 
          success: true, 
          url: signedUrl, 
          fileName: file.fileName 
        };
      }),

    download: publicProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });

        if (!file.isApproved || file.status !== "approved") {
          let isAllowed = false;
          const token = ctx.req?.headers?.authorization?.replace("Bearer ", "") || (ctx.req?.headers?.cookie?.match(/(?:^|;\s*)auth_token=([^;]*)/)?.[1]);
          if (token) {
            try {
              const payload = verifyToken(token) as any;
              if (payload && (payload.role === "admin" || payload.role === "moderator" || payload.isModerator || payload.openId === ENV.ownerOpenId || file.uploadedByStudentID === payload.studentDbId)) {
                isAllowed = true;
              }
            } catch (e) {}
          }
          if (!isAllowed) {
            throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بتحميل ملف قيد المراجعة" });
          }
        }
        
        await incrementFileDownloads(input.fileId);

        // توليد رابط موقع (Presigned URL) صالح لمدة ساعة من R2
        const signedUrl = await storageGetSignedUrl(file.fileKey);
        
        if (!signedUrl) {
          throw new TRPCError({ 
            code: "INTERNAL_SERVER_ERROR", 
            message: "فشل في توليد رابط التحميل، يرجى المحاولة لاحقاً" 
          });
        }

        return { 
          success: true, 
          url: signedUrl, 
          fileName: file.fileName 
        };
      }),


    myFiles: studentProcedure.query(async ({ ctx }) => {
      const rows = await getStudentFiles(ctx.student.studentDbId as number);
      return rows.map((f) => ({
        ...f,
        createdAt: f.createdAt.toISOString(),
      }));
    }),

    getFavorites: studentProcedure.query(async ({ ctx }) => {
      try {
        const rows = await getStudentFavoritesFromDb(ctx.student.studentDbId as number);
        return rows.map((f) => ({
          ...f,
          createdAt: f.createdAt.toISOString(),
        }));
      } catch (err) {
        console.error("Error fetching favorites:", err);
        return [];
      }
    }),
    toggleFavorite: studentProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        return await toggleFavoriteInDb(ctx.student.studentDbId as number, input.fileId);
      }),

    report: studentProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input }) => {
        await reportAcademicFile(input.fileId);
        return { success: true, message: "تم إرسال البلاغ بنجاح، سيقوم المشرفون بمراجعة الملف." };
      }),

    delete: studentProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "الملف غير موجود"
          });
        }

        // Check if user is owner or admin
        const isOwner = file.uploadedByStudentID === ctx.student.studentDbId;
        const isAdmin = ctx.student.isAdmin;

        if (!isOwner && !isAdmin) {
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "ليس لديك صلاحية لحذف هذا الملف"
          });
        }

        await deleteAcademicFile(input.fileId);
        return { success: true };
      }),
  }),



  stats: statsRouter,

  students: router({
    getMyCourses: studentProcedure.query(async ({ ctx }) => {
      const id = ctx.student.studentDbId;
      if (typeof id !== "number") throw new TRPCError({ code: "BAD_REQUEST" });
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      
      const { studentCourses } = await import("../drizzle/schema");
      const courses = await db_inst.select().from(studentCourses).where(eq(studentCourses.studentId, String(id)));
      return courses.map(c => c.courseId);
    }),

    addCourse: studentProcedure
      .input(z.object({ courseId: z.string() }))
      .mutation(async ({ input, ctx }) => {
        const id = ctx.student.studentDbId;
        if (typeof id !== "number") throw new TRPCError({ code: "BAD_REQUEST" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        const { studentCourses } = await import("../drizzle/schema");
        
        // Count current
        const current = await db_inst.select().from(studentCourses).where(eq(studentCourses.studentId, String(id)));
        if (current.length >= 6) throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكنك إضافة أكثر من 6 مواد" });
        
        // Check if exists
        if (current.some(c => c.courseId === input.courseId)) {
          return { success: true };
        }
        
        await db_inst.insert(studentCourses).values({
          studentId: String(id),
          courseId: input.courseId
        });
        
        // Also update JSON for backward compatibility
        const updatedCourses = [...current.map(c => c.courseId), input.courseId];
        await updateStudent(id, { enrolledCourses: JSON.stringify(updatedCourses), coursesUpdatedAt: new Date() });
        
        return { success: true };
      }),

    removeCourse: studentProcedure
      .input(z.object({ courseId: z.string() }))
      .mutation(async ({ input, ctx }) => {
        const id = ctx.student.studentDbId;
        if (typeof id !== "number") throw new TRPCError({ code: "BAD_REQUEST" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        const { studentCourses } = await import("../drizzle/schema");
        
        await db_inst.delete(studentCourses)
          .where(and(
            eq(studentCourses.studentId, String(id)),
            eq(studentCourses.courseId, input.courseId)
          ));
          
        const current = await db_inst.select().from(studentCourses).where(eq(studentCourses.studentId, String(id)));
        await updateStudent(id, { enrolledCourses: JSON.stringify(current.map(c => c.courseId)), coursesUpdatedAt: new Date() });
        
        return { success: true };
      }),

    getEnrolledCourses: studentProcedure.query(async ({ ctx }) => {
      const id = ctx.student.studentDbId;
      if (typeof id !== "number") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن تنفيذ هذه العملية بحساب الإدارة" });
      }
      const student = await getStudentByDbId(id);
      return student?.enrolledCourses ? JSON.parse(student.enrolledCourses) : [];
    }),
    completeOnboarding: studentProcedure
      .input(z.object({ enrolledCourses: z.any() }))
      .mutation(async ({ input, ctx }) => {
        const id = ctx.student.studentDbId;
        if (typeof id !== "number") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن تنفيذ هذه العملية بحساب الإدارة" });
        }
        const coursesStr = typeof input.enrolledCourses === 'string' 
          ? input.enrolledCourses 
          : JSON.stringify(input.enrolledCourses);

        await updateStudent(id, {
          enrolledCourses: coursesStr,
          onboardingCompleted: true,
          coursesUpdatedAt: new Date(),
        });
        return { success: true };
      }),
    saveEnrolledCourses: studentProcedure
      .input(z.array(z.string()).max(6))
      .mutation(async ({ input, ctx }) => {
        const id = ctx.student.studentDbId;
        if (typeof id !== "number") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن تنفيذ هذه العملية بحساب الإدارة" });
        }
        await updateStudent(id, {
          enrolledCourses: JSON.stringify(input),
          coursesUpdatedAt: new Date(),
        });
        return { success: true };
      }),
    resetSemester: studentProcedure.mutation(async ({ ctx }) => {
      const id = ctx.student.studentDbId;
      if (typeof id !== "number") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن تنفيذ هذه العملية بحساب الإدارة" });
      }
      await updateStudent(id, {
        enrolledCourses: null,
        onboardingCompleted: false,
        coursesUpdatedAt: new Date(),
      });
      return { success: true };
    }),
  }),

  notifications: notificationsRouter,
  collections: collectionsRouter,
  comments: commentsRouter,
  reviews: reviewsRouter,
  citations: citationsRouter,
  analytics: analyticsRouter,
  professor: professorRouter,
});

export type AppRouter = typeof appRouter;
