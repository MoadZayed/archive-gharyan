import { TRPCError } from "@trpc/server";
import { publicProcedure } from "./trpc";
import { ENV } from "./env";
import { verifyToken, verifyAdminToken } from "../auth";
import { getStudentByDbId } from "../db";
import { DEFAULT_COLLEGE_ID } from "../../drizzle/schema";

export function extractBearerOrCookieToken(req: any): string | undefined {
  return (
    req?.headers?.authorization?.replace("Bearer ", "") ||
    req?.cookies?.auth_token ||
    req?.headers?.cookie?.match(/(?:^|;\s*)auth_token=([^;]*)/)?.[1]
  );
}

/**
 * Returns true if the token was issued BEFORE the account's `passwordChangedAt` timestamp.
 * Any session JWT issued prior to a password change/reset is immediately revoked (`401`).
 */
export function isTokenRevokedByPasswordChange(
  decoded: { iat?: number; iatMs?: number },
  passwordChangedAt: Date | string | null | undefined
): boolean {
  if (!passwordChangedAt) return false;
  const changedMs =
    passwordChangedAt instanceof Date
      ? passwordChangedAt.getTime()
      : new Date(passwordChangedAt).getTime();
  if (!Number.isFinite(changedMs)) return false;

  const issuedMs =
    typeof decoded.iatMs === "number"
      ? decoded.iatMs
      : typeof decoded.iat === "number"
        ? decoded.iat * 1000
        : 0;

  return issuedMs < changedMs;
}

/**
 * Student/Professor/Moderator procedure:
 * Strictly accepts student session tokens (`aud="student"`).
 * Admin tokens (`aud="admin"`) are rejected here to enforce strict token isolation.
 */
export const studentProcedure = publicProcedure.use(async ({ ctx, path, next }) => {
  const token = extractBearerOrCookieToken(ctx.req);
  if (!token) throw new TRPCError({ code: "UNAUTHORIZED", message: "يرجى تسجيل الدخول" });

  const decoded = verifyToken(token);
  if (!decoded) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "جلسة غير صالحة أو غير مصرح بها لهذا المسار" });
  }

  const studentData =
    typeof decoded.studentDbId === "number" ? await getStudentByDbId(decoded.studentDbId) : null;

  if (!studentData) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "الحساب غير موجود أو تم حذفه" });
  }

  if (isTokenRevokedByPasswordChange(decoded, (studentData as any).passwordChangedAt)) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "تم تغيير كلمة المرور، يرجى تسجيل الدخول مجدداً",
    });
  }

  if (studentData.isAccountLocked) {
    throw new TRPCError({ code: "FORBIDDEN", message: "تم تعطيل حسابك مؤقتاً من قبل الإدارة" });
  }

  if (studentData.registrationStatus === "rejected" || studentData.registrationStatus === "suspended") {
    throw new TRPCError({ code: "FORBIDDEN", message: "تم تعطيل أو رفض حسابك من قبل الإدارة" });
  }

  // Enforce forced password change (e.g. after Admin-assisted professor password reset)
  const allowedDuringForcedChange = new Set(["auth.me", "auth.changePassword", "auth.logout"]);
  if (studentData.mustChangePassword && !allowedDuringForcedChange.has(path)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "يجب تعيين كلمة مرور جديدة قبل متابعة استخدام المنصة",
    });
  }

  const freshIsModerator = studentData.isModerator ?? false;
  const freshModeratorPermissions = freshIsModerator ? (studentData.moderatorPermissions ?? null) : null;

  // Always derive role from DB (never trust a tampered client role)
  const effectiveRole =
    studentData.role === "moderator" && decoded.role === "student"
      ? "student"
      : studentData.role;

  return next({
    ctx: {
      ...ctx,
      student: {
        ...decoded,
        collegeId: studentData.collegeId ?? DEFAULT_COLLEGE_ID,
        studentID: studentData.studentID || studentData.teacherUsername || decoded.studentID,
        teacherUsername: studentData.teacherUsername ?? null,
        role: effectiveRole,
        registrationStatus: studentData.registrationStatus || "pending",
        verificationStatus: studentData.verificationStatus || "PENDING",
        mustChangePassword: Boolean(studentData.mustChangePassword),
        isOAuth: Boolean(studentData.googleId),
        isAdmin: false,
        isModerator: freshIsModerator,
        moderatorPermissions: freshModeratorPermissions,
      },
    },
  });
});

