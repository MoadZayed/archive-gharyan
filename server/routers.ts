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
  reportAcademicFileByStudent,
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
  recordAuditLog,
  applyTrustedUploaderEventInDb,
  getAssignedSubjectsForProfessor,
  recordUserFileDownload,
  markUserProfessorNoteSeen,
  getStudentSelectedCoursesFromDb,
  syncStudentSelectedCoursesInDb,
  recordStudentFileViewInDb,
  getUserSeenNoteVersionsMap,
} from "./db";
import {
  normalizeModeratorPermissions,
  REPORT_REASON_CATEGORIES,
} from "../shared/moderationPolicy";
import {
  formatProfessorBadgeLabel,
  validateProfessorNote,
} from "../shared/professorPortal";
import { enforceProfessorHourlyPublishLimit } from "./_core/authRateLimit";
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
  storageDeleteStrict,
  storageGetSignedPutUrl,
  storageHeadObject,
  storageGetFirstBytes,
  storageGetFullObject,
  storageInspectObjectStream,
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
import { eq, ne, or, sql, and, isNull, desc, inArray } from "drizzle-orm";
import { academicFiles, students, studentCourses, adminNotifications, notifications, DEFAULT_COLLEGE_ID } from "../drizzle/schema";
import { serverCache } from "./cache";
import { getActiveColleges } from "./db";
import { permanentlyDeleteAcademicFile } from "./_core/fileStorageCleanup";
import {
  getPersonDeletionSummary,
  permanentlyDeletePerson,
  setPersonTemporarilyDisabled,
} from "./_core/personDeletion";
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

function parseStoredCourseList(value: string | null | undefined): string[] {
  if (!value?.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    // Older records used a comma-separated list; malformed JSON must not break auth.me.
    parsed = value.includes(",") ? value.split(",") : [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((course): course is string => typeof course === "string")
    .map((course) => course.trim())
    .filter(Boolean)
    .slice(0, 6);
}

async function getAnnouncementImageUrl(key: string | null | undefined): Promise<string | null> {
  if (!key) return null;
  try {
    // Announcement images use the same private bucket as academic files.
    return await storageGetSignedUrl(key);
  } catch {
    return null;
  }
}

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

async function assertExamApprovalConfirmed(
  file: typeof academicFiles.$inferSelect,
  examActuallyHeld?: boolean,
): Promise<void> {
  const declaredExam = isExamFileType(file.fileType);
  if (!declaredExam && file.status !== "flagged") return;
  if (typeof examActuallyHeld !== "boolean") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "يرجى تحديد ما إذا كان الملف امتحاناً أُجري فعلاً قبل اعتماده.",
    });
  }
  if (declaredExam && !examActuallyHeld) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "لا يمكن اعتماد ملف مصنّف كامتحان دون تأكيد إجرائه فعلاً.",
    });
  }
  if (!examActuallyHeld) return;

  const { getAppSettingsForCollege } = await import("./db");
  const examPolicy = await getAppSettingsForCollege(file.collegeId ?? DEFAULT_COLLEGE_ID);
  const check = evaluateExamUploadPolicy({
    fileType: declaredExam ? file.fileType : "exam_mid",
    academicYear: file.academicYear,
    semester: file.semester,
    confirmPastExam: true,
    policy: examPolicy,
  });
  if (!check.allowed) {
    throw new TRPCError({ code: check.code, message: check.message });
  }
}

import {
  studentProcedure,
  optionalStudentProcedure,
  verifiedProcedure,
  adminProcedure,
  moderatorProcedure,
  resolveRequestActor,
  evaluateFileAccess,
  evaluateFileAccessForRequest,
  evaluateFileRestorePolicy,
  assertNotProfessorRole,
} from "./_core/procedures";
import {
  getClientIp,
  consumeForgotPasswordRequestLimits,
  tryConsumeGlobalDailyEmailQuota,
} from "./_core/authRateLimit";

const studentOrAdminProcedure = optionalStudentProcedure.use(({ ctx, next }) => {
  if (!ctx.student) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "يرجى تسجيل الدخول" });
  }
  if (ctx.student.mustChangePassword) {
    throw new TRPCError({ code: "FORBIDDEN", message: "يجب تعيين كلمة مرور جديدة قبل رفع الملفات" });
  }
  return next({ ctx: { ...ctx, student: ctx.student } });
});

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

async function executeStudentRegistration(input: {
  studentID: string;
  fullName: string;
  email?: string;
  password: string;
}) {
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
}

