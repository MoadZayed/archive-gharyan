import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { constantTimeStringEqual } from "./auth";

export const GOOGLE_STUDENTS_ONLY_MSG = "تسجيل الدخول عبر Google متاح للطلبة فقط";
export const GOOGLE_OAUTH_COOKIE_NAME = "gita_google_oauth_state";

const ALLOWED_GOOGLE_ISSUERS = new Set([
  "https://accounts.google.com",
  "accounts.google.com",
]);

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_OAUTH_STATE_ENTRIES = 5_000;
const EXCHANGE_CODE_TTL_MS = 60 * 1000; // 60 seconds single-use exchange code
const MAX_EXCHANGE_ENTRIES = 5_000;

type PendingOAuthState = {
  nonce: string;
  mode: "login" | "link" | "register";
  expiresAt: number;
};

type PendingExchangeEntry = {
  studentDbId: number;
  expiresAt: number;
};

const oauthStateStore = new Map<string, PendingOAuthState>();
const exchangeCodeStore = new Map<string, PendingExchangeEntry>();

function sweepExpired<T extends { expiresAt: number }>(store: Map<string, T>, now: number) {
  for (const [k, v] of store) {
    if (v.expiresAt <= now) store.delete(k);
  }
}

function enforceCap<T extends { expiresAt: number }>(store: Map<string, T>, max: number, now: number) {
  if (store.size < max) return;
  sweepExpired(store, now);
  while (store.size >= max) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
  }
}

const googleStateSweeper = setInterval(() => {
  const now = Date.now();
  sweepExpired(oauthStateStore, now);
  sweepExpired(exchangeCodeStore, now);
}, 60 * 1000);
googleStateSweeper.unref();

export function resetGoogleOAuthStoresForTest(): void {
  oauthStateStore.clear();
  exchangeCodeStore.clear();
}

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  name: string;
  emailVerified: true;
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function getGoogleOAuthConfig(): GoogleOAuthConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    (process.env.BACKEND_URL?.trim()
      ? `${process.env.BACKEND_URL.trim().replace(/\/+$/, "")}/api/auth/google/callback`
      : "http://localhost:4001/api/auth/google/callback");

  if (!clientId || !clientSecret) {
    return null;
  }
  return { clientId, clientSecret, redirectUri };
}

function getGoogleTicketSecret(): string {
  const base = process.env.JWT_SECRET?.trim();
  if (!base) {
    throw new Error("JWT_SECRET is missing");
  }
  return `${base}::google-oidc-onboarding-ticket-v1`;
}

export function signStateCookieValue(state: string): string {
  const sig = crypto
    .createHmac("sha256", getGoogleTicketSecret())
    .update(state)
    .digest("hex");
  return `${state}.${sig}`;
}

export function verifyStateCookieValue(cookieVal: string | undefined, expectedState: string): boolean {
  if (!cookieVal || !expectedState) return false;
  const parts = cookieVal.split(".");
  if (parts.length !== 2) return false;
  const [cookieState, cookieSig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getGoogleTicketSecret())
    .update(cookieState)
    .digest("hex");
  return (
    constantTimeStringEqual(cookieState, expectedState) &&
    constantTimeStringEqual(cookieSig, expectedSig)
  );
}

/**
 * Initiates a Google OIDC Authorization Code flow with random `state` and `nonce`.
 */
export function startGoogleOAuthFlow(
  mode: "login" | "link" | "register" = "login",
  configOverride?: GoogleOAuthConfig
): { authUrl: string; state: string; nonce: string; signedCookie: string } {
  const cfg = configOverride ?? getGoogleOAuthConfig();
  if (!cfg) {
    throw new Error("GOOGLE_OAUTH_NOT_CONFIGURED");
  }

  const now = Date.now();
  enforceCap(oauthStateStore, MAX_OAUTH_STATE_ENTRIES, now);

  const state = crypto.randomBytes(32).toString("hex");
  const nonce = crypto.randomBytes(32).toString("hex");
  oauthStateStore.set(state, {
    nonce,
    mode,
    expiresAt: now + OAUTH_STATE_TTL_MS,
  });

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    prompt: "select_account",
  });

  return {
    authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    state,
    nonce,
    signedCookie: signStateCookieValue(state),
  };
}

/**
 * Atomically consumes a previously issued OAuth `state` and validates browser cookie binding.
 */
export function consumeGoogleOAuthState(
  state: string,
  cookieValue: string | undefined
): PendingOAuthState | null {
  if (!state || !verifyStateCookieValue(cookieValue, state)) {
    return null;
  }
  const entry = oauthStateStore.get(state);
  oauthStateStore.delete(state); // Single-use strictly enforced
  if (!entry || entry.expiresAt <= Date.now()) {
    return null;
  }
  return entry;
}

export type GoogleCodeExchanger = (
  code: string,
  cfg: GoogleOAuthConfig
) => Promise<{ idToken: string }>;

export type GoogleIdTokenPayloadVerifier = (
  idToken: string,
  clientId: string
) => Promise<Record<string, unknown> | null>;

let customCodeExchanger: GoogleCodeExchanger | null = null;
let customIdTokenVerifier: GoogleIdTokenPayloadVerifier | null = null;

/**
 * Test-only hook to inject deterministic Google OIDC code/token verifiers when live Google credentials are absent.
 */
export function setGoogleOAuthTestOverrides(overrides: {
  exchangeCode?: GoogleCodeExchanger | null;
  verifyIdToken?: GoogleIdTokenPayloadVerifier | null;
}): void {
  customCodeExchanger = overrides.exchangeCode ?? null;
  customIdTokenVerifier = overrides.verifyIdToken ?? null;
}