export type StudentSessionContext = {
  collegeId: number;
  studentID: string;
  teacherUsername?: string | null;
  studentDbId: number;
  role: string;
  registrationStatus?: string;
  verificationStatus: string;
  mustChangePassword?: boolean;
  isOAuth: boolean;
  isAdmin: boolean;
  isModerator?: boolean;
  moderatorPermissions?: string | null;
};

export const optionalStudentProcedure = publicProcedure.use(async ({ ctx, next }) => {
  const token = extractBearerOrCookieToken(ctx.req);
  if (!token) return next({ ctx: { ...ctx, student: null as StudentSessionContext | null } });

  // 1. Check if it is an Admin token (aud="admin")
  const adminDecoded = verifyAdminToken(token);
  if (adminDecoded) {
    const adminStudent: StudentSessionContext = {
      collegeId: DEFAULT_COLLEGE_ID,
      studentID: adminDecoded.studentID,
      studentDbId: -1,
      role: "admin",
      verificationStatus: "VERIFIED",
      isOAuth: false,
      isAdmin: true,
      isModerator: false,
      moderatorPermissions: null,
    };
    return next({
      ctx: {
        ...ctx,
        student: adminStudent as StudentSessionContext | null,
      },
    });
  }

  // 2. Otherwise check if it is a Student token (aud="student")
  const decoded = verifyToken(token);
  if (!decoded) return next({ ctx: { ...ctx, student: null as StudentSessionContext | null } });

  const studentData =
    typeof decoded.studentDbId === "number" ? await getStudentByDbId(decoded.studentDbId) : null;
  if (!studentData) return next({ ctx: { ...ctx, student: null as StudentSessionContext | null } });
  if (isTokenRevokedByPasswordChange(decoded, (studentData as any).passwordChangedAt)) {
    return next({ ctx: { ...ctx, student: null as StudentSessionContext | null } });
  }
  if (
    studentData.isAccountLocked ||
    studentData.registrationStatus === "rejected" ||
    studentData.registrationStatus === "suspended"
  ) {
    return next({ ctx: { ...ctx, student: null as StudentSessionContext | null } });
  }

  const freshIsModerator = studentData.isModerator ?? false;
  const freshModeratorPermissions = freshIsModerator ? (studentData.moderatorPermissions ?? null) : null;

  const studentCtx: StudentSessionContext = {
    ...decoded,
    collegeId: studentData.collegeId ?? DEFAULT_COLLEGE_ID,
    studentID: studentData.studentID || studentData.teacherUsername || decoded.studentID,
    teacherUsername: studentData.teacherUsername ?? null,
    role:
      studentData.role === "moderator" && decoded.role === "student"
        ? "student"
        : studentData.role,
    registrationStatus: studentData.registrationStatus || "pending",
    verificationStatus: studentData.verificationStatus || "PENDING",
    mustChangePassword: Boolean(studentData.mustChangePassword),
    isOAuth: Boolean(studentData.googleId),
    isAdmin: false,
    isModerator: freshIsModerator,
    moderatorPermissions: freshModeratorPermissions,
  };

  return next({
    ctx: {
      ...ctx,
      student: studentCtx as StudentSessionContext | null,
    },
  });
});

export const verifiedProcedure = studentProcedure.use(async ({ ctx, next }) => {
  if (!ctx.student) throw new TRPCError({ code: "UNAUTHORIZED" });
  if (
    ctx.student.verificationStatus !== "VERIFIED" ||
    ctx.student.registrationStatus !== "approved"
  ) {
    throw new TRPCError({ code: "FORBIDDEN", message: "حسابك قيد المراجعة حالياً، لا يمكن إتمام هذه العملية قبل موافقة الإدارة" });
  }
  return next();
});

/**
 * Isolated Admin-only procedure:
 * Strictly requires an Admin JWT signed with ADMIN_JWT_SECRET and `aud="admin"`.
 * Student tokens are ALWAYS rejected here.
 */
export const adminProcedure = publicProcedure.use(async ({ ctx, next }) => {
  const token = extractBearerOrCookieToken(ctx.req);
  if (!token) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "يرجى تسجيل الدخول كمسؤول" });
  }
  const adminDecoded = verifyAdminToken(token);
  if (!adminDecoded) {
    throw new TRPCError({ code: "FORBIDDEN", message: "هذه الصلاحية مخصصة للإدارة فقط (توكن غير صالح أو غير مصرح)" });
  }
  return next({
    ctx: {
      ...ctx,
      student: {
        collegeId: DEFAULT_COLLEGE_ID,
        studentID: adminDecoded.studentID,
        studentDbId: -1 as number,
        role: "admin",
        verificationStatus: "VERIFIED",
        isOAuth: false,
        isAdmin: true,
        isModerator: false,
        moderatorPermissions: null as string | null,
      },
    },
  });
});