async function executeStudentLogin(input: { studentID: string; password: string }) {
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

  if (student.isAccountLocked) {
    throw new TRPCError({ code: "FORBIDDEN", message: "تم تعطيل حسابك مؤقتاً من قبل الإدارة" });
  }

  if (student.registrationStatus === "rejected") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: `تم رفض طلب تسجيلك: ${student.rejectionReason || "بدون سبب مسجل"}`,
    });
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
    token: generateToken(
      student.studentID!,
      student.id,
      student.role,
      "180d",
      student.moderatorPermissions,
      student.isModerator
    ),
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
    .input(z.object({ enrolledCourses: z.union([
      z.string().max(3_000),
      z.array(z.string().trim().min(1).max(255)).max(6),
    ]) }))
    .mutation(async ({ input, ctx }) => {
      const id = (ctx.student.studentDbId as string | number) === "super-admin" ? -1 : ctx.student.studentDbId;
      if (typeof id !== "number") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "معرف غير صالح" });
      }
      let parsedCourses: unknown = input.enrolledCourses;
      if (typeof input.enrolledCourses === "string") {
        try {
          parsedCourses = JSON.parse(input.enrolledCourses);
        } catch {
          parsedCourses = input.enrolledCourses.includes(",") ? input.enrolledCourses.split(",") : [];
        }
      }
      if (!Array.isArray(parsedCourses) || parsedCourses.length < 1 || parsedCourses.length > 6 ||
          parsedCourses.some((course) => typeof course !== "string" || !course.trim() || course.trim().length > 255)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "قائمة المواد غير صالحة (الحد الأقصى 6 مواد)" });
      }
      const coursesStr = JSON.stringify((parsedCourses as string[]).map((course) => course.trim()));
        
      await updateStudent(id, {
        enrolledCourses: coursesStr,
        onboardingCompleted: true,
        coursesUpdatedAt: new Date(),
      });
      return { success: true };
    }),

  // Legacy alias: delegates strictly to `executeStudentRegistration` and shares the exact same rate-limit bucket as `auth.registerStudent`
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
        return await executeStudentRegistration(input);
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
        return await executeStudentRegistration(input);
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
    .mutation(async ({ input, ctx }) => {
      try {
        const normalizedEmail = input.email.trim().toLowerCase();

        // Non-enumerating rate limits (10 / 15m per IP + 3 / hour per email):
        // evaluated BEFORE DB lookup and ALWAYS return the exact same generic response.
        const rateLimitRes = consumeForgotPasswordRequestLimits(ctx.req, normalizedEmail);
        if (!rateLimitRes.allowed) {
          console.warn(`⚠️ [auth.forgotPassword] Suppressed email dispatch (${rateLimitRes.reason}); returning generic response.`);
          return { success: true, message: FORGOT_PASSWORD_GENERIC_MSG };
        }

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

        // Global daily transactional email cap (configurable via MAIL_DAILY_LIMIT, default 200/day)
        const dailyQuota = tryConsumeGlobalDailyEmailQuota();
        if (!dailyQuota.allowed) {
          console.warn(
            `⚠️ [auth.forgotPassword] Global daily email cap reached (${dailyQuota.count}/${dailyQuota.limit}); returning generic response.`
          );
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
        const changedAt = new Date();
        // Single-use enforcement: atomically match resetToken hash, clear it, and record passwordChangedAt
        const updateRes = await db
          .update(students)
          .set({
            passwordHash,
            passwordChangedAt: changedAt,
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

  // Legacy alias: delegates strictly to `executeStudentLogin` and shares the exact same rate-limit keys as `auth.loginStudent`
  login: publicProcedure
    .input(z.object({ studentID: studentIdSchema, password: z.string().min(1) }).strict())
    .mutation(async ({ input }) => {
      try {
        return await executeStudentLogin(input);
      } catch (err) {
        rethrowOrWrapServerError("auth.login", err);
      }
    }),

  loginStudent: publicProcedure
    .input(z.object({ studentID: studentIdSchema, password: z.string().min(1) }).strict())
    .mutation(async ({ input }) => {
      try {
        return await executeStudentLogin(input);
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

        if (prof.isAccountLocked) {
          throw new TRPCError({ code: "FORBIDDEN", message: "تم تعطيل حسابك مؤقتاً من قبل الإدارة" });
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
        const changedAt = new Date();
        await updateStudent(account.id, {
          passwordHash: newHash,
          passwordChangedAt: changedAt,
          mustChangePassword: false,
          resetToken: null,
          resetTokenExpiry: null,
        });

        const freshIdentifier = account.studentID || account.teacherUsername || String(account.id);
        const freshToken = generateToken(
          freshIdentifier,
          account.id,
          account.role,
          "180d",
          account.moderatorPermissions,
          account.isModerator,
          changedAt.getTime() + 1
        );

        return { success: true, token: freshToken, message: "تم تحديث كلمة المرور بنجاح" };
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
    .input(
      z
        .object({
          email: z.string().trim().email("يجب إدخال بريد إلكتروني صحيح"),
          currentPassword: z.string().min(1, "يرجى إدخال كلمة المرور الحالية للتأكيد"),
        })
        .strict()
    )
    .mutation(async ({ input, ctx }) => {
      try {
        const id = ctx.student.studentDbId;
        if (typeof id !== "number" || id <= 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "معرف غير صالح" });
        }

        const account = await getStudentByDbId(id);
        if (!account) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "بيانات الحساب غير صالحة" });
        }

        const validPassword = account.passwordHash
          ? await verifyPassword(input.currentPassword, account.passwordHash)
          : (await verifyPassword(input.currentPassword, DUMMY_BCRYPT_HASH)) && false;
        if (!validPassword) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "كلمة المرور الحالية غير صحيحة" });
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
    const parsedProfessorSubjects =
      student?.role === "professor" && typeof student.id === "number"
        ? await getAssignedSubjectsForProfessor(
            student.id,
            student.collegeId ?? DEFAULT_COLLEGE_ID
          )
        : (() => {
            try {
              return student?.professorSubjects
                ? JSON.parse(student.professorSubjects)
                : [];
            } catch {
              return [];
            }
          })();
    return {
      ...ctx.student,
      teacherUsername: student?.teacherUsername ?? null,
      email: student?.email ?? null,
      hasGoogleLinked: Boolean(student?.googleId),
      mustChangePassword: Boolean(student?.mustChangePassword),
      fullName: student?.fullName || ctx.student.studentID,
      onboardingCompleted: student?.onboardingCompleted ?? false,
      enrolledCourses: parseStoredCourseList(student?.enrolledCourses),
      verificationStatus: student?.verificationStatus || "PENDING",
      coursesUpdatedAt: student?.coursesUpdatedAt ?? null,
      petals: student?.petals ?? 0,
      registrationStatus: student?.registrationStatus ?? "pending",
      rejectionReason: student?.rejectionReason ?? null,
      moderatorPermissions: (student as any)?.moderatorPermissions ?? (ctx.student as any).moderatorPermissions ?? null,
      isModerator: student?.isModerator ?? false,
      isTrustedUploader: Boolean((student as any)?.isTrustedUploader),
      consecutiveApprovedUploads: Number((student as any)?.consecutiveApprovedUploads ?? 0),
      dataSaverEnabled: Boolean((student as any)?.dataSaverEnabled),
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
    await resetStudentCourses(ctx.student.studentDbId);
    return { success: true };
  }),

  resetSemester: studentProcedure.mutation(async ({ ctx }) => {
    if (typeof ctx.student.studentDbId !== "number") throw new TRPCError({ code: "BAD_REQUEST" });
    await resetStudentCourses(ctx.student.studentDbId);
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
import { settingsRouter, takedownRouter, normalizePlainUserText } from "./routers/phase0Router";
import { auditRouter, moderationRouter } from "./routers/phase1Router";
import { libraryRouter } from "./routers/libraryRouter";
import {
  evaluateExamUploadPolicy,
  isExamFileType,
  resolveUploadReviewStatus,
} from "../shared/examPolicy";
export const appRouter = router({
  system: systemRouter,
  auth: authRouter,
  settings: settingsRouter,
  takedown: takedownRouter,
  audit: auditRouter,
  moderation: moderationRouter,
  library: libraryRouter,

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

    listAllInvites: adminProcedure
      .input(
        z
          .object({
            view: z.enum(["default", "revoked", "all"]).optional().default("default"),
            includeHiddenUsed: z.boolean().optional().default(false),
          })
          .optional()
      )
      .query(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { professorInviteCodes, students } = await import("../drizzle/schema");
        const { eq, desc } = await import("drizzle-orm");

        const view = input?.view ?? "default";
        const includeHiddenUsed = Boolean(input?.includeHiddenUsed);

        const records = await db_inst
          .select({
            id: professorInviteCodes.id,
            collegeId: professorInviteCodes.collegeId,
            codePrefix: professorInviteCodes.codePrefix,
            status: professorInviteCodes.status,
            expiresAt: professorInviteCodes.expiresAt,
            createdByAdmin: professorInviteCodes.createdByAdmin,
            usedByStudentId: professorInviteCodes.usedByStudentId,
            createdAt: professorInviteCodes.createdAt,
            usedAt: professorInviteCodes.usedAt,
            revokedAt: professorInviteCodes.revokedAt,
            hiddenAt: professorInviteCodes.hiddenAt,
            studentName: students.fullName,
            teacherUsername: students.teacherUsername,
          })
          .from(professorInviteCodes)
          .leftJoin(students, eq(professorInviteCodes.usedByStudentId, students.id))
          .orderBy(desc(professorInviteCodes.createdAt));

        const now = Date.now();
        return records
          .filter((r) => {
            if (view === "revoked") {
              return r.status === "revoked";
            }
            if (view === "default") {
              if (r.status === "revoked") return false;
              if (r.status === "used" && r.hiddenAt && !includeHiddenUsed) return false;
              return true;
            }
            return true;
          })
          .map((r) => {
            const isLinkedToAccount = r.usedByStudentId !== null && r.usedByStudentId !== undefined;
            return {
              ...r,
              codePrefix: r.codePrefix || "PROF-****…",
              isExpired: Boolean(r.expiresAt && new Date(r.expiresAt).getTime() <= now),
              isHidden: Boolean(r.hiddenAt),
              isLinkedToAccount,
              canHardDelete: r.status === "revoked" && !isLinkedToAccount,
            };
          });
      }),

    revokeInvite: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { professorInviteCodes } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");

        const existing = await db_inst
          .select({
            id: professorInviteCodes.id,
            collegeId: professorInviteCodes.collegeId,
            codePrefix: professorInviteCodes.codePrefix,
            status: professorInviteCodes.status,
          })
          .from(professorInviteCodes)
          .where(eq(professorInviteCodes.id, input.id))
          .limit(1);

        if (!existing.length) {
          throw new TRPCError({ code: "NOT_FOUND", message: "كود الدعوة غير موجود" });
        }
        if (existing[0].status === "used") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "لا يمكن إبطال كود مستخدم؛ يمكنك إخفاؤه فقط",
          });
        }

        const updateResult = await db_inst
          .update(professorInviteCodes)
          .set({ status: "revoked", revokedAt: new Date() })
          .where(and(eq(professorInviteCodes.id, input.id), eq(professorInviteCodes.status, "active")));

        if (updateResult[0]?.affectedRows > 0) {
          await recordAuditLog({
            collegeId: existing[0].collegeId ?? DEFAULT_COLLEGE_ID,
            actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
            actorRole: "admin",
            actorLabel: ctx.student.studentID || "admin",
            action: "invite.revoke",
            entityType: "professor_invite",
            entityId: existing[0].id,
            meta: { codePrefix: existing[0].codePrefix || "PROF-****…" },
          });
        }

        return { success: true };
      }),

    hideUsedInvite: adminProcedure
      .input(z.object({ id: z.number().int().positive(), hidden: z.boolean().optional().default(true) }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { professorInviteCodes } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");

        const existing = await db_inst
          .select({
            id: professorInviteCodes.id,
            collegeId: professorInviteCodes.collegeId,
            codePrefix: professorInviteCodes.codePrefix,
            status: professorInviteCodes.status,
            usedByStudentId: professorInviteCodes.usedByStudentId,
          })
          .from(professorInviteCodes)
          .where(eq(professorInviteCodes.id, input.id))
          .limit(1);

        if (!existing.length) {
          throw new TRPCError({ code: "NOT_FOUND", message: "كود الدعوة غير موجود" });
        }
        if (existing[0].status !== "used") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "الإخفاء مخصّص فقط للأكواد المستخدمة المرتبطة بحساب أستاذ",
          });
        }

        await db_inst
          .update(professorInviteCodes)
          .set({ hiddenAt: input.hidden ? new Date() : null })
          .where(and(eq(professorInviteCodes.id, input.id), eq(professorInviteCodes.status, "used")));

        await recordAuditLog({
          collegeId: existing[0].collegeId ?? 1,
          actorId: null,
          actorRole: "admin",
          actorLabel: ctx.student.studentID || "admin",
          action: input.hidden ? "invite.hide_used" : "invite.unhide_used",
          entityType: "professor_invite",
          entityId: existing[0].id,
          meta: {
            codePrefix: existing[0].codePrefix || "PROF-****…",
            usedByStudentId: existing[0].usedByStudentId ?? null,
          },
        });

        return { success: true };
      }),

    hardDeleteInvite: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { professorInviteCodes } = await import("../drizzle/schema");
        const { eq, and, isNull } = await import("drizzle-orm");

        const existing = await db_inst
          .select({
            id: professorInviteCodes.id,
            collegeId: professorInviteCodes.collegeId,
            codePrefix: professorInviteCodes.codePrefix,
            status: professorInviteCodes.status,
            usedByStudentId: professorInviteCodes.usedByStudentId,
          })
          .from(professorInviteCodes)
          .where(eq(professorInviteCodes.id, input.id))
          .limit(1);

        if (!existing.length) {
          throw new TRPCError({ code: "NOT_FOUND", message: "كود الدعوة غير موجود" });
        }
        const target = existing[0];

        if (target.status === "used") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "الكود المستخدم لا يُحذف نهائياً؛ يمكنك إخفاؤه فقط",
          });
        }
        if (target.status !== "revoked") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "لا يمكن الحذف النهائي إلا للأكواد الملغاة",
          });
        }
        if (target.usedByStudentId !== null && target.usedByStudentId !== undefined) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "لا يمكن الحذف النهائي لكود مرتبط بحساب",
          });
        }

        await db_inst
          .delete(professorInviteCodes)
          .where(
            and(
              eq(professorInviteCodes.id, target.id),
              eq(professorInviteCodes.status, "revoked"),
              isNull(professorInviteCodes.usedByStudentId)
            )
          );

        await recordAuditLog({
          collegeId: target.collegeId ?? 1,
          actorId: null,
          actorRole: "admin",
          actorLabel: ctx.student.studentID || "admin",
          action: "invite.hard_delete",
          entityType: "professor_invite",
          entityId: target.id,
          meta: {
            codePrefix: target.codePrefix || "PROF-****…",
          },
        });

        return { success: true, deletedId: target.id };
      }),

    purgeRevokedInvites: adminProcedure.mutation(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { professorInviteCodes } = await import("../drizzle/schema");
      const { eq, and, isNull } = await import("drizzle-orm");

      const candidates = await db_inst
        .select({
          id: professorInviteCodes.id,
          collegeId: professorInviteCodes.collegeId,
          codePrefix: professorInviteCodes.codePrefix,
          status: professorInviteCodes.status,
          usedByStudentId: professorInviteCodes.usedByStudentId,
        })
        .from(professorInviteCodes);

      const deletable = candidates.filter(
        (r) =>
          r.status === "revoked" &&
          (r.usedByStudentId === null || r.usedByStudentId === undefined)
      );

      if (deletable.length === 0) {
        return { success: true, deletedCount: 0 };
      }

      await db_inst
        .delete(professorInviteCodes)
        .where(
          and(
            eq(professorInviteCodes.status, "revoked"),
            isNull(professorInviteCodes.usedByStudentId)
          )
        );

      await recordAuditLog({
        collegeId: deletable[0]?.collegeId ?? 1,
        actorId: null,
        actorRole: "admin",
        actorLabel: ctx.student.studentID || "admin",
        action: "invite.purge_revoked",
        entityType: "professor_invite",
        entityId: "bulk",
        meta: {
          deletedCount: deletable.length,
          deletedIds: deletable.map((r) => r.id),
          codePrefixes: deletable.slice(0, 20).map((r) => r.codePrefix || "PROF-****…"),
        },
      });

      return { success: true, deletedCount: deletable.length };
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
          passwordChangedAt: new Date(),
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
          passwordChangedAt: new Date(),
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

        const target = await getStudentByDbId(input.studentDbId);
        if (!target || target.role !== "student" || target.isModerator || target.registrationStatus !== "pending") {
          throw new TRPCError({ code: "NOT_FOUND", message: "طلب الطالب غير موجود أو تمت معالجته" });
        }

        if (input.status === "REJECTED") {
          const result = await archiveAndReleaseStudentIdentifiers(input.studentDbId, {
            verificationStatus: "REJECTED",
            registrationStatus: "rejected",
            isApproved: false,
          }, { role: "student", registrationStatus: "pending", isModerator: false, activeOnly: true });
          if (!result?.[0] || result[0].affectedRows === 0) {
            throw new TRPCError({ code: "CONFLICT", message: "تم تحديث الطلب مسبقاً" });
          }
          await recordAuditLog({
            collegeId: target.collegeId ?? DEFAULT_COLLEGE_ID,
            actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
            actorRole: "admin",
            actorLabel: ctx.student.studentID || "المدير العام",
            action: "student.reject",
            entityType: "student",
            entityId: input.studentDbId,
            meta: { fullName: target.fullName },
          });
        } else if (input.status === "VERIFIED") {
          const result = await db_inst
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
            .where(and(
              eq(students.id, input.studentDbId),
              eq(students.role, "student"),
              eq(students.isModerator, false),
              eq(students.registrationStatus, "pending"),
              isNull(students.deletedAt),
            ));
          if (!result[0] || result[0].affectedRows === 0) {
            throw new TRPCError({ code: "CONFLICT", message: "تم تحديث الطلب مسبقاً" });
          }
          await recordAuditLog({
            collegeId: target.collegeId ?? DEFAULT_COLLEGE_ID,
            actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
            actorRole: "admin",
            actorLabel: ctx.student.studentID || "المدير العام",
            action: "student.approve",
            entityType: "student",
            entityId: input.studentDbId,
            meta: { fullName: target.fullName },
          });
        } else {
          const result = await db_inst
            .update(students)
            .set({
              verificationStatus: "PENDING",
              registrationStatus: "pending",
              isApproved: false,
            })
            .where(and(
              eq(students.id, input.studentDbId),
              eq(students.role, "student"),
              eq(students.isModerator, false),
              eq(students.registrationStatus, "pending"),
              isNull(students.deletedAt),
            ));
          if (!result[0] || result[0].affectedRows === 0) {
            throw new TRPCError({ code: "CONFLICT", message: "تم تحديث الطلب مسبقاً" });
          }
        }

        return { success: true, message: "تم تحديث حالة الطالب بنجاح" };
      }),
    deleteFileAdmin: adminProcedure
      .input(z.object({ fileId: z.number().int().positive(), reason: z.string().trim().max(500).optional() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const file = await getAcademicFileById(input.fileId);
        if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
        const reason = input.reason ?? "إخفاء بواسطة إدارة النظام";
        await deleteAcademicFile(input.fileId, {
          deletedBy: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          deletedByRole: "admin",
          deletionReason: reason,
        });
        await recordAuditLog({
          collegeId: file.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: "admin",
          actorLabel: ctx.student.studentID || "المدير العام",
          action: "file.hide",
          entityType: "file",
          entityId: file.id,
          meta: { fileName: file.fileName, subject: file.subject, reason },
        });
        serverCache.clear();
        return { success: true };
      }),
    restoreFile: adminProcedure
      .input(z.object({ fileId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const file = await getAcademicFileById(input.fileId);
        await resetAcademicFileReports(input.fileId);
        await recordAuditLog({
          collegeId: file?.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: "admin",
          actorLabel: ctx.student.studentID || "المدير العام",
          action: "file.report_dismissed",
          entityType: "file",
          entityId: input.fileId,
          meta: { fileName: file?.fileName ?? null },
        });
        serverCache.clear();
        return { success: true };
      }),
    restoreDeletedFile: adminProcedure
      .input(z.object({ fileId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const file = await getAcademicFileById(input.fileId);
        if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
        const policy = evaluateFileRestorePolicy(file, ctx.student);
        if (!policy.allowed) {
          throw new TRPCError({ code: policy.code, message: policy.message });
        }
        await restoreAcademicFile(input.fileId);
        await recordAuditLog({
          collegeId: file.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: "admin",
          actorLabel: ctx.student.studentID || "المدير العام",
          action: "file.restore",
          entityType: "file",
          entityId: file.id,
          meta: { fileName: file.fileName, subject: file.subject },
        });
        serverCache.clear();
        return { success: true };
      }),
    hardDeleteFile: adminProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "لا يوجد اتصال بقاعدة البيانات" });

        const targetBefore = await getAcademicFileById(input.fileId);
        const result = await permanentlyDeleteAcademicFile(db_inst, input.fileId);
        if (!result.success) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: result.error || "تعذّر حذف الملف نهائياً من التخزين، يرجى المحاولة مرة أخرى.",
          });
        }
        if (!result.alreadyDeleted) {
          await recordAuditLog({
            collegeId: targetBefore?.collegeId ?? DEFAULT_COLLEGE_ID,
            actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
            actorRole: "admin",
            actorLabel: ctx.student.studentID || "المدير العام",
            action: "file.hard_delete",
            entityType: "file",
            entityId: input.fileId,
            meta: {
              fileName: targetBefore?.fileName ?? null,
              subject: targetBefore?.subject ?? null,
            },
          });
        }
        return { success: true, alreadyDeleted: Boolean(result.alreadyDeleted) };
      }),
    resetAllStudentsCourses: adminProcedure.mutation(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      await resetAllStudentsCourses(ctx.student.collegeId ?? DEFAULT_COLLEGE_ID);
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
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        return await setPersonTemporarilyDisabled(db_inst, ctx.student, input.studentDbId, true);
      }),
    getPersonDeletionSummary: adminProcedure
      .input(z.object({ personId: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        return await getPersonDeletionSummary(db_inst, ctx.student, input.personId);
      }),
    setPersonDisabled: adminProcedure
      .input(z.object({ personId: z.number().int().positive(), disabled: z.boolean() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const target = await getStudentByDbId(input.personId);
        const out = await setPersonTemporarilyDisabled(db_inst, ctx.student, input.personId, input.disabled);
        await recordAuditLog({
          collegeId: target?.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: "admin",
          actorLabel: ctx.student.studentID || "المدير العام",
          action: input.disabled ? "person.disable" : "person.enable",
          entityType: target?.role ?? "student",
          entityId: input.personId,
          meta: { fullName: target?.fullName ?? null },
        });
        return out;
      }),
    hardDeletePerson: adminProcedure
      .input(
        z.object({
          personId: z.number().int().positive(),
          deleteOwnedFiles: z.boolean().default(false),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const target = await getStudentByDbId(input.personId);
        const out = await permanentlyDeletePerson(db_inst, ctx.student, input.personId, {
          deleteOwnedFiles: input.deleteOwnedFiles,
        });
        await recordAuditLog({
          collegeId: target?.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: "admin",
          actorLabel: ctx.student.studentID || "المدير العام",
          action: "person.hard_delete",
          entityType: target?.role ?? "student",
          entityId: input.personId,
          meta: {
            fullName: target?.fullName ?? null,
            deletedFilesCount: out.deletedFilesCount ?? 0,
          },
        });
        return out;
      }),
    updateModeratorStatus: adminProcedure
      .input(z.object({ studentDbId: z.number(), isModerator: z.boolean() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

        const target = await getStudentByDbId(input.studentDbId);
        if (!target) {
          throw new TRPCError({ code: "NOT_FOUND", message: "الحساب غير موجود" });
        }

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

        await recordAuditLog({
          collegeId: target.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: "admin",
          actorLabel: ctx.student.studentID || "المدير العام",
          action: input.isModerator ? "role.moderator_grant" : "role.moderator_revoke",
          entityType: "student",
          entityId: input.studentDbId,
          meta: { fullName: target.fullName },
        });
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
        if (isExamFileType(input.metadata.fileType)) {
          const { getAppSettingsForCollege } = await import("./db");
          const examPolicy = await getAppSettingsForCollege(ctx.student.collegeId ?? DEFAULT_COLLEGE_ID);
          const check = evaluateExamUploadPolicy({
            fileType: input.metadata.fileType,
            academicYear,
            semester: input.metadata.semester,
            confirmPastExam: true,
            policy: examPolicy,
          });
          if (!check.allowed) {
            throw new TRPCError({ code: check.code, message: check.message });
          }
        }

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
      
      const pendingConds: any[] = [
        eq(students.registrationStatus, 'pending'),
        eq(students.role, 'student'),
        eq(students.isModerator, false),
        isNull(students.deletedAt),
      ];
      if (!ctx.student.isAdmin) {
        // Strict college isolation for moderators (derived from DB session, never client input)
        pendingConds.push(eq(students.collegeId, ctx.student.collegeId));
      }
      const pending = await db_inst.select({
        id: students.id,
        collegeId: students.collegeId,
        studentID: students.studentID,
        fullName: students.fullName,
        role: students.role,
        registrationStatus: students.registrationStatus,
        createdAt: students.createdAt,
      }).from(students).where(and(...pendingConds));
      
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

        const target = await getStudentByDbId(input.userId);
        if (
          !target ||
          target.role !== "student" ||
          target.isModerator ||
          target.registrationStatus !== "pending"
        ) {
          throw new TRPCError({ code: "NOT_FOUND", message: "طلب الطالب غير موجود أو تمت معالجته" });
        }

        if (!ctx.student.isAdmin) {
          if ((target.collegeId ?? DEFAULT_COLLEGE_ID) !== ctx.student.collegeId) {
            throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بإدارة طلاب كلية أخرى" });
          }
        }

        const approvalConditions = [
          eq(students.id, input.userId),
          eq(students.role, "student"),
          eq(students.isModerator, false),
          eq(students.registrationStatus, "pending"),
          isNull(students.deletedAt),
        ];
        if (!ctx.student.isAdmin) approvalConditions.push(eq(students.collegeId, ctx.student.collegeId));
        const updateResult = await db_inst.update(students).set({
          registrationStatus: 'approved',
          verificationStatus: 'VERIFIED',
          isApproved: true,
          approvedAt: new Date(),
          approvedBy: typeof ctx.student.studentDbId === 'number' && ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null
        }).where(and(...approvalConditions));
        if (!updateResult[0] || updateResult[0].affectedRows === 0) {
          throw new TRPCError({ code: "CONFLICT", message: "تم تحديث الطلب مسبقاً" });
        }
        await recordAuditLog({
          collegeId: target.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: ctx.student.isAdmin ? "admin" : "moderator",
          actorLabel: ctx.student.studentID || (ctx.student.isAdmin ? "المدير العام" : "مشرف"),
          action: "student.approve",
          entityType: "student",
          entityId: input.userId,
          meta: { fullName: target.fullName },
        });
        return { success: true, message: "تم قبول الطالب بنجاح" };
      }),

    rejectStudent: moderatorProcedure
      .input(z.object({
        userId: z.number(),
        reason: z
          .string()
          .transform((v) => normalizePlainUserText(v, false))
          .pipe(z.string().min(3, "سبب الرفض إلزامي (3 أحرف على الأقل)").max(500)),
      }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin && (ctx.student.role as string) !== "moderator") throw new TRPCError({ code: "FORBIDDEN" });
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_approve_students) throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية رفض الطلاب" });
        }
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

        const target = await getStudentByDbId(input.userId);
        if (
          !target ||
          target.role !== "student" ||
          target.isModerator ||
          target.registrationStatus !== "pending"
        ) {
          throw new TRPCError({ code: "NOT_FOUND", message: "طلب الطالب غير موجود أو تمت معالجته" });
        }

        if (!ctx.student.isAdmin) {
          if ((target.collegeId ?? DEFAULT_COLLEGE_ID) !== ctx.student.collegeId) {
            throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بإدارة طلاب كلية أخرى" });
          }
        }

        // Archive studentID/email/googleId and free unique constraints so another registration can reuse them
        const updateResult = await archiveAndReleaseStudentIdentifiers(input.userId, {
          registrationStatus: "rejected",
          verificationStatus: "REJECTED",
          isApproved: false,
          rejectionReason: input.reason,
        }, {
          role: "student",
          isModerator: false,
          registrationStatus: "pending",
          activeOnly: true,
        });
        if (!updateResult?.[0] || updateResult[0].affectedRows === 0) {
          throw new TRPCError({ code: "CONFLICT", message: "تم تحديث الطلب مسبقاً" });
        }
        await recordAuditLog({
          collegeId: target.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: ctx.student.isAdmin ? "admin" : "moderator",
          actorLabel: ctx.student.studentID || (ctx.student.isAdmin ? "المدير العام" : "مشرف"),
          action: "student.reject",
          entityType: "student",
          entityId: input.userId,
          meta: { fullName: target.fullName, reason: input.reason },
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

      // Never expose deleted or private files in the public moderation queue
      const fileConds: any[] = [
        inArray(academicFiles.status, ["pending", "flagged"]),
        isNull(academicFiles.deletedAt),
        ne(academicFiles.visibility, 'private'),
      ];
      if (!ctx.student.isAdmin) {
        fileConds.push(eq(academicFiles.collegeId, ctx.student.collegeId));
      }
      return await db_inst.select().from(academicFiles).where(and(...fileConds));
    }),

    approveFile: moderatorProcedure
      .input(z.object({
        fileId: z.number(),
        examActuallyHeld: z.boolean().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin && (ctx.student.role as string) !== "moderator") throw new TRPCError({ code: "FORBIDDEN" });
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_approve_files) throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية قبول الملفات" });
        }
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

        const targetFile = await getAcademicFileById(input.fileId);
        if (!targetFile || targetFile.deletedAt) {
          throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
        }
        if (!ctx.student.isAdmin && (targetFile.collegeId ?? DEFAULT_COLLEGE_ID) !== ctx.student.collegeId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بمراجعة ملفات كلية أخرى" });
        }
        if (targetFile.visibility === "private") {
          throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن نشر ملف خاص عبر قائمة الاعتماد" });
        }
        await assertExamApprovalConfirmed(targetFile, input.examActuallyHeld);
        
        // Privacy safeguard: explicitly exclude private files and NEVER alter visibility
        const updateResult = await db_inst.update(academicFiles).set({
          status: 'approved',
          isApproved: true,
          approvedAt: new Date(),
          approvedBy: typeof ctx.student.studentDbId === 'number' && ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null
        }).where(and(
          eq(academicFiles.id, input.fileId),
          inArray(academicFiles.status, ["pending", "flagged"]),
          ne(academicFiles.visibility, 'private'),
          isNull(academicFiles.deletedAt)
        ));

        if (updateResult[0].affectedRows > 0) {
           serverCache.clear();
           const actorId = ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null;
           const actorRole = ctx.student.isAdmin ? "admin" : "moderator";
           const actorLabel = ctx.student.studentID || (ctx.student.isAdmin ? "المدير العام" : "مشرف");

           await recordAuditLog({
             collegeId: targetFile.collegeId ?? DEFAULT_COLLEGE_ID,
             actorId,
             actorRole,
             actorLabel,
             action: "file.approve",
             entityType: "file",
             entityId: input.fileId,
             meta: {
               fileName: targetFile.fileName,
               subject: targetFile.subject,
               fileType: targetFile.fileType,
               year: targetFile.year,
               semester: targetFile.semester,
               academicYear: targetFile.academicYear,
               aiFlagged: targetFile.status === "flagged",
               examActuallyHeld: input.examActuallyHeld ?? null,
             },
           });

           const fileToApprove = await db_inst.select().from(academicFiles).where(eq(academicFiles.id, input.fileId)).limit(1);
           if (fileToApprove[0] && fileToApprove[0].uploadedByStudentID != null) {
              const studentInfo = await db_inst.select().from(students).where(eq(students.id, fileToApprove[0].uploadedByStudentID)).limit(1);
              if (studentInfo[0]) {
                await db_inst.update(students).set({ petals: studentInfo[0].petals + 1 }).where(eq(students.id, studentInfo[0].id));
                await applyTrustedUploaderEventInDb({
                  uploaderStudentId: studentInfo[0].id,
                  event: "file_approved",
                  actorId,
                  actorRole,
                  actorLabel,
                  triggerFileId: input.fileId,
                });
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
      .input(z.object({
        fileId: z.number(),
        reason: z
          .string()
          .transform((v) => normalizePlainUserText(v, false))
          .pipe(z.string().min(3, "سبب الرفض إلزامي (3 أحرف على الأقل)").max(500)),
      }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin && (ctx.student.role as string) !== "moderator") throw new TRPCError({ code: "FORBIDDEN" });
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_approve_files) throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية رفض الملفات" });
        }
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

        const targetFile = await getAcademicFileById(input.fileId);
        if (!targetFile || targetFile.deletedAt) {
          throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
        }
        if (!ctx.student.isAdmin && (targetFile.collegeId ?? DEFAULT_COLLEGE_ID) !== ctx.student.collegeId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بمراجعة ملفات كلية أخرى" });
        }
        
        const updateResult = await db_inst.update(academicFiles).set({
          status: 'rejected',
          isApproved: false,
          rejectionReason: input.reason,
          rejectedAt: new Date(),
          rejectedBy: typeof ctx.student.studentDbId === 'number' && ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null
        }).where(and(eq(academicFiles.id, input.fileId), ne(academicFiles.visibility, 'private')));
        serverCache.clear();

        if (updateResult[0].affectedRows > 0) {
           const actorId = ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null;
           const actorRole = ctx.student.isAdmin ? "admin" : "moderator";
           const actorLabel = ctx.student.studentID || (ctx.student.isAdmin ? "المدير العام" : "مشرف");

           await recordAuditLog({
             collegeId: targetFile.collegeId ?? DEFAULT_COLLEGE_ID,
             actorId,
             actorRole,
             actorLabel,
             action: "file.reject",
             entityType: "file",
             entityId: input.fileId,
             meta: {
               fileName: targetFile.fileName,
               subject: targetFile.subject,
               reason: input.reason,
             },
           });

           const fileToReject = await db_inst.select().from(academicFiles).where(eq(academicFiles.id, input.fileId)).limit(1);
           const uploaderStudentId = fileToReject[0]?.uploadedByStudentID;
           if (typeof uploaderStudentId === "number" && uploaderStudentId > 0) {
               await applyTrustedUploaderEventInDb({
                 uploaderStudentId,
                 event: "file_rejected",
                 actorId,
                 actorRole,
                 actorLabel,
                 triggerFileId: input.fileId,
               });
               const { notifications } = await import("../drizzle/schema");
               try {
                 await db_inst.insert(notifications).values({
                   studentId: uploaderStudentId,
                   type: 'file_rejected',
                   title: `تم رفض ملفك`,
                   body: `نأسف، تم رفض ملفك "${fileToReject[0].fileName}". السبب: ${input.reason}`,
                 });
               } catch {
                 console.warn("[file.reject] Failed to create uploader notification");
               }
           }
        }
        return { success: true, message: "تم رفض الملف" };
      }),

    // --- SUPER ADMIN ONLY MODERATOR ENDPOINTS ---
    
    getAllModerators: adminProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      
      const mods = await db_inst
        .select({
          id: students.id,
          collegeId: students.collegeId,
          studentID: students.studentID,
          fullName: students.fullName,
          role: students.role,
          isAccountLocked: students.isAccountLocked,
          moderatorPermissions: students.moderatorPermissions,
          email: students.email,
        })
        .from(students)
        .where(and(or(eq(students.role, 'moderator'), eq(students.isModerator, true)), isNull(students.deletedAt)));
      return mods.map(m => ({
        ...m,
        email: m.email ? `${m.email.substring(0, 3)}***@***.com` : null
      }));
    }),
    
    createModerator: adminProcedure
      .input(z.object({
        name: z.string().trim().min(2, "الاسم الكامل مطلوب"),
        studentID: z.string().trim().optional(),
        email: z.string().email("البريد الإلكتروني غير صالح"),
        password: z.string().min(8, "كلمة المرور يجب أن لا تقل عن 8 أحرف"),
        permissions: z.any()
      }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

        // Generate or validate an 8-digit numeric studentID so the moderator can actually sign in on /login
        let loginId = input.studentID?.trim() || "";
        if (loginId) {
          const parsedId = studentIdSchema.safeParse(loginId);
          if (!parsedId.success) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "رقم القيد/الدخول للمشرف يجب أن يتكون من 8 أرقام بالضبط" });
          }
          loginId = parsedId.data;
        } else {
          // Deterministic valid 8-digit moderator ID (90xxxxxx) with collision check
          for (let attempt = 0; attempt < 10; attempt++) {
            const candidate = `90${Math.floor(100000 + Math.random() * 900000)}`;
            const existing = await getStudentByID(candidate, ctx.student.collegeId);
            if (!existing) {
              loginId = candidate;
              break;
            }
          }
          if (!loginId) {
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "تعذّر توليد رقم دخول فريد للمشرف" });
          }
        }

        assertPasswordMatchesPolicy(input.password, { studentID: loginId });

        const existingId = await getStudentByID(loginId, ctx.student.collegeId);
        if (existingId) {
          throw new TRPCError({ code: "CONFLICT", message: "رقم الدخول مستخدم مسبقاً" });
        }
        const existingEmail = await getStudentByEmail(input.email.trim().toLowerCase());
        if (existingEmail) {
          throw new TRPCError({ code: "CONFLICT", message: "البريد الإلكتروني مستخدم مسبقاً" });
        }
        
        const passwordHash = await hashPassword(input.password);
        const safePerms = normalizeModeratorPermissions(input.permissions);
        const [insMod] = await db_inst.insert(students).values({
          collegeId: ctx.student.collegeId,
          fullName: sanitize(input.name),
          email: input.email.trim().toLowerCase(),
          passwordHash: passwordHash,
          role: 'moderator',
          isModerator: true,
          moderatorPermissions: JSON.stringify(safePerms),
          verificationStatus: 'VERIFIED',
          registrationStatus: 'approved',
          isApproved: true,
          onboardingCompleted: true,
          studentID: loginId
        } as any);
        await recordAuditLog({
          collegeId: ctx.student.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: "admin",
          actorLabel: ctx.student.studentID || "المدير العام",
          action: "role.moderator_create",
          entityType: "moderator",
          entityId: Number((insMod as any)?.insertId ?? loginId),
          meta: { fullName: sanitize(input.name), permissions: safePerms },
        });
        return { success: true, studentID: loginId };
      }),

    getModeratorFiles: moderatorProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin) {
        let perms: any = {};
        try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
        if (!perms.can_view_files && !perms.can_delete_files) {
          throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية تصفح الملفات" });
        }
      }
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const conds: any[] = [ne(academicFiles.visibility, "private")];
      if (!ctx.student.isAdmin) {
        conds.push(eq(academicFiles.collegeId, ctx.student.collegeId));
      }
      return await db_inst
        .select({
          id: academicFiles.id,
          fileName: academicFiles.fileName,
          fileType: academicFiles.fileType,
          subject: academicFiles.subject,
          year: academicFiles.year,
          status: academicFiles.status,
          isApproved: academicFiles.isApproved,
          reportsCount: academicFiles.reportsCount,
          deletedAt: academicFiles.deletedAt,
          deletedBy: academicFiles.deletedBy,
          deletedByRole: academicFiles.deletedByRole,
          deletionReason: academicFiles.deletionReason,
          createdAt: academicFiles.createdAt,
          fileUrl: academicFiles.fileUrl,
          mimeType: academicFiles.mimeType,
          uploadedByStudentID: academicFiles.uploadedByStudentID,
        })
        .from(academicFiles)
        .where(and(...conds))
        .orderBy(desc(academicFiles.createdAt))
        .limit(150);
    }),

    moderatorDeleteFile: moderatorProcedure
      .input(z.object({ fileId: z.number().int().positive(), reason: z.string().trim().max(500).optional() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_delete_files) {
            throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية حذف الملفات" });
          }
        }
        const file = await getAcademicFileById(input.fileId);
        if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
        if (file.visibility === "private" && !ctx.student.isAdmin) {
          throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن للمشرف حذف ملفات خاصة" });
        }
        if (!ctx.student.isAdmin && (file.collegeId ?? DEFAULT_COLLEGE_ID) !== ctx.student.collegeId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بحذف ملفات كلية أخرى" });
        }
        if (!file.deletedAt) {
          const reasonText =
            input.reason ?? (ctx.student.isAdmin ? "إخفاء بواسطة إدارة النظام" : "إخفاء بواسطة مشرف الكلية");
          await deleteAcademicFile(input.fileId, {
            deletedBy: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
            deletedByRole: ctx.student.isAdmin ? "admin" : "moderator",
            deletionReason: reasonText,
          });
          await recordAuditLog({
            collegeId: file.collegeId ?? DEFAULT_COLLEGE_ID,
            actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
            actorRole: ctx.student.isAdmin ? "admin" : "moderator",
            actorLabel: ctx.student.studentID || (ctx.student.isAdmin ? "المدير العام" : "مشرف"),
            action: "file.hide",
            entityType: "file",
            entityId: file.id,
            meta: { fileName: file.fileName, subject: file.subject, reason: reasonText },
          });
          serverCache.clear();
        }
        return { success: true };
      }),

    moderatorRestoreFile: moderatorProcedure
      .input(z.object({ fileId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_delete_files) {
            throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية استعادة الملفات" });
          }
        }
        const file = await getAcademicFileById(input.fileId);
        if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
        const policy = evaluateFileRestorePolicy(file, ctx.student);
        if (!policy.allowed) {
          throw new TRPCError({ code: policy.code, message: policy.message });
        }
        await restoreAcademicFile(input.fileId);
        await recordAuditLog({
          collegeId: file.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: ctx.student.isAdmin ? "admin" : "moderator",
          actorLabel: ctx.student.studentID || (ctx.student.isAdmin ? "المدير العام" : "مشرف"),
          action: "file.restore",
          entityType: "file",
          entityId: file.id,
          meta: { fileName: file.fileName, subject: file.subject },
        });
        serverCache.clear();
        return { success: true };
      }),

    moderatorHardDeleteFile: moderatorProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        // Phase 1 strict rule: Moderators are FORBIDDEN from hard-deleting files (admin ONLY)
        if (!ctx.student.isAdmin) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "الحذف النهائي مخصص لمدير النظام فقط؛ يمكن للمشرف إخفاء الملف مؤقتاً.",
          });
        }
        const file = await getAcademicFileById(input.fileId);
        if (!file) {
          return { success: true, alreadyDeleted: true };
        }
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "لا يوجد اتصال بقاعدة البيانات" });
        const result = await permanentlyDeleteAcademicFile(db_inst, input.fileId);
        if (!result.success) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: result.error || "تعذّر حذف الملف نهائياً من التخزين، يرجى المحاولة مرة أخرى.",
          });
        }
        if (!result.alreadyDeleted) {
          await recordAuditLog({
            collegeId: file.collegeId ?? DEFAULT_COLLEGE_ID,
            actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
            actorRole: "admin",
            actorLabel: ctx.student.studentID || "المدير العام",
            action: "file.hard_delete",
            entityType: "file",
            entityId: input.fileId,
            meta: { fileName: file.fileName, subject: file.subject },
          });
        }
        return { success: true, alreadyDeleted: Boolean(result.alreadyDeleted) };
      }),

    updateModeratorPermissions: adminProcedure
      .input(z.object({ moderatorId: z.number(), permissions: z.any() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

        const target = await getStudentByDbId(input.moderatorId);
        const safePerms = normalizeModeratorPermissions(input.permissions);
        await db_inst.update(students)
          .set({ moderatorPermissions: JSON.stringify(safePerms) })
          .where(eq(students.id, input.moderatorId));
        await recordAuditLog({
          collegeId: target?.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: "admin",
          actorLabel: ctx.student.studentID || "المدير العام",
          action: "role.moderator_permissions",
          entityType: "moderator",
          entityId: input.moderatorId,
          meta: { fullName: target?.fullName ?? null, permissions: safePerms },
        });
        return { success: true };
      }),

    toggleModeratorActive: adminProcedure
      .input(z.object({ moderatorId: z.number(), isActive: z.boolean() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const target = await getStudentByDbId(input.moderatorId);
        await setPersonTemporarilyDisabled(db_inst, ctx.student, input.moderatorId, !input.isActive);
        await recordAuditLog({
          collegeId: target?.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: "admin",
          actorLabel: ctx.student.studentID || "المدير العام",
          action: input.isActive ? "person.enable" : "person.disable",
          entityType: "moderator",
          entityId: input.moderatorId,
          meta: { fullName: target?.fullName ?? null },
        });
        return { success: true };
      }),

    deleteModerator: adminProcedure
      .input(
        z.object({
          moderatorId: z.number(),
          deleteOwnedFiles: z.boolean().default(false),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const target = await getStudentByDbId(input.moderatorId);
        const out = await permanentlyDeletePerson(db_inst, ctx.student, input.moderatorId, {
          deleteOwnedFiles: input.deleteOwnedFiles,
        });
        await recordAuditLog({
          collegeId: target?.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          actorRole: "admin",
          actorLabel: ctx.student.studentID || "المدير العام",
          action: "person.hard_delete",
          entityType: "moderator",
          entityId: input.moderatorId,
          meta: { fullName: target?.fullName ?? null, deletedFilesCount: out.deletedFilesCount ?? 0 },
        });
        return out;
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
    createImageUploadIntent: moderatorProcedure
      .input(z.object({
        fileName: z.string().min(1).max(255),
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
        fileSize: z.number().int().positive().max(5 * 1024 * 1024),
        fileHash: z.string().regex(/^[a-f0-9]{64}$/i),
      }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_send_announcements) {
            throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية إضافة صورة للإعلان" });
          }
        }
        const safeName = input.fileName.replace(/[\\/]+/g, "_").replace(/\.\.+/g, ".").trim().slice(-120) || "announcement-image";
        const key = `announcements/${ctx.student.collegeId}/${crypto.randomUUID()}-${safeName}`;
        const { url, finalKey, checksumSha256 } = await storageGetSignedPutUrl(
          key,
          input.mimeType,
          input.fileSize,
          input.fileHash
        );
        return { uploadUrl: url, imageKey: finalKey, checksumSha256 };
      }),

    create: moderatorProcedure
      .input(z.object({
        title: z.string().trim().max(255).optional(),
        content: z.string().trim().min(1).max(10_000),
        targetAudience: z.enum(["all", "students", "moderators"]).default("all"),
        tone: z.enum(["neutral", "sage", "sky", "amber", "rose"]).default("neutral"),
        sticker: z.enum(["📢", "📌", "⭐", "📅", "⚠️", "🎓", "✅"]).nullable().optional(),
        imageKey: z.string().max(512).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin && (ctx.student.role as string) !== "moderator") throw new TRPCError({ code: "FORBIDDEN" });
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_send_announcements) {
            throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية إرسال الإعلانات" });
          }
        }
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        // Dynamic import because schema was added
        const { announcements } = await import("../drizzle/schema");
        if (input.imageKey) {
          const expectedPrefix = `announcements/${ctx.student.collegeId}/`;
          if (!input.imageKey.startsWith(expectedPrefix)) {
            throw new TRPCError({ code: "FORBIDDEN", message: "صورة الإعلان لا تتبع هذه الكلية" });
          }
          const [reusedImage] = await db_inst.select({ id: announcements.id })
            .from(announcements)
            .where(eq(announcements.imageKey, input.imageKey))
            .limit(1);
          if (reusedImage) {
            throw new TRPCError({ code: "CONFLICT", message: "تم استخدام صورة الإعلان مسبقاً" });
          }
          const image = await storageHeadObject(input.imageKey);
          if (!image.exists || !image.contentType ||
              !["image/jpeg", "image/png", "image/webp"].includes(image.contentType) ||
              !image.contentLength || image.contentLength > 5 * 1024 * 1024) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "تعذّر التحقق من صورة الإعلان أو تجاوزت 5 ميجابايت" });
          }
          const magic = await verifyMagicBytes(
            await storageGetFirstBytes(input.imageKey, 4100),
            image.contentType,
          );
          if (!magic.valid) {
            await storageDeleteStrict(input.imageKey);
            throw new TRPCError({ code: "BAD_REQUEST", message: "محتوى صورة الإعلان لا يطابق نوعها" });
          }
        }
        try {
          await db_inst.insert(announcements).values({
            collegeId: ctx.student.collegeId,
            title: input.title,
            content: input.content,
            targetAudience: input.targetAudience,
            tone: input.tone,
            sticker: input.sticker ?? null,
            imageKey: input.imageKey ?? null,
            createdBy: typeof ctx.student.studentDbId === 'number' ? ctx.student.studentDbId : -1,
          } as any);
        } catch (error) {
          if (input.imageKey) {
            const [storedAnnouncement] = await db_inst.select({ id: announcements.id })
              .from(announcements)
              .where(eq(announcements.imageKey, input.imageKey))
              .limit(1);
            if (!storedAnnouncement) await storageDeleteStrict(input.imageKey);
          }
          throw error;
        }
        return { success: true };
      }),

    getAll: optionalStudentProcedure.query(async ({ ctx }) => {
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      
      const { announcements } = await import("../drizzle/schema");
      const collegeId = ctx.student?.collegeId ?? DEFAULT_COLLEGE_ID;
      const canSeeModeratorNotices = Boolean(
        ctx.student?.isAdmin || ctx.student?.isModerator || ctx.student?.role === "moderator"
      );
      const conds: any[] = [eq(announcements.isActive, true)];
      if (!ctx.student?.isAdmin) {
        conds.push(eq(announcements.collegeId, collegeId));
      }
      if (!canSeeModeratorNotices) {
        conds.push(inArray(announcements.targetAudience, ["all", "students"]));
      }
      
      const rows = await db_inst
        .select()
        .from(announcements)
        .where(and(...conds))
        .orderBy(desc(announcements.createdAt));
      return Promise.all(rows.map(async (announcement) => ({
        ...announcement,
        imageUrl: await getAnnouncementImageUrl(announcement.imageKey),
      })));
    }),

    listManage: moderatorProcedure.query(async ({ ctx }) => {
      if (!ctx.student.isAdmin) {
        let perms: any = {};
        try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
        if (!perms.can_send_announcements) {
          throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية إدارة الإعلانات" });
        }
      }
      const db_inst = await getDb();
      if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { announcements } = await import("../drizzle/schema");

      const query = ctx.student.isAdmin
        ? db_inst.select().from(announcements).orderBy(desc(announcements.createdAt))
        : db_inst
            .select()
            .from(announcements)
            .where(eq(announcements.collegeId, ctx.student.collegeId))
            .orderBy(desc(announcements.createdAt));
      const rows = await query;
      return Promise.all(rows.map(async (announcement) => ({
        ...announcement,
        imageUrl: await getAnnouncementImageUrl(announcement.imageKey),
      })));
    }),

    setActive: moderatorProcedure
      .input(z.object({ id: z.number().int().positive(), isActive: z.boolean() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_send_announcements) {
            throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية تعديل حالة الإعلانات" });
          }
        }
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { announcements } = await import("../drizzle/schema");

        const [existing] = await db_inst
          .select()
          .from(announcements)
          .where(eq(announcements.id, input.id))
          .limit(1);
        if (!existing) {
          throw new TRPCError({ code: "NOT_FOUND", message: "الإعلان غير موجود" });
        }
        if (!ctx.student.isAdmin && (existing.collegeId ?? DEFAULT_COLLEGE_ID) !== ctx.student.collegeId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بتعديل إعلانات كلية أخرى" });
        }

        await db_inst
          .update(announcements)
          .set({ isActive: input.isActive })
          .where(eq(announcements.id, input.id));
        return { success: true, isActive: input.isActive };
      }),

    hardDelete: moderatorProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) {
          let perms: any = {};
          try { perms = JSON.parse((ctx.student as any).moderatorPermissions || "{}"); } catch {}
          if (!perms.can_send_announcements) {
            throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك صلاحية حذف الإعلانات" });
          }
        }
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { announcements } = await import("../drizzle/schema");

        const [existing] = await db_inst
          .select()
          .from(announcements)
          .where(eq(announcements.id, input.id))
          .limit(1);
        if (!existing) {
          return { success: true, alreadyDeleted: true };
        }
        if (!ctx.student.isAdmin && (existing.collegeId ?? DEFAULT_COLLEGE_ID) !== ctx.student.collegeId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بحذف إعلانات كلية أخرى" });
        }

        if (existing.imageKey) {
          const deletion = await storageDeleteStrict(existing.imageKey);
          if (!deletion.deleted) {
            throw new TRPCError({
              code: "INTERNAL_SERVER_ERROR",
              message: deletion.error || "تعذّر حذف صورة الإعلان من التخزين",
            });
          }
        }
        await db_inst.delete(announcements).where(eq(announcements.id, input.id));
        return { success: true, alreadyDeleted: false };
      }),
  }),

  colleges: router({
    listActive: publicProcedure.query(async () => {
      return await getActiveColleges();
    }),
  }),

  files: router({
    getMyPrivateFiles: studentProcedure.query(async ({ ctx }) => {
      assertNotProfessorRole(ctx.student);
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
            eq(academicFiles.collegeId, ctx.student.collegeId),
            eq(academicFiles.visibility, "private"),
            isNull(academicFiles.deletedAt)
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
        if (!file || file.deletedAt || file.uploadedByStudentID !== ctx.student.studentDbId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك صلاحية تعديل هذا الملف" });
        }
        if (file.visibility !== "private") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "يمكن نشر الملفات الخاصة فقط من هذا المسار" });
        }
        if (isExamFileType(file.fileType)) {
          const { getAppSettingsForCollege } = await import("./db");
          const examPolicy = await getAppSettingsForCollege(file.collegeId ?? DEFAULT_COLLEGE_ID);
          const check = evaluateExamUploadPolicy({
            fileType: file.fileType,
            academicYear: file.academicYear,
            semester: file.semester,
            requireConfirmation: false,
            policy: examPolicy,
          });
          if (!check.allowed) {
            throw new TRPCError({ code: check.code, message: check.message });
          }
        }

        const nextStatus = file.status === "flagged" ? "flagged" : "pending";
        await db_inst.update(academicFiles)
          .set({
            visibility: "public",
            isApproved: false,
            status: nextStatus,
            approvedAt: null,
            approvedBy: null,
          })
          .where(eq(academicFiles.id, input.fileId));
        serverCache.clear();
        if (nextStatus === "flagged" || isExamFileType(file.fileType)) {
          await db_inst.insert(adminNotifications).values({
            type: "NEW_FILE",
            title: nextStatus === "flagged" ? "تنبيه: ملف خاص يحتاج مراجعة التصنيف" : "امتحان بانتظار المراجعة",
            message: nextStatus === "flagged"
              ? `تم إرسال الملف "${file.fileName}" للمراجعة بعد تغيير تصنيفه؛ تحقق من السنة والفصل ومحتواه.`
              : `تم إرسال الامتحان "${file.fileName}" للمراجعة؛ تحقق من أنه أُجري فعلاً ومن السنة والفصل.`,
            referenceId: file.id.toString(),
          });
        }
        return { success: true };
      }),
    deleteMyPrivateFile: studentProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        
        const file = await getAcademicFileById(input.fileId);
        if (!file) {
          return { success: true, alreadyDeleted: true };
        }
        if (file.uploadedByStudentID !== ctx.student.studentDbId || file.visibility !== "private") {
          throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك صلاحية لحذف هذا الملف" });
        }

        const result = await permanentlyDeleteAcademicFile(db_inst, input.fileId);
        if (!result.success) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: result.error || "تعذّر حذف الملف الخاص من التخزين، يرجى المحاولة مرة أخرى.",
          });
        }
        return { success: true, alreadyDeleted: Boolean(result.alreadyDeleted) };
      }),
    list: optionalStudentProcedure
      .input(
        z.object({
          search: z.string().trim().max(200).optional(),
          fileType: z.string().trim().max(50).optional(),
          year: z.number().int().min(1900).max(2200).optional(),
          subject: z.string().trim().max(255).optional(),
          subjects: z.string().max(2000).optional(),
          doctorName: z.string().trim().max(255).optional(),
          limit: z.number().int().min(1).max(100).default(20),
          offset: z.number().int().min(0).max(100_000).default(0),
        }).optional()
      )
      .query(async ({ input, ctx }) => {
        assertNotProfessorRole(ctx.student);
        const viewerId =
          ctx.student && typeof ctx.student.studentDbId === "number"
            ? ctx.student.studentDbId
            : undefined;
        // Derive college strictly from server-side session (defaults to IT Gharyan for unauthenticated public browsing)
        const scopedCollegeId = ctx.student?.isAdmin
          ? undefined
          : (ctx.student?.collegeId ?? DEFAULT_COLLEGE_ID);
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
            collegeId: scopedCollegeId,
          }
        );
        let favSet = new Set<number>();
        let seenNotesMap = new Map<number, number>();
        if (typeof viewerId === "number" && viewerId > 0) {
          const favs = await getStudentFavoritesFromDb(viewerId);
          favSet = new Set(favs.map((x) => x.id));
          seenNotesMap = await getUserSeenNoteVersionsMap(
            viewerId,
            files.map((x) => x.id)
          );
        }
        return files.map((f: any) => {
          const isProfessorContent =
            f.source === "professor" || f.uploaderRole === "professor";
          const seenNoteVersion = seenNotesMap.get(f.id) ?? 0;
          return {
            ...f,
            // Student files carry NO uploader badge; Professor content carries ONLY `د. {الاسم}`
            uploadedBy: isProfessorContent ? f.uploadedBy : null,
            doctorDisplayBadge: isProfessorContent
              ? formatProfessorBadgeLabel(f.professorName || f.doctorName || f.uploadedBy)
              : null,
            seenNoteVersion,
            createdAt: f.createdAt.toISOString(),
            isFavorite: favSet.has(f.id),
          };
        });
      }),

    createUploadIntent: studentOrAdminProcedure
      .input(
        z.object({
          fileName: z.string().trim().min(1).max(255),
          mimeType: z.string().min(1).max(100),
          fileHash: z.string().regex(/^[a-f0-9]{64}$/i),
          fileSize: z.number().int().min(1).max(MAX_UPLOAD_SIZE_BYTES),
          fileType: z.string().trim().max(50).optional(),
          subject: z.string().trim().max(255).optional(),
          academicYear: z.string().trim().max(20).optional(),
          semester: z.string().trim().max(50).optional(),
          confirmPastExam: z.boolean().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (ctx.student.role === "professor" && typeof ctx.student.studentDbId === "number") {
          enforceProfessorHourlyPublishLimit(ctx.student.studentDbId);
          if (input.subject) {
            const assigned = await getAssignedSubjectsForProfessor(
              ctx.student.studentDbId,
              ctx.student.collegeId ?? DEFAULT_COLLEGE_ID
            );
            if (!assigned.includes(input.subject)) {
              throw new TRPCError({
                code: "FORBIDDEN",
                message: "يمكنك النشر في موادك المعيَّنة لك فقط.",
              });
            }
          }
        }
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

        // Pre-flight check for "Past-Exams-Only" when upload metadata is supplied upfront
        if (input.fileType && isExamFileType(input.fileType)) {
          const { getAppSettingsForCollege } = await import("./db");
          const examPolicy = await getAppSettingsForCollege(ctx.student.collegeId ?? DEFAULT_COLLEGE_ID);
          const check = evaluateExamUploadPolicy({
            fileType: input.fileType,
            academicYear: input.academicYear,
            semester: input.semester,
            confirmPastExam: input.confirmPastExam,
            policy: examPolicy,
          });
          if (!check.allowed) {
            throw new TRPCError({ code: check.code, message: check.message });
          }
        }
        
        const dupCheck = await getFileByHash(input.fileHash.toLowerCase());
        if (dupCheck) {
          throw new TRPCError({ code: "CONFLICT", message: "هذا الملف موجود مسبقاً في الأرشيف" });
        }

        if (
          !ctx.student.isAdmin &&
          (ctx.student.verificationStatus !== "VERIFIED" || ctx.student.registrationStatus !== "approved")
        ) {
          throw new TRPCError({ code: "FORBIDDEN", message: "حسابك قيد المراجعة، لا يمكنك رفع الملفات حتى يتم الاعتماد من الإدارة." });
        }

        const safeFileName = input.fileName.replace(/[/\\]+/g, "_").replace(/\.\.+/g, ".").trim() || "file";
        const safePrefix = `uploads/${ctx.student.studentDbId}/`;
        const { url, finalKey, checksumSha256 } = await storageGetSignedPutUrl(
          `${safePrefix}${safeFileName}`,
          input.mimeType,
          input.fileSize,
          input.fileHash
        );
        return { uploadUrl: url, fileKey: finalKey, checksumSha256 };
      }),

    finalizeUpload: studentOrAdminProcedure
      .input(
        z.object({
          fileName: z.string().trim().min(1).max(255),
          fileType: z.string().trim().min(1).max(50),
          subject: z.string().trim().min(1).max(255),
          courseCode: z.string().trim().max(20).optional(),
          year: z.number().int().min(1900).max(2200),
          semester: z.string().trim().min(1).max(50),
          doctorName: z.string().trim().min(1).max(255),
          academicYear: z.string().trim().min(1).max(20),
          mimeType: z.string().min(1).max(100),
          fileKey: z.string().min(1).max(255),
          fileHash: z.string().regex(/^[a-f0-9]{64}$/i),
          fileSize: z.number().int().min(1).max(MAX_UPLOAD_SIZE_BYTES),
          description: z.string().max(10_000).optional(),
          lectureNumber: z.number().int().positive().nullable().optional(),
          isPrivate: z.boolean().optional().default(false),
          confirmPastExam: z.boolean().optional(),
          professorNote: z.string().max(600).nullable().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (!(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(input.mimeType)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "نوع الملف غير مدعوم" });
        }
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

        if (isExamFileType(input.fileType)) {
          const { getAppSettingsForCollege } = await import("./db");
          const examPolicy = await getAppSettingsForCollege(ctx.student.collegeId ?? DEFAULT_COLLEGE_ID);
          const check = evaluateExamUploadPolicy({
            fileType: input.fileType,
            academicYear: input.academicYear,
            semester: input.semester,
            confirmPastExam: input.confirmPastExam,
            policy: examPolicy,
          });
          if (!check.allowed) {
            await storageDelete(input.fileKey);
            throw new TRPCError({ code: check.code, message: check.message });
          }
        }

        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const [existingKey] = await db_inst.select({ id: academicFiles.id })
          .from(academicFiles)
          .where(eq(academicFiles.fileKey, input.fileKey))
          .limit(1);
        if (existingKey) {
          throw new TRPCError({ code: "CONFLICT", message: "تم استخدام مسار هذا الملف مسبقاً" });
        }

        // 1.b Enforce Professor subject assignment & note rules BEFORE streaming/storing
        let validatedProfNote: string | null = null;
        if (ctx.student.role === "professor") {
          const assigned = await getAssignedSubjectsForProfessor(
            ctx.student.studentDbId as number,
            ctx.student.collegeId ?? DEFAULT_COLLEGE_ID
          );
          if (!assigned.includes(input.subject)) {
            await storageDelete(input.fileKey);
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "يمكنك النشر في موادك المعيَّنة لك فقط.",
            });
          }
          const noteCheck = validateProfessorNote(input.professorNote);
          if (!noteCheck.valid) {
            await storageDelete(input.fileKey);
            throw new TRPCError({ code: "BAD_REQUEST", message: noteCheck.message });
          }
          validatedProfNote = noteCheck.value;
        }

        // 1.c Enforce "Past-Exams-Only" (`امتحانات منتهية فقط`) server-side BEFORE streaming/storing
        if (isExamFileType(input.fileType)) {
          const { getAppSettingsForCollege } = await import("./db");
          const uploaderCollegeId = ctx.student.collegeId ?? DEFAULT_COLLEGE_ID;
          const examPolicy = await getAppSettingsForCollege(uploaderCollegeId);
          const check = evaluateExamUploadPolicy({
            fileType: input.fileType,
            academicYear: input.academicYear,
            semester: input.semester,
            confirmPastExam: input.confirmPastExam,
            policy: examPolicy,
          });
          if (!check.allowed) {
            await storageDelete(input.fileKey);
            throw new TRPCError({ code: check.code, message: check.message });
          }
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

        // 2.b Inspect the stored object safely:
        // - Office OpenXML files (< 15MB) require full-buffer ZIP central-directory inspection under a 2-slot cap.
        // - PDFs and images (up to 50MB) use streaming SHA-256 + 4.1KB header magic-byte inspection (~64KB RAM).
        const isOffice = isOfficeUpload(input.mimeType, input.fileName);
        const actualSize = headInfo.contentLength ?? input.fileSize;
        if (actualSize <= 0 || actualSize > MAX_UPLOAD_SIZE_BYTES) {
          await storageDelete(input.fileKey);
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "حجم الملف يتجاوز الحد المسموح به (50 ميجابايت)، تم حذف الملف.",
          });
        }
        if (isOffice && actualSize >= MAX_OFFICE_FILE_SIZE_BYTES) {
           await storageDelete(input.fileKey);
           throw new TRPCError({
             code: "BAD_REQUEST",
             message: "حجم ملفات Office (docx/xlsx/pptx) يجب أن يكون أقل من 15 ميجابايت لفحص المحتوى بالكامل، تم حذف الملف.",
           });
        }

        const inspection = isOffice
          ? await withOfficeInspectionSlot(async () => {
              const inspectionBuffer = await storageGetFullObject(input.fileKey);
              return {
                magicResult: await verifyMagicBytes(inspectionBuffer, input.mimeType),
                fileHash: crypto.createHash("sha256").update(inspectionBuffer).digest("hex"),
                fileSize: inspectionBuffer.length,
              };
            })
          : await (async () => {
              const streamed = await storageInspectObjectStream(input.fileKey, MAX_UPLOAD_SIZE_BYTES);
              return {
                magicResult: await verifyMagicBytes(streamed.firstBytes, input.mimeType),
                fileHash: streamed.sha256Hex,
                fileSize: streamed.totalBytes,
              };
            })();
        if (!inspection.magicResult.valid) {
           await storageDelete(input.fileKey);
           throw new TRPCError({
             code: "BAD_REQUEST",
             message: "محتوى الملف الفعلي (Magic Bytes) لا يطابق النوع المعلن، تم حذف الملف.",
           });
        }
        if (inspection.fileSize !== actualSize || input.fileHash.toLowerCase() !== inspection.fileHash) {
          await storageDelete(input.fileKey);
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "محتوى الملف أو بصمته لا يطابق البيانات المرسلة، تم حذف النسخة غير المطابقة.",
          });
        }

        // 3. Dedup check (to protect against race conditions)
        const dupCheck = await getFileByHash(inspection.fileHash);
        if (dupCheck) {
           if (dupCheck.fileKey !== input.fileKey) {
             await storageDelete(input.fileKey);
           }
           return { duplicate: true, existingFileId: dupCheck.id };
        }

        const descParts = [input.description, input.semester ? `الفصل: ${input.semester}` : ""].filter(
          Boolean
        );

        const userInDb =
          typeof ctx.student.studentDbId === "number" && ctx.student.studentDbId > 0
            ? await getStudentByDbId(ctx.student.studentDbId)
            : null;
        const reallyIsAdmin = ctx.student.isAdmin || userInDb?.role === "admin";
        const isProfessorUpload = ctx.student.role === "professor" || userInDb?.role === "professor";
        const isTrustedStudent =
          userInDb?.role === "student" && Boolean((userInDb as any)?.isTrustedUploader);
        const serverCollegeId = userInDb?.collegeId ?? ctx.student.collegeId ?? DEFAULT_COLLEGE_ID;
        const uploaderRole = reallyIsAdmin
          ? "admin"
          : isProfessorUpload
            ? "professor"
            : ctx.student.isModerator
              ? "moderator"
              : "student";
        let visibility: "public" | "private" | "unlisted" = "public";
        let finalStatus = resolveUploadReviewStatus({
          fileType: input.fileType,
          uploaderRole,
          isTrustedStudent,
          isPrivate: Boolean(input.isPrivate),
        });
        let finalIsApproved = finalStatus === "approved";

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
                  eq(academicFiles.visibility, "private"),
                  isNull(academicFiles.deletedAt)
                )
              );
            if (Number(result[0].count) >= 3) {
              await storageDelete(input.fileKey);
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
            collegeId: serverCollegeId,
            fileName: input.fileName,
            fileType: input.fileType,
            subject: input.subject,
            courseCode: input.courseCode,
            year: input.year,
            semester: input.semester,
            doctorName: input.doctorName,
            academicYear: input.academicYear,
            mimeType: input.mimeType,
            fileKey: input.fileKey,
            fileUrl: fileUrl,
            fileHash: inspection.fileHash,
            fileSize: inspection.fileSize,
            description: descParts.length ? descParts.join("\n") : undefined,
            lectureNumber: input.lectureNumber ?? null,
            uploadedByStudentID: ctx.student.studentDbId as number,
            visibility,
            isApproved: finalIsApproved,
            status: finalStatus,
            approvedAt: finalIsApproved ? new Date() : null,
            failReason: null,
            source: isProfessorUpload ? "professor" : "student",
            uploaderRole: reallyIsAdmin
              ? "admin"
              : isProfessorUpload
                ? "professor"
                : ctx.student.isModerator
                  ? "moderator"
                  : "student",
            kind: "file",
            professorNote: isProfessorUpload ? validatedProfNote : null,
            professorNoteVersion: isProfessorUpload && validatedProfNote ? 1 : 0,
          } as Parameters<typeof createAcademicFile>[0]);

          serverCache.clear();
          const newFile = await getFileByHash(inspection.fileHash);
          const db = await getDb();
          
          // Never enqueue private/non-public files for external AI processing
          if (
            newFile &&
            db &&
            visibility === "public" &&
            (input.mimeType.startsWith("image/") || input.mimeType === "application/pdf")
          ) {
             const { aiJobs } = await import("../drizzle/schema");
             await db.insert(aiJobs).values({
               fileId: newFile.id,
               status: "pending",
             } as any);
          }

          // Only notify moderators/admin for non-private files awaiting public approval
          if (newFile && db && visibility !== "private" && !finalIsApproved) {
            await db.insert(adminNotifications).values({
              type: "NEW_FILE",
              title: "ملف جديد بانتظار الاعتماد",
              message: `تم رفع ملف جديد بعنوان "${input.fileName}" في مادة ${input.subject} وهو بانتظار مراجعتك.`,
              referenceId: newFile.id.toString(),
            });
          }

          return { 
            success: true, 
            visibility,
            newStars: reallyIsAdmin && visibility !== "private" ? 1 : 0,
            starGained: reallyIsAdmin && visibility !== "private"
          };
        } catch (error: any) {
           console.error("Finalize upload DB error:", error);
           try {
             const [storedFile] = await db_inst.select({ id: academicFiles.id })
               .from(academicFiles)
               .where(eq(academicFiles.fileKey, input.fileKey))
               .limit(1);
             if (!storedFile) await storageDeleteStrict(input.fileKey);
           } catch (cleanupError) {
             console.error("Finalize upload orphan cleanup failed:", cleanupError);
           }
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

        // Prevent bypassing "Past-Exams-Only" by uploading as `summary` then editing `fileType` to `exam_mid`/`exam_final`
        if (input.fileType && isExamFileType(input.fileType)) {
          const { getAppSettingsForCollege } = await import("./db");
          const examPolicy = await getAppSettingsForCollege(file.collegeId ?? DEFAULT_COLLEGE_ID);
          const check = evaluateExamUploadPolicy({
            fileType: input.fileType,
            academicYear: file.academicYear,
            semester: file.semester,
            requireConfirmation: false,
            policy: examPolicy,
          });
          if (!check.allowed) {
            throw new TRPCError({ code: check.code, message: check.message });
          }
        }

        const updateData: any = {};
        if (input.fileName) updateData.fileName = input.fileName;
        const examClassificationChanged =
          Boolean(input.fileType) &&
          isExamFileType(input.fileType) !== isExamFileType(file.fileType);
        if (input.fileType) updateData.fileType = input.fileType;
        if (examClassificationChanged) {
          updateData.status = "flagged";
          updateData.isApproved = false;
          updateData.approvedAt = null;
          updateData.approvedBy = null;
        }
        if (input.subject) updateData.subject = input.subject;
        if (input.doctorName) updateData.doctorName = input.doctorName;
        if (input.year) updateData.year = input.year;

        await updateAcademicFile(input.fileId, updateData);
        serverCache.clear();
        if (examClassificationChanged) {
          const db_inst = await getDb();
          if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
          await db_inst.insert(adminNotifications).values({
            type: "NEW_FILE",
            title: "تنبيه: تغيّر تصنيف امتحان",
            message: `تم تغيير تصنيف الملف "${file.fileName}" من أو إلى نوع امتحان؛ راجع السنة والفصل وتحقق من محتواه قبل اعتماده.`,
            referenceId: file.id.toString(),
          });
        }

        return { success: true };
      }),

    acceptAiProposal: studentProcedure
      .input(z.object({
        fileId: z.number().int().positive(),
        notificationId: z.number().int().positive(),
        proposal: z.string().trim().min(1).max(10_000),
      }))
      .mutation(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file || file.deletedAt) throw new TRPCError({ code: "NOT_FOUND" });
        if (file.uploadedByStudentID !== ctx.student.studentDbId) {
           throw new TRPCError({ code: "FORBIDDEN" });
        }
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

        const { notifications } = await import("../drizzle/schema");
        const [notification] = await db.select({ id: notifications.id }).from(notifications).where(and(
          eq(notifications.id, input.notificationId),
          eq(notifications.studentId, ctx.student.studentDbId),
        )).limit(1);
        if (!notification) throw new TRPCError({ code: "NOT_FOUND", message: "الإشعار غير موجود" });
        
        const newDesc = file.description ? `${file.description}\n\n[تحليل الذكاء الاصطناعي]: ${input.proposal}` : `[تحليل الذكاء الاصطناعي]: ${input.proposal}`;
        const fileUpdate = await db.update(academicFiles).set({ description: newDesc }).where(and(
          eq(academicFiles.id, input.fileId),
          eq(academicFiles.uploadedByStudentID, ctx.student.studentDbId),
          isNull(academicFiles.deletedAt),
        ));
        if (!fileUpdate[0] || fileUpdate[0].affectedRows === 0) {
          throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
        }
        await db.update(notifications).set({ isRead: true }).where(and(
          eq(notifications.id, input.notificationId),
          eq(notifications.studentId, ctx.student.studentDbId),
        ));
        serverCache.clear();
        
        return { success: true };
      }),

    approve: adminProcedure
      .input(z.object({
        fileId: z.number(),
        examActuallyHeld: z.boolean().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file || file.deletedAt) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
        if (file.visibility === "private") {
          throw new TRPCError({ code: "FORBIDDEN", message: "لا يمكن تحويل ملف خاص إلى عام عبر الاعتماد" });
        }
        await assertExamApprovalConfirmed(file, input.examActuallyHeld);
        await approveAcademicFile(input.fileId);
        const actorId = ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null;
        const actorLabel = ctx.student.studentID || "المدير العام";
        await recordAuditLog({
          collegeId: file.collegeId ?? DEFAULT_COLLEGE_ID,
          actorId,
          actorRole: "admin",
          actorLabel,
          action: "file.approve",
          entityType: "file",
          entityId: file.id,
          meta: {
            fileName: file.fileName,
            subject: file.subject,
            fileType: file.fileType,
            year: file.year,
            semester: file.semester,
            academicYear: file.academicYear,
            aiFlagged: file.status === "flagged",
            examActuallyHeld: input.examActuallyHeld ?? null,
          },
        });
        if (file.uploadedByStudentID) {
          await applyTrustedUploaderEventInDb({
            uploaderStudentId: file.uploadedByStudentID,
            event: "file_approved",
            actorId,
            actorRole: "admin",
            actorLabel,
            triggerFileId: file.id,
          });
        }
        serverCache.clear();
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
      .query(async ({ input, ctx }) => {
        return await getExistingLectureNumbers(
          input.subject,
          input.doctorName,
          input.academicYear,
          {
            collegeId: ctx.student.collegeId ?? DEFAULT_COLLEGE_ID,
            onlyUploaderId:
              ctx.student.role === "professor"
                ? (ctx.student.studentDbId as number)
                : undefined,
          }
        );
      }),

    incrementViews: publicProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input }) => {
        await incrementFileViews(input.fileId);
        return { success: true };
      }),

    shareDetails: publicProcedure
      .input(z.object({ fileId: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file || file.deletedAt) {
          throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود أو لم يعد متاحاً" });
        }
        const actor = await resolveRequestActor(ctx.req);
        const access = evaluateFileAccessForRequest(file, actor);
        if (!access.allowed) {
          throw new TRPCError({ code: access.code, message: access.message });
        }
        return {
          id: file.id,
          fileName: file.fileName,
          fileUrl: file.fileUrl,
          mimeType: file.mimeType,
          kind: (file as any).kind ?? "file",
          youtubeId: (file as any).youtubeId ?? null,
          source: file.source,
          uploaderRole: (file as any).uploaderRole ?? "student",
          professorNote: (file as any).professorNote ?? null,
          professorNoteVersion: Number((file as any).professorNoteVersion ?? 0),
          doctorDisplayBadge:
            file.source === "professor" || (file as any).uploaderRole === "professor"
              ? formatProfessorBadgeLabel(file.doctorName)
              : null,
          uploadedByStudentID: file.uploadedByStudentID ?? -1,
        };
      }),

    preview: publicProcedure
      .input(z.object({ fileId: z.number() }))
      .query(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });

        const actor = await resolveRequestActor(ctx.req);
        const access = evaluateFileAccessForRequest(file, actor);
        if (!access.allowed) {
          throw new TRPCError({ code: access.code, message: access.message });
        }

        if ((file as any).kind === "video") {
          return {
            success: true,
            url: "",
            kind: "video" as const,
            youtubeId: (file as any).youtubeId ?? null,
            fileName: file.title || file.fileName,
            source: file.source,
            professorNote: (file as any).professorNote ?? null,
            professorNoteVersion: Number((file as any).professorNoteVersion ?? 0),
          };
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
          kind: "file" as const,
          youtubeId: null,
          fileName: file.fileName,
          source: file.source,
          professorNote: (file as any).professorNote ?? null,
          professorNoteVersion: Number((file as any).professorNoteVersion ?? 0),
        };
      }),

    download: publicProcedure
      .input(z.object({ fileId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });

        const actor = await resolveRequestActor(ctx.req);
        const access = evaluateFileAccessForRequest(file, actor);
        if (!access.allowed) {
          throw new TRPCError({ code: access.code, message: access.message });
        }
        if ((file as any).kind === "video") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "المحاضرة المرئية تُشاهد داخل المنصة" });
        }
        
        await incrementFileDownloads(input.fileId);
        let seenNoteVersion = 0;
        if (actor && typeof actor.studentDbId === "number" && actor.studentDbId > 0 && actor.role !== "professor") {
          const rec = await recordUserFileDownload(actor.studentDbId, input.fileId);
          seenNoteVersion = rec.seenNoteVersion;
          recordStudentFileViewInDb(
            actor.studentDbId,
            input.fileId,
            actor.collegeId ?? DEFAULT_COLLEGE_ID
          ).catch(() => {});
        }

        // توليد رابط موقع (Presigned URL) صالح لمدة ساعة من B2
        const signedUrl = await storageGetSignedUrl(file.fileKey);
        
        if (!signedUrl) {
          throw new TRPCError({ 
            code: "INTERNAL_SERVER_ERROR", 
            message: "فشل في توليد رابط التحميل، يرجى المحاولة لاحقاً" 
          });
        }

        const note = (file as any).professorNote ?? null;
        const noteVersion = Number((file as any).professorNoteVersion ?? 0);

        return { 
          success: true, 
          url: signedUrl, 
          fileName: file.fileName,
          professorNote: note,
          professorNoteVersion: noteVersion,
          seenNoteVersion,
          shouldShowProfessorNote: Boolean(note && noteVersion > seenNoteVersion),
          doctorDisplayBadge:
            file.source === "professor" || (file as any).uploaderRole === "professor"
              ? formatProfessorBadgeLabel(file.doctorName)
              : null,
        };
      }),

    openVideo: studentProcedure
      .input(z.object({ fileId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file || file.deletedAt) {
          throw new TRPCError({ code: "NOT_FOUND", message: "الفيديو غير موجود" });
        }
        const access = evaluateFileAccess(file, ctx.student);
        if (!access.allowed) {
          throw new TRPCError({ code: access.code, message: access.message });
        }
        if ((file as any).kind !== "video" || !(file as any).youtubeId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "هذا العنصر ليس محاضرة مرئية" });
        }

        await incrementFileViews(input.fileId);
        await incrementFileDownloads(input.fileId);

        let seenNoteVersion = 0;
        if (ctx.student.role !== "professor" && typeof ctx.student.studentDbId === "number" && ctx.student.studentDbId > 0) {
          const rec = await recordUserFileDownload(ctx.student.studentDbId, input.fileId);
          seenNoteVersion = rec.seenNoteVersion;
          recordStudentFileViewInDb(
            ctx.student.studentDbId,
            input.fileId,
            ctx.student.collegeId ?? DEFAULT_COLLEGE_ID
          ).catch(() => {});
        }

        const note = (file as any).professorNote ?? null;
        const noteVersion = Number((file as any).professorNoteVersion ?? 0);

        return {
          success: true,
          youtubeId: (file as any).youtubeId as string,
          professorNote: note,
          professorNoteVersion: noteVersion,
          seenNoteVersion,
          shouldShowProfessorNote: Boolean(note && noteVersion > seenNoteVersion),
          doctorDisplayBadge: formatProfessorBadgeLabel(file.doctorName),
        };
      }),

    markProfessorNoteSeen: studentProcedure
      .input(
        z.object({
          fileId: z.number().int().positive(),
          version: z.number().int().min(0).max(100_000),
        })
      )
      .mutation(async ({ input, ctx }) => {
        assertNotProfessorRole(ctx.student);
        const file = await getAcademicFileById(input.fileId);
        if (!file || file.deletedAt) {
          throw new TRPCError({ code: "NOT_FOUND", message: "العنصر غير موجود" });
        }
        const access = evaluateFileAccess(file, ctx.student);
        if (!access.allowed) {
          throw new TRPCError({ code: access.code, message: access.message });
        }
        await markUserProfessorNoteSeen(
          ctx.student.studentDbId as number,
          input.fileId,
          input.version
        );
        return { success: true };
      }),

    myFiles: studentProcedure.query(async ({ ctx }) => {
      assertNotProfessorRole(ctx.student);
      const rows = await getStudentFiles(ctx.student.studentDbId as number);
      return rows.map((f) => ({
        ...f,
        createdAt: f.createdAt.toISOString(),
      }));
    }),

    getFavorites: studentProcedure.query(async ({ ctx }) => {
      assertNotProfessorRole(ctx.student);
      try {
        const rows = await getStudentFavoritesFromDb(ctx.student.studentDbId as number);
        return rows
          .filter((file) => evaluateFileAccess(file, ctx.student).allowed)
          .map(({ collegeId, visibility, status, deletedAt, ...f }) => ({
          ...f,
          createdAt: f.createdAt.toISOString(),
        }));
      } catch (err) {
        console.error("Error fetching favorites:", err);
        return [];
      }
    }),
    toggleFavorite: studentProcedure
      .input(z.object({ fileId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        assertNotProfessorRole(ctx.student);
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const [file] = await db_inst.select({
          uploadedByStudentID: academicFiles.uploadedByStudentID,
          collegeId: academicFiles.collegeId,
          visibility: academicFiles.visibility,
          isApproved: academicFiles.isApproved,
          status: academicFiles.status,
          deletedAt: academicFiles.deletedAt,
        }).from(academicFiles).where(eq(academicFiles.id, input.fileId)).limit(1);
        if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
        const access = evaluateFileAccess(file, ctx.student);
        if (!access.allowed) throw new TRPCError({ code: access.code, message: access.message });
        return await toggleFavoriteInDb(ctx.student.studentDbId as number, input.fileId);
      }),

    report: verifiedProcedure
      .input(
        z.object({
          fileId: z.number().int().positive(),
          reasonCategory: z.enum(REPORT_REASON_CATEGORIES).default("other"),
          details: z
            .string()
            .transform((v) => normalizePlainUserText(v, false))
            .pipe(z.string().max(500))
            .optional(),
          reason: z
            .string()
            .transform((v) => normalizePlainUserText(v, false))
            .pipe(z.string().max(500))
            .optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file || file.deletedAt) {
          throw new TRPCError({ code: "NOT_FOUND", message: "الملف غير موجود" });
        }
        const access = evaluateFileAccess(file, ctx.student);
        if (!access.allowed) {
          throw new TRPCError({ code: access.code, message: access.message });
        }
        if (file.visibility === "private") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن الإبلاغ عن ملف خاص" });
        }
        if (file.uploadedByStudentID === ctx.student.studentDbId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكنك الإبلاغ عن ملفك الخاص" });
        }

        const effectiveDetails = input.details ?? input.reason;
        const reportRes = await reportAcademicFileByStudent(
          input.fileId,
          ctx.student.studentDbId as number,
          effectiveDetails,
          input.reasonCategory
        );
        if (reportRes.reported) {
          serverCache.clear();
        }
        return {
          success: true,
          alreadyReported: reportRes.alreadyReported,
          message: reportRes.alreadyReported
            ? "تم تسجيل بلاغك على هذا الملف مسبقاً، وهو قيد المراجعة."
            : "تم إرسال البلاغ بنجاح، سيقوم المشرفون بمراجعة الملف.",
        };
      }),

    delete: studentProcedure
      .input(z.object({ fileId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const file = await getAcademicFileById(input.fileId);
        if (!file) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "الملف غير موجود",
          });
        }

        const isOwner = file.uploadedByStudentID === ctx.student.studentDbId;
        if (!isOwner && !ctx.student.isAdmin) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "ليس لديك صلاحية لحذف هذا الملف",
          });
        }

        if (file.deletedAt) {
          const ownRole = ctx.student.role === "professor" ? "professor" : "student";
          if (!ctx.student.isAdmin && file.deletedByRole !== ownRole) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "هذا الملف مخفي من قبل الإدارة أو المشرفين ولا يمكن تعديل حالة حذفه",
            });
          }
          return { success: true };
        }

        await deleteAcademicFile(input.fileId, {
          deletedBy: ctx.student.studentDbId > 0 ? ctx.student.studentDbId : null,
          deletedByRole: ctx.student.isAdmin
            ? "admin"
            : ctx.student.role === "professor"
              ? "professor"
              : "student",
        });
        serverCache.clear();
        return { success: true };
      }),
  }),



  stats: statsRouter,

  students: router({
    getMyCourses: studentProcedure.query(async ({ ctx }) => {
      assertNotProfessorRole(ctx.student);
      const id = ctx.student.studentDbId;
      if (typeof id !== "number") throw new TRPCError({ code: "BAD_REQUEST" });
      const selected = await getStudentSelectedCoursesFromDb(
        id,
        ctx.student.collegeId ?? DEFAULT_COLLEGE_ID
      );
      return selected.map((c) => c.canonicalLabel);
    }),

    addCourse: studentProcedure
      .input(z.object({ courseId: z.string().trim().min(1).max(255) }))
      .mutation(async ({ input, ctx }) => {
        assertNotProfessorRole(ctx.student);
        const id = ctx.student.studentDbId;
        if (typeof id !== "number") throw new TRPCError({ code: "BAD_REQUEST" });
        const collegeId = ctx.student.collegeId ?? DEFAULT_COLLEGE_ID;
        const current = await getStudentSelectedCoursesFromDb(id, collegeId);
        const currentLabels = current.map((c) => c.canonicalLabel);
        const { resolveSubjectMetadata } = await import("../shared/libraryCatalog");
        const nextMeta = resolveSubjectMetadata(input.courseId);
        if (current.some((c) => c.id.toUpperCase() === nextMeta.id.toUpperCase())) {
          return { success: true };
        }
        if (current.length >= 6) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكنك إضافة أكثر من 6 مواد" });
        }
        await syncStudentSelectedCoursesInDb(id, collegeId, [
          ...currentLabels,
          nextMeta.canonicalLabel,
        ]);
        return { success: true };
      }),

    removeCourse: studentProcedure
      .input(z.object({ courseId: z.string().trim().min(1).max(255) }))
      .mutation(async ({ input, ctx }) => {
        assertNotProfessorRole(ctx.student);
        const id = ctx.student.studentDbId;
        if (typeof id !== "number") throw new TRPCError({ code: "BAD_REQUEST" });
        const collegeId = ctx.student.collegeId ?? DEFAULT_COLLEGE_ID;
        const { resolveSubjectMetadata } = await import("../shared/libraryCatalog");
        const targetMeta = resolveSubjectMetadata(input.courseId);
        const current = await getStudentSelectedCoursesFromDb(id, collegeId);
        const remaining = current
          .filter((c) => c.id.toUpperCase() !== targetMeta.id.toUpperCase())
          .map((c) => c.canonicalLabel);
        await syncStudentSelectedCoursesInDb(id, collegeId, remaining);
        return { success: true };
      }),

    getEnrolledCourses: studentProcedure.query(async ({ ctx }) => {
      assertNotProfessorRole(ctx.student);
      const id = ctx.student.studentDbId;
      if (typeof id !== "number") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن تنفيذ هذه العملية بحساب الإدارة" });
      }
      const selected = await getStudentSelectedCoursesFromDb(
        id,
        ctx.student.collegeId ?? DEFAULT_COLLEGE_ID
      );
      return selected.map((c) => c.canonicalLabel);
    }),
    completeOnboarding: studentProcedure
      .input(z.object({ enrolledCourses: z.any() }))
      .mutation(async ({ input, ctx }) => {
        assertNotProfessorRole(ctx.student);
        const id = ctx.student.studentDbId;
        if (typeof id !== "number") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن تنفيذ هذه العملية بحساب الإدارة" });
        }
        let courses: unknown = input.enrolledCourses;
        if (typeof courses === "string") {
          try { courses = JSON.parse(courses); }
          catch { throw new TRPCError({ code: "BAD_REQUEST", message: "قائمة المواد غير صالحة" }); }
        }
        if (!Array.isArray(courses) || courses.length < 1 || courses.length > 6 ||
            courses.some((course) => typeof course !== "string" || !course.trim() || course.trim().length > 255)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "اختر من مادة واحدة إلى 6 مواد لهذا الفصل" });
        }
        const normalizedCourses = (courses as string[]).map((course) => course.trim());
        if (new Set(normalizedCourses.map((course) => course.toLocaleLowerCase("ar"))).size !== normalizedCourses.length) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن اختيار المادة نفسها أكثر من مرة" });
        }
        const collegeId = ctx.student.collegeId ?? DEFAULT_COLLEGE_ID;
        await syncStudentSelectedCoursesInDb(id, collegeId, normalizedCourses);
        return { success: true };
      }),
    saveEnrolledCourses: studentProcedure
      .input(z.array(z.string().trim().min(1).max(255)).min(1).max(6).refine(
        (courses) => new Set(courses.map((course) => course.toLocaleLowerCase("ar"))).size === courses.length,
        "لا يمكن تكرار المادة نفسها",
      ))
      .mutation(async ({ input, ctx }) => {
        assertNotProfessorRole(ctx.student);
        const id = ctx.student.studentDbId;
        if (typeof id !== "number") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن تنفيذ هذه العملية بحساب الإدارة" });
        }
        const collegeId = ctx.student.collegeId ?? DEFAULT_COLLEGE_ID;
        await syncStudentSelectedCoursesInDb(id, collegeId, input);
        return { success: true };
      }),
    resetSemester: studentProcedure.mutation(async ({ ctx }) => {
      assertNotProfessorRole(ctx.student);
      const id = ctx.student.studentDbId;
      if (typeof id !== "number") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "لا يمكن تنفيذ هذه العملية بحساب الإدارة" });
      }
      await resetStudentCourses(id);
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
