import type { Express, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import * as db from "../db";
import { verifyAdminToken, verifyToken } from "../auth";
import {
  GOOGLE_OAUTH_COOKIE_NAME,
  GOOGLE_STUDENTS_ONLY_MSG,
  consumeGoogleOAuthState,
  exchangeGoogleAuthCodeForIdToken,
  getGoogleOAuthConfig,
  issueGoogleLoginExchangeCode,
  signGoogleOnboardingTicket,
  startGoogleOAuthFlow,
  verifyGoogleOidcIdToken,
} from "../googleAuth";

function getQueryParam(req: Request, key: string): string | undefined {
  const value = req.query[key];
  return typeof value === "string" ? value : undefined;
}

function getFrontendBaseUrl(req: Request): string {
  const configured = process.env.FRONTEND_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const host = req.get("host") || "localhost:5173";
  const proto = req.protocol || "http";
  return `${proto}://${host}`;
}

function getCallerRoleFromRequest(req: Request): string | null {
  const token =
    req.headers?.authorization?.replace("Bearer ", "") ||
    (req as any).cookies?.auth_token ||
    req.headers?.cookie?.match(/(?:^|;\s*)auth_token=([^;]*)/)?.[1];
  if (!token) return null;
  if (verifyAdminToken(token)) return "admin";
  const decoded = verifyToken(token);
  return decoded?.role ?? null;
}

export function registerOAuthRoutes(app: Express) {
  const googleAuthLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "محاولات كثيرة جداً، حاول مرة أخرى بعد 15 دقيقة" },
  });

  // 1. Initiate Google OIDC flow (STUDENTS ONLY — strictly enforced server-side)
  app.get("/api/auth/google/start", googleAuthLimiter, async (req: Request, res: Response) => {
    try {
      const requestedRole = (getQueryParam(req, "role") || "").trim().toLowerCase();
      if (requestedRole && requestedRole !== "student") {
        res.status(403).json({ error: GOOGLE_STUDENTS_ONLY_MSG });
        return;
      }

      const activeRole = getCallerRoleFromRequest(req);
      if (activeRole && activeRole !== "student") {
        res.status(403).json({ error: GOOGLE_STUDENTS_ONLY_MSG });
        return;
      }

      const modeParam = getQueryParam(req, "mode");
      const mode: "login" | "link" | "register" =
        modeParam === "link" || modeParam === "register" ? modeParam : "login";

      const cfg = getGoogleOAuthConfig();
      if (!cfg) {
        res.status(503).json({
          error: "تسجيل الدخول عبر Google غير مُعدّ حالياً على الخادم",
        });
        return;
      }

      const { authUrl, signedCookie } = startGoogleOAuthFlow(mode, cfg);
      const isProd = process.env.NODE_ENV === "production";
      res.cookie(GOOGLE_OAUTH_COOKIE_NAME, signedCookie, {
        httpOnly: true,
        secure: isProd,
        sameSite: "lax",
        path: "/api/auth/google",
        maxAge: 10 * 60 * 1000,
      });

      res.redirect(302, authUrl);
    } catch (err) {
      console.error("❌ [Google OAuth Start Error]:", err);
      res.status(500).json({ error: "حدث خطأ أثناء بدء تسجيل الدخول عبر Google" });
    }
  });

  // 2. Google OIDC Callback — verifies state, nonce, issuer, audience, expiry, email_verified, and sub
  app.get("/api/auth/google/callback", googleAuthLimiter, async (req: Request, res: Response) => {
    const frontendBase = getFrontendBaseUrl(req);
    const redirectWithError = (code: string) => {
      res.clearCookie(GOOGLE_OAUTH_COOKIE_NAME, { path: "/api/auth/google" });
      res.redirect(302, `${frontendBase}/login?googleError=${encodeURIComponent(code)}`);
    };

    try {
      const oauthError = getQueryParam(req, "error");
      if (oauthError) {
        redirectWithError("cancelled");
        return;
      }

      const code = getQueryParam(req, "code");
      const state = getQueryParam(req, "state");
      const cookieState =
        (req as any).cookies?.[GOOGLE_OAUTH_COOKIE_NAME] ||
        req.headers?.cookie?.match(
          new RegExp(`(?:^|;\\s*)${GOOGLE_OAUTH_COOKIE_NAME}=([^;]*)`)
        )?.[1];

      if (!code || !state) {
        res.status(400).json({ error: "معاملات المصادقة ناقصة (code/state)" });
        return;
      }

      const pendingState = consumeGoogleOAuthState(
        state,
        cookieState ? decodeURIComponent(cookieState) : undefined
      );
      res.clearCookie(GOOGLE_OAUTH_COOKIE_NAME, { path: "/api/auth/google" });

      if (!pendingState) {
        res.status(403).json({ error: "فشل التحقق الأمني (state غير صالح أو منتهي الصلاحية)" });
        return;
      }

      const cfg = getGoogleOAuthConfig();
      if (!cfg) {
        res.status(503).json({ error: "تسجيل الدخول عبر Google غير مُعدّ حالياً على الخادم" });
        return;
      }

      const idToken = await exchangeGoogleAuthCodeForIdToken(code, cfg);
      const identity = await verifyGoogleOidcIdToken(idToken, pendingState.nonce, cfg.clientId);

      // Lookup strictly by immutable Google `sub` — NEVER auto-link by email alone
      const linkedAccount = await db.getStudentByGoogleId(identity.sub);

      if (linkedAccount) {
        // Server-side enforcement: Google is strictly for students ONLY
        if (linkedAccount.role !== "student") {
          res.status(403).json({ error: GOOGLE_STUDENTS_ONLY_MSG });
          return;
        }
        if (linkedAccount.registrationStatus === "rejected") {
          redirectWithError("rejected");
          return;
        }
        if (linkedAccount.registrationStatus === "suspended") {
          redirectWithError("suspended");
          return;
        }

        const exchangeCode = issueGoogleLoginExchangeCode(linkedAccount.id);
        res.redirect(302, `${frontendBase}/login?googleCode=${encodeURIComponent(exchangeCode)}`);
        return;
      }

      // Not yet linked to any student account:
      // NEVER auto-create and NEVER bypass registration/approval.
      // Issue a 10-minute signed onboarding ticket for linking (with password proof) or student registration (8-digit studentID).
      const onboardingTicket = signGoogleOnboardingTicket(identity);
      res.redirect(
        302,
        `${frontendBase}/login?googleTicket=${encodeURIComponent(onboardingTicket)}`
      );
    } catch (err: any) {
      const code = err?.message || "google_verification_failed";
      console.error("❌ [Google OAuth Callback Error]:", code);
      if (
        [
          "GOOGLE_ISSUER_INVALID",
          "GOOGLE_AUDIENCE_INVALID",
          "GOOGLE_TOKEN_EXPIRED",
          "GOOGLE_NONCE_MISMATCH",
          "GOOGLE_EMAIL_NOT_VERIFIED",
          "GOOGLE_TOKEN_INVALID",
        ].includes(code)
      ) {
        res.status(401).json({ error: "فشل التحقق من هوية Google" });
        return;
      }
      redirectWithError("failed");
    }
  });
}
