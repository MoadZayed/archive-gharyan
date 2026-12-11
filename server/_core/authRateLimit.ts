import crypto from "node:crypto";
import { TRPCError } from "@trpc/server";
import type { Request } from "express";
import { verifyToken } from "../auth";
import { normalizeStudentIdInput } from "../../shared/authValidation";

/**
 * Granular Rate Limiting for tRPC procedures:
 *
 * 1. Student/Professor Login (`auth.login` & `auth.loginStudent` share the EXACT same bucket keys; `auth.loginProfessor` uses the same failed-only limiter):
 *    - Counts FAILED attempts only (successful logins are NOT counted).
 *    - Two independent keys per 15-minute window:
 *      a) IP key (`login:ip:<ip>`): max 60 failed attempts / 15 min
 *      b) IP + normalized identifier key (`login:ip_student:<ip>:<id>`): max 6 failed attempts / 15 min.
 *
 * 2. Admin Login (`auth.adminLogin` — completely isolated from student counters):
 *    - Counts FAILED attempts (wrong password OR wrong TOTP).
 *    - Key (`adminLogin:ip:<ip>`): max 5 failed attempts / 15 min per IP + progressive delay.
 *
 * 3. Registration (`auth.register` & `auth.registerStudent` share one canonical bucket; `auth.registerProfessor`, `auth.registerStudentWithGoogle`):
 *    - Max 60 attempts / 15 min per IP (accommodates shared university Wi-Fi / campus NAT).
 *
 * 4. `auth.forgotPassword` (NON-ENUMERATING — exceeding any limit silently suppresses email dispatch and STILL returns the exact same generic response):
 *    - Per-IP limit: max 10 requests / 15 min per IP
 *    - Per-email limit: max 3 requests / 1 hour per normalized email (SHA-256 keyed)
 *    - Global daily email cap: configurable via `MAIL_DAILY_LIMIT` env var (default: 200 emails / UTC day)
 *
 * 5. Other auth actions (`auth.resetPassword`, `auth.changePassword`, `auth.updateEmail`, etc.):
 *    - Separate bucket per procedure per IP: max 10 attempts / 15 min each.
 *
 * 6. `files.createUploadIntent`:
 *    - Per authenticated user (`uploadIntent:user:<userId>`), NOT per IP: max 30 attempts / 15 min.
 *
 * TODO: move this in-memory Map to Redis when scaling horizontally across multiple instances.
 */

export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const FORGOT_EMAIL_WINDOW_MS = 60 * 60 * 1000; // 1 hour
export const DAILY_EMAIL_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours
export const RATE_LIMIT_SWEEP_INTERVAL_MS = 60 * 1000; // 60 seconds cleanup timer
export const MAX_RATE_LIMIT_BUCKETS = 10_000;

export const LOGIN_IP_MAX_FAILED = 60;
export const LOGIN_IP_STUDENT_MAX_FAILED = 6;
export const ADMIN_LOGIN_IP_MAX_FAILED = 5;
export const REGISTER_IP_MAX = 60;
export const FORGOT_PASSWORD_IP_MAX = 10;
export const FORGOT_PASSWORD_EMAIL_HOURLY_MAX = 3;
export const DEFAULT_MAIL_DAILY_LIMIT = 200;
export const AUTH_ACTION_IP_MAX = 10;
export const UPLOAD_INTENT_USER_MAX = 30;
export const REPORT_FILE_USER_MAX = 15;
export const TAKEDOWN_SUBMIT_IP_MAX = 5;
export const PROFESSOR_PUBLISH_WINDOW_MS = 60 * 60 * 1000; // 1 hour
export const PROFESSOR_PUBLISH_HOURLY_MAX = 20;

// Registration procedures (60 / 15 min per IP); legacy `auth.register` shares the exact same key as `auth.registerStudent`
const REGISTER_IP_PROCEDURES = new Map<string, string>([
  ["auth.register", "auth.registerStudent"],
  ["auth.registerStudent", "auth.registerStudent"],
  ["auth.registerProfessor", "auth.registerProfessor"],
  ["auth.registerStudentWithGoogle", "auth.registerStudentWithGoogle"],
]);

