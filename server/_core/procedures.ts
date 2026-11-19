import { TRPCError } from "@trpc/server";
import { publicProcedure } from "./trpc";
import { ENV } from "./env";
import { verifyToken } from "../auth";
import { getStudentByDbId } from "../db";

export const studentProcedure = publicProcedure.use(async ({ ctx, next }) => {
  if (ctx.user) {
    const isAdmin = ctx.user.role === "admin" || ctx.user.openId === ENV.ownerOpenId;
    return next({
      ctx: {
        ...ctx,
        student: {
          studentID: ctx.user.openId,
          studentDbId: ctx.user.id,
          role: (ctx.user.role as string) || "student",
          verificationStatus:
            ctx.user.role === "admin" || ctx.user.openId === ENV.ownerOpenId
              ? "VERIFIED"
              : "PENDING",
          isOAuth: true,
          isAdmin,
        },
      },
    });
  }
  const token = 
    ctx.req.headers.authorization?.replace("Bearer ", "") || 
    (ctx.req.headers.cookie?.match(/(?:^|;\s*)auth_token=([^;]*)/)?.[1]);
  
  if (!token) throw new TRPCError({ code: "UNAUTHORIZED", message: "يرجى تسجيل الدخول" });
  const decoded = verifyToken(token);
  if (!decoded) throw new TRPCError({ code: "UNAUTHORIZED", message: "انتهت صلاحية الجلسة" });

  if (decoded.studentDbId === -1 || (decoded.studentDbId as string | number) === "super-admin") {
    return next({
      ctx: {
        ...ctx,
        student: { ...decoded, verificationStatus: "VERIFIED", isOAuth: false, isAdmin: true },
      },
    });
  }

  const studentData =
    typeof decoded.studentDbId === "number" ? await getStudentByDbId(decoded.studentDbId) : null;

  if (!studentData) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "الحساب غير موجود أو تم حذفه" });
  }
    
  if (studentData.isAccountLocked) {
    throw new TRPCError({ code: "FORBIDDEN", message: "تم تعطيل حسابك من قبل الإدارة" });
  }

  const isAdmin = studentData?.role === "admin" || decoded.role === "admin";
  const freshIsModerator = studentData?.isModerator ?? false;
  const freshModeratorPermissions = freshIsModerator ? (studentData?.moderatorPermissions ?? null) : null;
  
  return next({
    ctx: {
      ...ctx,
      student: {
        ...decoded,
        role: (decoded.role || studentData?.role || "student") as string,
        verificationStatus:
          studentData?.verificationStatus || (isAdmin ? "VERIFIED" : "PENDING"),
        isOAuth: false,
        isAdmin,
        isModerator: freshIsModerator,
        moderatorPermissions: freshModeratorPermissions,
      },
    },
  });
});

export const optionalStudentProcedure = publicProcedure.use(async ({ ctx, next }) => {
  if (ctx.user) {
    const isAdmin = ctx.user.role === "admin" || ctx.user.openId === ENV.ownerOpenId;
    return next({
      ctx: {
        ...ctx,
        student: {
          studentID: ctx.user.openId,
          studentDbId: ctx.user.id,
          role: (ctx.user.role as string) || "student",
          verificationStatus: isAdmin ? "VERIFIED" : "PENDING",
          isOAuth: true,
          isAdmin,
        },
      },
    });
  }
  const token = 
    ctx.req.headers.authorization?.replace("Bearer ", "") || 
    (ctx.req.headers.cookie?.match(/(?:^|;\s*)auth_token=([^;]*)/)?.[1]);
    
  if (!token) return next({ ctx: { ...ctx, student: null } });
  const decoded = verifyToken(token);
  if (!decoded) return next({ ctx: { ...ctx, student: null } });

  if (decoded.studentDbId === -1 || (decoded.studentDbId as string | number) === "super-admin") {
    return next({
      ctx: {
        ...ctx,
        student: {
          ...decoded,
          verificationStatus: "VERIFIED",
          isOAuth: false,
          isAdmin: true,
        },
      },
    });
  }

  const studentData =
    typeof decoded.studentDbId === "number" ? await getStudentByDbId(decoded.studentDbId) : null;
  if (!studentData) return next({ ctx: { ...ctx, student: null } });
  const isAdmin = studentData.role === "admin" || decoded.role === "admin";
  const freshIsModerator = studentData?.isModerator ?? false;
  const freshModeratorPermissions = freshIsModerator ? (studentData?.moderatorPermissions ?? null) : null;
  
  return next({
    ctx: {
      ...ctx,
      student: {
        ...decoded,
        role: (decoded.role || studentData?.role || "student") as string,
        verificationStatus:
          studentData?.verificationStatus || (isAdmin ? "VERIFIED" : "PENDING"),
        isOAuth: false,
        isAdmin,
        isModerator: freshIsModerator,
        moderatorPermissions: freshModeratorPermissions,
      },
    },
  });
});

export const verifiedProcedure = studentProcedure.use(async ({ ctx, next }) => {
  if (!ctx.student) throw new TRPCError({ code: "UNAUTHORIZED" });
  if (ctx.student.isAdmin) return next();
  if (ctx.student.verificationStatus !== "VERIFIED")
    throw new TRPCError({ code: "FORBIDDEN", message: "حسابك قيد المراجعة حالياً" });
  return next();
});

export const adminProcedure = studentProcedure.use(async ({ ctx, next }) => {
  // Directly check DB again if needed, but studentProcedure already checks studentData?.role === "admin" and sets isAdmin
  if (!ctx.student.isAdmin) {
    throw new TRPCError({ code: "FORBIDDEN", message: "هذه الصلاحية مخصصة للإدارة فقط" });
  }
  return next();
});

export const moderatorProcedure = studentProcedure.use(async ({ ctx, next }) => {
  if (!(ctx.student as any).isModerator && !ctx.student.isAdmin) {
    throw new TRPCError({ code: "FORBIDDEN", message: "هذه الصلاحية مخصصة للمشرفين فقط" });
  }
  return next();
});
