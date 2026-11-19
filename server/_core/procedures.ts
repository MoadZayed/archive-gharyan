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
 * Student/Professor/Moderator procedure:
 * Strictly accepts student session tokens (`aud="student"`).
 * Admin tokens (`aud="admin"`) are rejected here to enforce strict token isolation.
 */
export const studentProcedure = publicProcedure.use(async ({ ctx, next }) => {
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

  if (studentData.isAccountLocked) {
    throw new TRPCError({ code: "FORBIDDEN", message: "تم تعطيل حسابك من قبل الإدارة" });
  }

  const freshIsModerator = studentData.isModerator ?? false;
  const freshModeratorPermissions = freshIsModerator ? (studentData.moderatorPermissions ?? null) : null;

  return next({
    ctx: {
      ...ctx,
      student: {
        ...decoded,
        role: (decoded.role || studentData.role || "student") as string,
        verificationStatus: studentData.verificationStatus || "PENDING",
        isOAuth: false,
        isAdmin: false,
        isModerator: freshIsModerator,
        moderatorPermissions: freshModeratorPermissions,
      },
    },
  });
});

export type StudentSessionContext = {
  studentID: string;
  studentDbId: number;
  role: string;
  verificationStatus: string;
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

  const freshIsModerator = studentData.isModerator ?? false;
  const freshModeratorPermissions = freshIsModerator ? (studentData.moderatorPermissions ?? null) : null;

  const studentCtx: StudentSessionContext = {
    ...decoded,
    role: (decoded.role || studentData.role || "student") as string,
    verificationStatus: studentData.verificationStatus || "PENDING",
    isOAuth: false,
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
  if (ctx.student.verificationStatus !== "VERIFIED")
    throw new TRPCError({ code: "FORBIDDEN", message: "حسابك قيد المراجعة حالياً" });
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
