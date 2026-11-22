import { TRPCError } from "@trpc/server";
import { publicProcedure } from "./trpc";
import { ENV } from "./env";
import { verifyToken, verifyAdminToken } from "../auth";
import { getStudentByDbId } from "../db";

function extractBearerOrCookieToken(req: any): string | undefined {
  return (
    req?.headers?.authorization?.replace("Bearer ", "") ||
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

  const freshIsModerator = studentData.isModerator ?? false;
  const freshModeratorPermissions = freshIsModerator ? (studentData.moderatorPermissions ?? null) : null;

  const studentCtx: StudentSessionContext = {
    ...decoded,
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
  if (!studentData || studentData.isAccountLocked || !studentData.isModerator) {
    throw new TRPCError({ code: "FORBIDDEN", message: "هذه الصلاحية مخصصة للمشرفين والإدارة فقط" });
  }

  return next({
    ctx: {
      ...ctx,
      student: {
        ...decoded,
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
