import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";
import type { TrpcContext } from "./context";
import { PasswordQueueFullError } from "./passwordQueue";
import {
  checkAdminLoginRateLimitBeforeAttempt,
  checkLoginRateLimitBeforeAttempt,
  enforceProcedureRateLimit,
  recordFailedAdminLoginAttempt,
  recordFailedLoginAttempt,
} from "./authRateLimit";

export const GENERIC_SERVER_ERROR_MSG = "حدث خطأ في الخادم، حاول لاحقاً";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const isZod = error.cause instanceof ZodError;
    const isInternal = error.code === "INTERNAL_SERVER_ERROR";

    const safeMessage = isZod
      ? shape.message
      : isInternal
        ? GENERIC_SERVER_ERROR_MSG
        : shape.message;

    const { stack: _stack, ...safeData } = shape.data;

    return {
      ...shape,
      message: safeMessage,
      data: {
        ...(safeData as Omit<typeof shape.data, "stack">),
        zodError: isZod ? (error.cause as ZodError).flatten() : null,
      },
    };
  },
});

// Runs once per procedure — including each procedure inside a batched request.
const authRateLimit = t.middleware(async ({ ctx, path, getRawInput, next }) => {
  if (path === "auth.login" || path === "auth.loginStudent" || path === "auth.loginProfessor") {
    const rawInput = await getRawInput();
    const loginKeys = checkLoginRateLimitBeforeAttempt(ctx.req, rawInput);
    const result = await next();
    if (!result.ok && !(result.error instanceof PasswordQueueFullError)) {
      // Count failed login attempts only (successful logins are not counted)
      recordFailedLoginAttempt(loginKeys);
    }
    return result;
  }

  if (path === "auth.adminLogin") {
    const adminKey = checkAdminLoginRateLimitBeforeAttempt(ctx.req);
    const result = await next();
    if (!result.ok && !(result.error instanceof PasswordQueueFullError)) {
      await recordFailedAdminLoginAttempt(adminKey);
    }
    return result;
  }

  enforceProcedureRateLimit(ctx.req, path, ctx.user?.id);
  return next();
});

const baseProcedure = t.procedure.use(authRateLimit);

export const router = t.router;
export const publicProcedure = baseProcedure;

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = baseProcedure.use(requireUser);

export const adminProcedure = baseProcedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);