/**
 * Shared Admin OR Moderator procedure (for pending student/file approvals):
 * Accepts either a valid Admin token (aud="admin") or a verified Moderator student token.
 */
export const moderatorProcedure = publicProcedure.use(async ({ ctx, next }) => {
  const token = extractBearerOrCookieToken(ctx.req);
  if (!token) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "يرجى تسجيل الدخول" });
  }

  const adminDecoded = verifyAdminToken(token);
  if (adminDecoded) {
    return next({
      ctx: {
        ...ctx,
        student: {
          collegeId: DEFAULT_COLLEGE_ID,
          studentID: adminDecoded.studentID,
          studentDbId: -1 as number,
          role: "admin",
          verificationStatus: "VERIFIED",
          isOAuth: false,
          isAdmin: true,
          isModerator: false,
          moderatorPermissions: null as string | null,
        },
      },
    });
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "انتهت صلاحية الجلسة" });
  }

  const studentData =
    typeof decoded.studentDbId === "number" ? await getStudentByDbId(decoded.studentDbId) : null;
  if (studentData && isTokenRevokedByPasswordChange(decoded, (studentData as any).passwordChangedAt)) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "تم تغيير كلمة المرور، يرجى تسجيل الدخول مجدداً" });
  }
  if (
    !studentData ||
    studentData.isAccountLocked ||
    !studentData.isModerator ||
    studentData.registrationStatus !== "approved" ||
    studentData.verificationStatus !== "VERIFIED" ||
    studentData.mustChangePassword
  ) {
    throw new TRPCError({ code: "FORBIDDEN", message: "هذه الصلاحية مخصصة للمشرفين والإدارة فقط" });
  }

  return next({
    ctx: {
      ...ctx,
      student: {
        ...decoded,
        collegeId: studentData.collegeId ?? DEFAULT_COLLEGE_ID,
        role: "moderator",
        verificationStatus: "VERIFIED",
        isOAuth: false,
        isAdmin: false,
        isModerator: true,
        moderatorPermissions: studentData.moderatorPermissions ?? null,
      },
    },
  });
});

/**
 * Resolves an authenticated actor (Admin or active Student/Professor/Moderator) from an HTTP request.
 * Enforces:
 * - Separate Admin JWT verification (`verifyAdminToken`) vs Student JWT verification (`verifyToken`)
 * - Fresh DB lookup for student/moderator status, role, `collegeId`, lock/suspension, and `passwordChangedAt` revocation
 */
export async function resolveRequestActor(req: any): Promise<StudentSessionContext | null> {
  const token = extractBearerOrCookieToken(req);
  if (!token) return null;

  const adminDecoded = verifyAdminToken(token);
  if (adminDecoded) {
    return {
      collegeId: DEFAULT_COLLEGE_ID,
      studentID: adminDecoded.studentID,
      studentDbId: -1,
      role: "admin",
      verificationStatus: "VERIFIED",
      isOAuth: false,
      isAdmin: true,
      isModerator: false,
      moderatorPermissions: null,
    };
  }

  const decoded = verifyToken(token);
  if (!decoded || typeof decoded.studentDbId !== "number") return null;

  const studentData = await getStudentByDbId(decoded.studentDbId);
  if (!studentData) return null;
  if (isTokenRevokedByPasswordChange(decoded, (studentData as any).passwordChangedAt)) {
    return null;
  }
  if (
    studentData.isAccountLocked ||
    studentData.mustChangePassword ||
    studentData.registrationStatus === "rejected" ||
    studentData.registrationStatus === "suspended"
  ) {
    return null;
  }

  const freshIsModerator = Boolean(studentData.isModerator);
  return {
    ...decoded,
    collegeId: studentData.collegeId ?? DEFAULT_COLLEGE_ID,
    studentID: studentData.studentID || studentData.teacherUsername || decoded.studentID,
    teacherUsername: studentData.teacherUsername ?? null,
    role:
      studentData.role === "moderator" && decoded.role === "student"
        ? "student"
        : studentData.role,
    registrationStatus: studentData.registrationStatus || "pending",
    verificationStatus: studentData.verificationStatus || "PENDING",
    mustChangePassword: Boolean(studentData.mustChangePassword),
    isOAuth: Boolean(studentData.googleId),
    isAdmin: false,
    isModerator: freshIsModerator,
    moderatorPermissions: freshIsModerator ? (studentData.moderatorPermissions ?? null) : null,
  };
}