// Other auth actions (10 / 15 min per IP); `auth.forgotPassword` is handled with silent non-enumerating checks
const SEPARATE_AUTH_IP_PROCEDURES = new Set([
  "auth.resetPassword",
  "auth.requestProfessorRecovery",
  "auth.inspectGoogleTicket",
  "auth.linkGoogleAccount",
  "auth.linkGoogleForCurrentUser",
  "auth.exchangeGoogleCode",
  "auth.changePassword",
  "auth.updateEmail",
]);

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
const adminBuckets = new Map<string, Bucket>();

function sweepExpiredBuckets(store: Map<string, Bucket>, now: number): number {
  let deleted = 0;
  for (const [key, bucket] of store) {
    if (bucket.resetAt <= now) {
      store.delete(key);
      deleted++;
    }
  }
  return deleted;
}

function enforceMaxMapCapacity(store: Map<string, Bucket>, now: number): void {
  if (store.size < MAX_RATE_LIMIT_BUCKETS) return;
  sweepExpiredBuckets(store, now);
  while (store.size >= MAX_RATE_LIMIT_BUCKETS) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
}

const sweeper = setInterval(() => {
  const now = Date.now();
  sweepExpiredBuckets(buckets, now);
  sweepExpiredBuckets(adminBuckets, now);
}, RATE_LIMIT_SWEEP_INTERVAL_MS);
sweeper.unref();

export function resetAuthRateLimitBuckets(): void {
  buckets.clear();
  adminBuckets.clear();
}

export function getRateLimitStoreStats() {
  return {
    storageType: "in-memory Map<string, { count: number; resetAt: number }>",
    bucketsSize: buckets.size,
    adminBucketsSize: adminBuckets.size,
    maxBucketsPerMap: MAX_RATE_LIMIT_BUCKETS,
    sweepIntervalMs: RATE_LIMIT_SWEEP_INTERVAL_MS,
    windowMs: RATE_LIMIT_WINDOW_MS,
  };
}

export function getClientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

function getActiveBucket(store: Map<string, Bucket>, key: string, now: number): Bucket | undefined {
  const bucket = store.get(key);
  if (!bucket) return undefined;
  if (bucket.resetAt <= now) {
    store.delete(key);
    return undefined;
  }
  return bucket;
}

function incrementBucket(
  store: Map<string, Bucket>,
  key: string,
  now: number,
  windowMs: number = RATE_LIMIT_WINDOW_MS
): Bucket {
  let bucket = getActiveBucket(store, key, now);
  if (!bucket) {
    enforceMaxMapCapacity(store, now);
    bucket = { count: 0, resetAt: now + windowMs };
    store.set(key, bucket);
  }
  bucket.count += 1;
  return bucket;
}

function throwRateLimitError(resetAt: number, now: number): never {
  const retryAfterSec = Math.max(1, Math.ceil((resetAt - now) / 1000));
  throw new TRPCError({
    code: "TOO_MANY_REQUESTS",
    message: `محاولات كثيرة جداً، حاول مرة أخرى بعد ${Math.ceil(retryAfterSec / 60)} دقيقة`,
  });
}

function extractStudentIdFromRawInput(rawInput: unknown): string {
  if (!rawInput || typeof rawInput !== "object") return "unknown";
  const obj = rawInput as Record<string, unknown>;
  const target = (obj.json && typeof obj.json === "object" ? (obj.json as Record<string, unknown>) : obj);
  if (typeof target.studentID === "string" && target.studentID.trim()) {
    return normalizeStudentIdInput(target.studentID).toLowerCase();
  }
  for (const field of ["teacherUsername", "username"]) {
    if (typeof target[field] === "string" && (target[field] as string).trim()) {
      return (target[field] as string).trim().toLowerCase();
    }
  }
  return "unknown";
}