export async function exchangeGoogleAuthCodeForIdToken(
  code: string,
  cfg: GoogleOAuthConfig
): Promise<string> {
  if (customCodeExchanger) {
    const res = await customCodeExchanger(code, cfg);
    if (!res?.idToken) throw new Error("GOOGLE_ID_TOKEN_MISSING");
    return res.idToken;
  }

  const client = new OAuth2Client(cfg.clientId, cfg.clientSecret, cfg.redirectUri);
  const { tokens } = await client.getToken(code);
  if (!tokens?.id_token) {
    throw new Error("GOOGLE_ID_TOKEN_MISSING");
  }
  return tokens.id_token;
}

/**
 * Verifies a Google OIDC `id_token` cryptographically via Google JWKS (`OAuth2Client.verifyIdToken`)
 * and strictly validates: `issuer`, `audience`, `expiry`, `nonce`, `email_verified`, and immutable `sub`.
 */
export async function verifyGoogleOidcIdToken(
  idToken: string,
  expectedNonce: string,
  clientIdOverride?: string
): Promise<VerifiedGoogleIdentity> {
  const clientId = clientIdOverride ?? process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  if (!clientId) {
    throw new Error("GOOGLE_OAUTH_NOT_CONFIGURED");
  }

  let payload: Record<string, unknown> | null = null;
  if (customIdTokenVerifier) {
    payload = await customIdTokenVerifier(idToken, clientId);
  } else {
    const client = new OAuth2Client(clientId);
    const ticket = await client.verifyIdToken({
      idToken,
      audience: clientId,
    });
    payload = (ticket.getPayload() as Record<string, unknown> | undefined) ?? null;
  }

  if (!payload || typeof payload !== "object") {
    throw new Error("GOOGLE_TOKEN_INVALID");
  }

  // 1. Issuer validation
  const iss = typeof payload.iss === "string" ? payload.iss : "";
  if (!ALLOWED_GOOGLE_ISSUERS.has(iss)) {
    throw new Error("GOOGLE_ISSUER_INVALID");
  }

  // 2. Audience validation
  const aud = typeof payload.aud === "string" ? payload.aud : "";
  if (!constantTimeStringEqual(aud, clientId)) {
    throw new Error("GOOGLE_AUDIENCE_INVALID");
  }

  // 3. Expiry validation
  const exp = typeof payload.exp === "number" ? payload.exp : 0;
  if (!exp || exp * 1000 <= Date.now()) {
    throw new Error("GOOGLE_TOKEN_EXPIRED");
  }

  // 4. Nonce validation (prevents token replay / injection)
  const tokenNonce = typeof payload.nonce === "string" ? payload.nonce : "";
  if (!expectedNonce || !tokenNonce || !constantTimeStringEqual(tokenNonce, expectedNonce)) {
    throw new Error("GOOGLE_NONCE_MISMATCH");
  }

  // 5. Verified email enforcement
  if (payload.email_verified !== true) {
    throw new Error("GOOGLE_EMAIL_NOT_VERIFIED");
  }

  // 6. Immutable Google account `sub`
  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  if (!sub || !email) {
    throw new Error("GOOGLE_SUB_OR_EMAIL_MISSING");
  }

  return {
    sub,
    email,
    name,
    emailVerified: true,
  };
}

/**
 * Signs a short-lived (10-minute) ticket carrying verified Google `sub`/`email`/`name`
 * strictly for student linking (with password proof) or student registration (with 8-digit studentID).
 * Never accepted as a session token.
 */
export function signGoogleOnboardingTicket(identity: VerifiedGoogleIdentity): string {
  return jwt.sign(
    {
      sub: identity.sub,
      email: identity.email,
      name: identity.name,
      emailVerified: true,
      purpose: "google-onboarding",
      jti: crypto.randomUUID(),
    },
    getGoogleTicketSecret(),
    { expiresIn: "10m", audience: "google-onboarding" }
  );
}

export function verifyGoogleOnboardingTicket(ticket: string): VerifiedGoogleIdentity | null {
  try {
    const decoded = jwt.verify(ticket, getGoogleTicketSecret(), {
      audience: "google-onboarding",
    }) as any;
    if (
      !decoded ||
      decoded.purpose !== "google-onboarding" ||
      decoded.emailVerified !== true ||
      typeof decoded.sub !== "string" ||
      !decoded.sub.trim() ||
      typeof decoded.email !== "string" ||
      !decoded.email.trim()
    ) {
      return null;
    }
    return {
      sub: decoded.sub.trim(),
      email: decoded.email.trim().toLowerCase(),
      name: typeof decoded.name === "string" ? decoded.name.trim() : "",
      emailVerified: true,
    };
  } catch {
    return null;
  }
}

/**
 * Issues a single-use 60-second exchange code so the OAuth callback never puts a long-lived JWT in URL query params.
 */
export function issueGoogleLoginExchangeCode(studentDbId: number): string {
  const now = Date.now();
  enforceCap(exchangeCodeStore, MAX_EXCHANGE_ENTRIES, now);
  const code = crypto.randomBytes(32).toString("hex");
  exchangeCodeStore.set(code, {
    studentDbId,
    expiresAt: now + EXCHANGE_CODE_TTL_MS,
  });
  return code;
}

export function consumeGoogleLoginExchangeCode(code: string): number | null {
  if (!code) return null;
  const entry = exchangeCodeStore.get(code);
  exchangeCodeStore.delete(code);
  if (!entry || entry.expiresAt <= Date.now()) {
    return null;
  }
  return entry.studentDbId;
}