/**
 * Centralized file visibility, approval, and multi-college access guard.
 * Used by HTTP download, tRPC preview/download, comments, reviews, collections, and analytics.
 */
export function evaluateFileAccess(
  file: {
    uploadedByStudentID: number;
    visibility?: string | null;
    isApproved?: boolean | null;
    status?: string | null;
    deletedAt?: Date | string | null;
    collegeId?: number | null;
  },
  actor: StudentSessionContext | null
): { allowed: true } | { allowed: false; status: 403 | 404; code: "FORBIDDEN" | "NOT_FOUND"; message: string } {
  if (file.deletedAt) {
    return {
      allowed: false,
      status: 404,
      code: "NOT_FOUND",
      message: "الملف غير موجود أو تم حذفه",
    };
  }

  const fileCollegeId = file.collegeId ?? DEFAULT_COLLEGE_ID;
  const isPrivate = file.visibility === "private";
  const isPendingOrUnapproved = !file.isApproved || file.status !== "approved";

  if (actor?.isAdmin) {
    return { allowed: true };
  }

  if (!actor || actor.role === "guest") {
    return { allowed: false, status: 403, code: "FORBIDDEN" as const, message: "يرجى تسجيل الدخول لتصفح ملفات الكلية" };
  }

  // Phase 2 strict isolation: Professors may ONLY access their OWN files (`uploadedByStudentID === actor.studentDbId`).
  // They are strictly blocked from reading, previewing, downloading, or interacting with any student file.
  if (actor && actor.role === "professor" && actor.studentDbId !== file.uploadedByStudentID) {
    return {
      allowed: false,
      status: 403,
      code: "FORBIDDEN",
      message: "حساب الأستاذ مخصص لإدارة منشوراته فقط ولا يمكنه الوصول إلى أرشيف الطلاب",
    };
  }

  // Strict multi-college isolation for authenticated non-admin users
  if (actor && actor.collegeId !== fileCollegeId) {
    return {
      allowed: false,
      status: 403,
      code: "FORBIDDEN",
      message: "غير مصرح بالوصول إلى ملفات كلية أخرى",
    };
  }

  const isAuthenticatedMember = Boolean(
    actor &&
      actor.role !== "guest" &&
      typeof actor.studentDbId === "number" &&
      actor.studentDbId > 0
  );
  const isOwner = Boolean(isAuthenticatedMember && actor!.studentDbId === file.uploadedByStudentID);
  const isSameCollegeModerator = Boolean(
    isAuthenticatedMember && actor!.isModerator && actor!.collegeId === fileCollegeId
  );

  if (isPrivate) {
    if (!isAuthenticatedMember) {
      return {
        allowed: false,
        status: 403,
        code: "FORBIDDEN",
        message: "هذا الملف خاص، يرجى تسجيل الدخول",
      };
    }
    if (!isOwner) {
      return {
        allowed: false,
        status: 403,
        code: "FORBIDDEN",
        message: "هذا الملف خاص بصاحبه فقط",
      };
    }
    return { allowed: true };
  }

  if (isPendingOrUnapproved) {
    if (!isAuthenticatedMember || (!isOwner && !isSameCollegeModerator)) {
      return {
        allowed: false,
        status: 403,
        code: "FORBIDDEN",
        message: "غير مصرح بالوصول إلى ملف قيد المراجعة",
      };
    }
  }

  return { allowed: true };
}

/**
 * Anonymous file requests stay inside the default college and use non-owner `studentDbId: 0`
 * (never `-1`, which is used by admin contexts and legacy seeded files).
 */
export function evaluateFileAccessForRequest(
  file: Parameters<typeof evaluateFileAccess>[0],
  actor: StudentSessionContext | null,
) {
  const scopedActor: StudentSessionContext = actor ?? {
    collegeId: DEFAULT_COLLEGE_ID,
    studentID: "anonymous",
    studentDbId: 0,
    role: "guest",
    verificationStatus: "PENDING",
    isOAuth: false,
    isAdmin: false,
    isModerator: false,
  };
  return evaluateFileAccess(file, scopedActor);
}

/**
 * Throws `FORBIDDEN` if the authenticated caller is a `professor` account.
 * Used across student-only archive browsing, search, leaderboard, comments, reviews, citations, and collections.
 */
export function assertNotProfessorRole(actor: { role?: string | null } | null | undefined): void {
  if (actor && actor.role === "professor") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "حساب الأستاذ مخصص لبوابة النشر الأكاديمي الخاصة به فقط ولا يمكنه تصفح أرشيف الطلاب",
    });
  }
}