function extractAuthenticatedUserKey(req: Request, fallbackUserId?: number | string | null): string | null {
  if (fallbackUserId !== undefined && fallbackUserId !== null) {
    return String(fallbackUserId);
  }
  const token =
    req.headers?.authorization?.replace("Bearer ", "") ||
    req.headers?.cookie?.match(/(?:^|;\s*)auth_token=([^;]*)/)?.[1];
  if (!token) return null;
  const decoded = verifyToken(token);
  if (!decoded) return null;
  return String(decoded.studentDbId ?? decoded.studentID);
}

export function checkLoginRateLimitBeforeAttempt(req: Request, rawInput: unknown): {
  ipKey: string;
  ipStudentKey: string;
  accountKey: string;
} {
  const ip = getClientIp(req);
  const studentID = extractStudentIdFromRawInput(rawInput);
  const now = Date.now();

  const ipKey = `login:ip:${ip}`;
  const ipStudentKey = `login:ip_student:${ip}:${studentID}`;

  const ipBucket = getActiveBucket(buckets, ipKey, now);
  if (ipBucket && ipBucket.count >= LOGIN_IP_MAX_FAILED) {
    throwRateLimitError(ipBucket.resetAt, now);
  }

  const ipStudentBucket = getActiveBucket(buckets, ipStudentKey, now);
  if (ipStudentBucket && ipStudentBucket.count >= LOGIN_IP_STUDENT_MAX_FAILED) {
    throwRateLimitError(ipStudentBucket.resetAt, now);
  }

  const accountKey = `login:account:${studentID}`;
  const account = getActiveBucket(buckets, accountKey, now);
  if (account && account.count >= LOGIN_IP_MAX_FAILED) throwRateLimitError(account.resetAt, now);
  return { ipKey, ipStudentKey, accountKey };
}

export function recordFailedLoginAttempt(keys: { ipKey: string; ipStudentKey: string; accountKey: string }): void {
  const now = Date.now();
  incrementBucket(buckets, keys.ipKey, now);
  incrementBucket(buckets, keys.ipStudentKey, now);
  incrementBucket(buckets, keys.accountKey, now);
}

/**
 * Isolated Admin Login rate limit check (5 failed attempts / 15m per IP).
 */
export function checkAdminLoginRateLimitBeforeAttempt(req: Request): string {
  const ip = getClientIp(req);
  const now = Date.now();
  const adminKey = `adminLogin:ip:${ip}`;

  const bucket = getActiveBucket(adminBuckets, adminKey, now);
  if (bucket && bucket.count >= ADMIN_LOGIN_IP_MAX_FAILED) {
    throwRateLimitError(bucket.resetAt, now);
  }
  return adminKey;
}

/**
 * Records a failed Admin login attempt and applies a progressive delay.
 */
export async function recordFailedAdminLoginAttempt(adminKey: string): Promise<void> {
  const now = Date.now();
  const bucket = incrementBucket(adminBuckets, adminKey, now);
  const delayMs = Math.min(bucket.count * 250, 1250);
  await new Promise((resolve) => setTimeout(resolve, delayMs));
}

export function getMailDailyLimit(): number {
  const raw = process.env.MAIL_DAILY_LIMIT?.trim();
  if (!raw) return DEFAULT_MAIL_DAILY_LIMIT;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_MAIL_DAILY_LIMIT;
  return parsed;
}

/**
 * Non-enumerating forgotPassword per-IP (10 / 15m) and per-email (3 / hour) checks.
 * Always evaluated BEFORE looking up the account so hitting either limit NEVER leaks
 * whether an email exists. Caller returns the exact same generic success response.
 */
export function consumeForgotPasswordRequestLimits(
  req: Request,
  normalizedEmail: string
): { allowed: true } | { allowed: false; reason: "ip_limit" | "email_limit" } {
  const now = Date.now();
  const ip = getClientIp(req);
  const ipBucket = incrementBucket(buckets, `forgotPassword:ip:${ip}`, now, RATE_LIMIT_WINDOW_MS);
  if (ipBucket.count > FORGOT_PASSWORD_IP_MAX) {
    return { allowed: false, reason: "ip_limit" };
  }

  const emailHash = crypto.createHash("sha256").update(normalizedEmail).digest("hex");
  const emailBucket = incrementBucket(
    buckets,
    `forgotPassword:email:${emailHash}`,
    now,
    FORGOT_EMAIL_WINDOW_MS
  );
  if (emailBucket.count > FORGOT_PASSWORD_EMAIL_HOURLY_MAX) {
    return { allowed: false, reason: "email_limit" };
  }

  return { allowed: true };
}

