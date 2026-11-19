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
      z.object({
        studentID: z.string().min(1, "يرجى إدخال رقم القيد"),
        fullName: z.string().min(1, "يرجى إدخال الاسم الكامل"),
        email: z.string().email("يجب إدخال بريد إلكتروني صحيح").optional(),
        // Simplified password requirement: minimum 8 characters only, no complexity rules
        password: z.string().min(8, "كلمة المرور يجب أن تكون 8 أحرف على الأقل"),
        // Security question removed from student registration flow (kept optional for legacy callers)
        securityQuestion: z.string().optional(),
        securityAnswer: z.string().optional(),
        role: z.enum(["student", "professor"]).default("student"),
        inviteCode: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      try {
        let verifiedInviteCodeId: number | null = null;
        if (input.role === "professor") {
          const { getDb } = await import("./db");
          const db_inst = await getDb();
          if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: GENERIC_SERVER_ERROR_MSG });
          const { professorInviteCodes } = await import("../drizzle/schema");
          
          const invite = await db_inst.select().from(professorInviteCodes).where(
            and(
              eq(professorInviteCodes.code, input.inviteCode || ""),
              eq(professorInviteCodes.status, "active")
            )
          );
          if (invite.length === 0) {
            throw new TRPCError({ code: "FORBIDDEN", message: "كود الدعوة غير صحيح أو ملغى." });
          }
          verifiedInviteCodeId = invite[0].id;

          if (!input.studentID || input.studentID.trim() === "") {
            input.studentID = `PROF-${Date.now()}`;
          }
        }
        
        const existing = await getStudentByID(input.studentID);
        if (existing) throw new TRPCError({ code: "CONFLICT", message: "رقم القيد مسجل مسبقاً" });
        const existingEmail = input.email ? await getStudentByEmail(input.email) : null;
        if (existingEmail) throw new TRPCError({ code: "CONFLICT", message: "البريد الإلكتروني مسجل مسبقاً" });
        const passwordHash = await hashPassword(input.password);
        await createStudent(
          input.studentID.trim(),
          passwordHash,
          sanitize(input.fullName),
          null,
          null,
          input.role,
          input.email ? sanitize(input.email) : undefined
        );
        const student = await getStudentByID(input.studentID.trim());
        if (!student) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: GENERIC_SERVER_ERROR_MSG });

        if (verifiedInviteCodeId) {
          const { getDb } = await import("./db");
          const db_inst = await getDb();
          if (db_inst) {
            const { professorInviteCodes } = await import("../drizzle/schema");
            await db_inst.update(professorInviteCodes)
              .set({ status: "used", usedByStudentId: student.id, usedAt: new Date() })
              .where(eq(professorInviteCodes.id, verifiedInviteCodeId));
          }
        }

        // Send Notification to Admin
        const db_inst = await getDb();
        if (db_inst) {
          await db_inst.insert(adminNotifications).values({
            type: "NEW_STUDENT",
            title: "طالب جديد ينتظر المراجعة",
            message: `انضم الطالب ${input.fullName} (${input.studentID}) للمنصة وهو بانتظار الاعتماد.`,
            referenceId: student.id.toString(),
          });
        }

        // Stage 4: Background sync to private Google Sheet (id, الاسم, رقم القيد, الإيميل, التخصص, التاريخ)
        // Executed asynchronously in try/catch; never blocks or fails student registration.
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
          message: "تم إرسال طلب التسجيل بنجاح، يرجى انتظار موافقة الإدارة قبل تسجيل الدخول. سيتم إخطارك عند قبول طلبك.",
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.register", err);
      }
    }),

  forgotPassword: publicProcedure
    .input(z.object({ email: z.string().email("يجب إدخال بريد إلكتروني صحيح") }))
    .mutation(async ({ input }) => {
      try {
        const student = await getStudentByEmail(input.email);
        if (!student) {
          // Always return success even if email not found to prevent email enumeration
          return { success: true, message: "إذا كان البريد مسجلاً لدينا، ستصلك رسالة الاستعادة قريباً." };
        }

        const frontendUrl = process.env.FRONTEND_URL?.trim();
        if (!frontendUrl) {
          throw new Error("FRONTEND_URL environment variable is required to build password reset link");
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
        await sendResetEmail(student.email!, resetLink);

        return { success: true, message: "إذا كان البريد مسجلاً لدينا، ستصلك رسالة الاستعادة قريباً." };
      } catch (err) {
        rethrowOrWrapServerError("auth.forgotPassword", err);
      }
    }),

  resetPassword: publicProcedure
    .input(z.object({ token: z.string(), newPassword: z.string().min(8, "كلمة المرور يجب أن تكون 8 أحرف على الأقل") }))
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

        const passwordHash = await hashPassword(input.newPassword);
        // Single-use enforcement: atomically match resetToken hash and clear it
        const updateRes = await db
          .update(students)
          .set({
            passwordHash,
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
    .input(z.object({ studentID: z.string(), password: z.string() }))
    .mutation(async ({ input }) => {
      try {
        const student = await getStudentByID(input.studentID.trim());
        if (!student) {
          // Constant-time dummy bcrypt compare so non-existent studentID has same timing as wrong password
          await verifyPassword(input.password, DUMMY_BCRYPT_HASH);
          throw new TRPCError({ code: "UNAUTHORIZED", message: STUDENT_INVALID_CREDENTIALS_MSG });
        }

        // Always verify password FIRST before revealing any account state
        const valid = student.passwordHash
          ? await verifyPassword(input.password, student.passwordHash)
          : (await verifyPassword(input.password, DUMMY_BCRYPT_HASH)) && false;

        if (!valid) {
          const attempts = (student.failedAttempts || 0) + 1;
          const isNowLocked = attempts >= 5;
          await updateStudent(student.id, {
            failedAttempts: attempts,
            lockoutUntil: isNowLocked ? new Date(Date.now() + 15 * 60 * 1000) : student.lockoutUntil,
          });
          if (isNowLocked && (!student.lockoutUntil || student.lockoutUntil <= new Date())) {
            const db_inst = await getDb();
            if (db_inst) {
              await db_inst.insert(adminNotifications).values({
                type: "SYSTEM_ERROR",
                title: "تنبيه أمني: محاولات دخول فاشلة",
                message: `تم قفل حساب الطالب ${student.fullName} (${student.studentID}) مؤقتاً بسبب 5 محاولات دخول فاشلة متتالية.`,
                referenceId: student.id.toString(),
              });
            }
          }
          throw new TRPCError({ code: "UNAUTHORIZED", message: STUDENT_INVALID_CREDENTIALS_MSG });
        }

        // Password is valid — now check lockout, registration status, and manual lock
        if (student.lockoutUntil && student.lockoutUntil > new Date()) {
          const remaining = Math.ceil((student.lockoutUntil.getTime() - Date.now()) / 60000);
          throw new TRPCError({ code: "FORBIDDEN", message: `الحساب مقفل مؤقتاً. حاول مرة أخرى بعد ${remaining} دقيقة` });
        }

        const regStatus = (student as any).registrationStatus;
        if (regStatus === "rejected") {
          throw new TRPCError({ code: "FORBIDDEN", message: `تم رفض طلب تسجيلك: ${(student as any).rejectionReason || "بدون سبب مسجل"}` });
        }
        if (regStatus === "suspended") {
          throw new TRPCError({ code: "FORBIDDEN", message: "تم تعليق حسابك، يرجى التواصل مع الإدارة" });
        }

        if (student.isAccountLocked) {
          throw new TRPCError({ code: "FORBIDDEN", message: "تم تعطيل حسابك من قبل الإدارة" });
        }

        // Success: reset attempts and record login
        await updateStudent(student.id, {
          failedAttempts: 0,
          lockoutUntil: null,
          lastInteractionAt: new Date(),
          lastLoginAt: new Date()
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
          student: {
            id: student.id,
            studentID: student.studentID,
            fullName: student.fullName,
            role: student.role,
            isAdmin: false,
            moderatorPermissions: student.moderatorPermissions || null,
            isModerator: student.isModerator,
            requiresEmailUpdate,
          },
        };
      } catch (err) {
        rethrowOrWrapServerError("auth.login", err);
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
        const totpOk = verifyAdminTotpOrBackupCode(input.totpCode, totpSecret, {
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
    return {
      ...ctx.student,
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
      isAdmin: student?.role === "admin",
      professorOnboardingCompleted: student?.professorOnboardingCompleted ?? false,
      professorName: student?.professorName ?? null,
    };
  }),

  switchProfile: studentProcedure
    .input(z.object({ targetProfile: z.enum(["student", "moderator"]) }))
    .mutation(async ({ input, ctx }) => {
      const student = await getStudentByDbId(ctx.student.studentDbId as number);
      if (!student) throw new TRPCError({ code: "NOT_FOUND" });
      
      if (input.targetProfile === "moderator" && !student.isModerator && student.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "ليس لديك حساب إشراف" });
      }

      // If switching to moderator, we use their system role (which should be moderator or admin).
      // If switching to student, we force role to be 'student' for this session.
      const sessionRole = input.targetProfile === "moderator" ? student.role : "student";
      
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

  getSecurityQuestion: publicProcedure
    .input(z.object({ studentID: z.string(), email: z.string() }))
    .query(async ({ input }) => {
      const student = await getStudentByID(input.studentID);
      if (
        !student ||
        student.email?.trim().toLowerCase() !== input.email.trim().toLowerCase()
      ) {
        throw new TRPCError({ code: "NOT_FOUND", message: "البيانات غير متطابقة" });
      }
      if (!student.securityQuestion) {
        throw new TRPCError({ code: "NOT_FOUND", message: "لا يوجد سؤال أمان" });
      }
      return { securityQuestion: student.securityQuestion };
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
      .input(z.object({ count: z.number().min(1).max(100) }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const { getDb } = await import("./db");
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { professorInviteCodes } = await import("../drizzle/schema");
        
        const newCodes: string[] = [];
        for (let i = 0; i < input.count; i++) {
          const randomPart = Math.random().toString(36).substring(2, 6).toUpperCase();
          const randomPart2 = Math.random().toString(36).substring(2, 6).toUpperCase();
          newCodes.push(`PROF-${randomPart}-${randomPart2}`);
        }
        
        await db_inst.insert(professorInviteCodes).values(
          newCodes.map(code => ({ code, status: "active" as const }))
        );
        
        return { success: true, codes: newCodes };
      }),
    listAllInvites: adminProcedure
      .query(async ({ ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const { getDb } = await import("./db");
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { professorInviteCodes, students } = await import("../drizzle/schema");
        const { eq, desc } = await import("drizzle-orm");
        
        const records = await db_inst
          .select({
            id: professorInviteCodes.id,
            code: professorInviteCodes.code,
            status: professorInviteCodes.status,
            createdAt: professorInviteCodes.createdAt,
            usedAt: professorInviteCodes.usedAt,
            studentName: students.fullName,
          })
          .from(professorInviteCodes)
          .leftJoin(students, eq(professorInviteCodes.usedByStudentId, students.id))
          .orderBy(desc(professorInviteCodes.createdAt));
          
        return records;
      }),
    revokeInvite: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (!ctx.student.isAdmin) throw new TRPCError({ code: "FORBIDDEN" });
        const { getDb } = await import("./db");
        const db_inst = await getDb();
        if (!db_inst) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { professorInviteCodes } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        
        await db_inst.update(professorInviteCodes)
          .set({ status: "revoked" })
          .where(eq(professorInviteCodes.id, input.id));
          
        return { success: true };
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
        await db_inst
          .update(students)
          .set({ verificationStatus: input.status })
          .where(eq(students.id, input.studentDbId));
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
        
        await db_inst.update(students).set({
          registrationStatus: 'rejected',
          rejectionReason: input.reason
        }).where(eq(students.id, input.userId));
        return { success: true, message: "تم رفض طلب التسجيل" };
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
        const ALLOWED_MIME_TYPES = [
          "application/pdf",
          "application/msword",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "image/jpeg",
          "image/png",
          "image/webp"
        ];
        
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

        if (ctx.student.verificationStatus !== 'VERIFIED' && !ctx.student.isAdmin) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "حسابك قيد المراجعة، لا يمكنك رفع الملفات حتى يتم التفعيل من الإدارة." });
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

        const inspectionBuffer = isOffice
          ? await storageGetFullObject(input.fileKey)
          : await storageGetFirstBytes(input.fileKey, 4100);
        const magicResult = await verifyMagicBytes(inspectionBuffer, input.mimeType);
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