/**
 * Phase 2 RSS policy: permanently closes `/api/rss/public-files` (`410 Gone`)
 * so unauthenticated visitors/crawlers and professor accounts can never scrape student archive metadata.
 */
export function evaluatePublicFilesRssAccess(): {
  statusCode: 410;
  body: { error: string };
} {
  return {
    statusCode: 410,
    body: {
      error: "تم إيقاف خلاصة RSS العامة لحماية خصوصية الأرشيف الأكاديمي.",
    },
  };
}

/**
 * Centralized soft-delete restore policy:
 * - System Admins (`actor.isAdmin`) may restore any soft-deleted file (including legacy rows with `deletedByRole = null`).
 * - Legacy soft-deleted rows with unknown provenance (`deletedByRole == null`) CANNOT be restored by non-admins.
 * - Files soft-deleted by an Admin (`deletedByRole === "admin"`) CANNOT be restored by moderators, professors, or students.
 * - Files soft-deleted by a Moderator (`deletedByRole === "moderator"`) CANNOT be restored by professors or students;
 *   only an Admin or an authorized same-college Moderator (for non-private files) may restore them.
 * - Professors and Students may only restore their own non-rejected files that they soft-deleted themselves.
 */
export function evaluateFileRestorePolicy(
  file: {
    uploadedByStudentID: number;
    collegeId?: number | null;
    visibility?: string | null;
    source?: string | null;
    status?: string | null;
    deletedAt?: Date | string | null;
    deletedBy?: number | null;
    deletedByRole?: string | null;
  },
  actor: StudentSessionContext | null
):
  | { allowed: true }
  | { allowed: false; code: "UNAUTHORIZED" | "FORBIDDEN" | "BAD_REQUEST"; message: string } {
  if (!actor || actor.role === "guest") {
    return { allowed: false, code: "UNAUTHORIZED", message: "يرجى تسجيل الدخول" };
  }

  if (!file.deletedAt) {
    return { allowed: false, code: "BAD_REQUEST", message: "الملف نشط بالفعل وليس محذوفاً مؤقتاً" };
  }

  if (actor.isAdmin) {
    return { allowed: true };
  }

  const fileCollegeId = file.collegeId ?? DEFAULT_COLLEGE_ID;
  if (actor.collegeId !== fileCollegeId) {
    return { allowed: false, code: "FORBIDDEN", message: "غير مصرح باستعادة ملفات كلية أخرى" };
  }

  // Legacy rows with unknown deletion provenance can only be restored by System Admin
  if (!file.deletedByRole) {
    return {
      allowed: false,
      code: "FORBIDDEN",
      message: "لا يمكن استعادة ملف غير محدد مصدر الحذف إلا بواسطة مدير النظام",
    };
  }

  if (file.deletedByRole === "admin") {
    return {
      allowed: false,
      code: "FORBIDDEN",
      message: "لا يمكن استعادة ملف تم إخفاؤه من قبل إدارة النظام",
    };
  }

  if (actor.isModerator && actor.role === "moderator") {
    if (file.visibility === "private") {
      return { allowed: false, code: "FORBIDDEN", message: "لا يمكن للمشرف تعديل ملفات خاصة" };
    }
    return { allowed: true };
  }

  const isOwner = actor.studentDbId > 0 && actor.studentDbId === file.uploadedByStudentID;
  if (!isOwner) {
    return { allowed: false, code: "FORBIDDEN", message: "لا تملك صلاحية استعادة هذا الملف" };
  }

  if (file.deletedByRole === "moderator") {
    return {
      allowed: false,
      code: "FORBIDDEN",
      message: "لا يمكن استعادة ملف تم إخفاؤه بواسطة مشرف الكلية بسبب مخالفة أو مراجعة",
    };
  }

  if (file.status === "rejected") {
    return {
      allowed: false,
      code: "FORBIDDEN",
      message: "لا يمكن استعادة ملف مرفوض إدارياً",
    };
  }

  if (actor.role === "professor") {
    if (file.source !== "professor" || file.deletedByRole !== "professor") {
      return {
        allowed: false,
        code: "FORBIDDEN",
        message: "لا يمكن للأستاذ استعادة هذا الملف",
      };
    }
    return { allowed: true };
  }

  if (actor.role === "student" && file.deletedByRole === "student") {
    return { allowed: true };
  }

  return { allowed: false, code: "FORBIDDEN", message: "غير مصرح باستعادة هذا الملف" };
}