/**
 * Consumes 1 slot from the global daily transactional email cap (`MAIL_DAILY_LIMIT`, default 200/day).
 * Returns `false` if the global daily cap has been reached (caller suppresses sending and returns generic response).
 */
export function tryConsumeGlobalDailyEmailQuota(): { allowed: boolean; count: number; limit: number } {
  const limit = getMailDailyLimit();
  const now = Date.now();
  const utcDay = new Date(now).toISOString().slice(0, 10);
  const key = `email:daily:${utcDay}`;

  const existing = getActiveBucket(buckets, key, now);
  const current = existing?.count ?? 0;
  if (current >= limit) {
    return { allowed: false, count: current, limit };
  }

  const nextUtcMidnight = Date.UTC(
    new Date(now).getUTCFullYear(),
    new Date(now).getUTCMonth(),
    new Date(now).getUTCDate() + 1
  );
  const ttlMs = Math.max(60_000, nextUtcMidnight - now);
  const updated = incrementBucket(buckets, key, now, ttlMs);
  return { allowed: true, count: updated.count, limit };
}

export function enforceProcedureRateLimit(
  req: Request,
  path: string,
  fallbackUserId?: number | string | null
): void {
  const now = Date.now();

  const canonicalRegisterKey = REGISTER_IP_PROCEDURES.get(path);
  if (canonicalRegisterKey) {
    const ip = getClientIp(req);
    const key = `${canonicalRegisterKey}:ip:${ip}`;
    const bucket = incrementBucket(buckets, key, now);
    if (bucket.count > REGISTER_IP_MAX) {
      throwRateLimitError(bucket.resetAt, now);
    }
    return;
  }

  if (SEPARATE_AUTH_IP_PROCEDURES.has(path)) {
    const ip = getClientIp(req);
    const key = `${path}:ip:${ip}`;
    const bucket = incrementBucket(buckets, key, now);
    if (bucket.count > AUTH_ACTION_IP_MAX) {
      throwRateLimitError(bucket.resetAt, now);
    }
    return;
  }

  if (path === "files.createUploadIntent") {
    const userKey = extractAuthenticatedUserKey(req, fallbackUserId);
    if (!userKey) return;
    const key = `uploadIntent:user:${userKey}`;
    const bucket = incrementBucket(buckets, key, now);
    if (bucket.count > UPLOAD_INTENT_USER_MAX) {
      throwRateLimitError(bucket.resetAt, now);
    }
    return;
  }

  if (path === "files.report") {
    const userKey = extractAuthenticatedUserKey(req, fallbackUserId);
    const ip = getClientIp(req);
    const key = userKey ? `fileReport:user:${userKey}` : `fileReport:ip:${ip}`;
    const bucket = incrementBucket(buckets, key, now);
    if (bucket.count > REPORT_FILE_USER_MAX) {
      throwRateLimitError(bucket.resetAt, now);
    }
    return;
  }

  if (path === "takedown.submit") {
    const ip = getClientIp(req);
    const key = `takedownSubmit:ip:${ip}`;
    const bucket = incrementBucket(buckets, key, now);
    if (bucket.count > TAKEDOWN_SUBMIT_IP_MAX) {
      throwRateLimitError(bucket.resetAt, now);
    }
  }
}

/**
 * Enforces the 20 items / hour publication cap per Professor (across files + YouTube videos).
 */
export function enforceProfessorHourlyPublishLimit(professorId: number): void {
  const now = Date.now();
  const key = `profPublish:user:${professorId}`;
  const bucket = incrementBucket(buckets, key, now, PROFESSOR_PUBLISH_WINDOW_MS);
  if (bucket.count > PROFESSOR_PUBLISH_HOURLY_MAX) {
    throwRateLimitError(bucket.resetAt, now);
  }
}
