import { TRPCError } from "@trpc/server";
import type { Request } from "express";
import { verifyToken } from "../auth";

/**
 * Granular Rate Limiting for tRPC procedures:
 *
 * 1. auth.login:
 *    - Counts FAILED attempts only (successful logins are NOT counted).
 *    - Two independent keys per 15-minute window:
 *      a) IP key (`login:ip:<ip>`): max 20 failed attempts / 15 min
 *         (allows many students on shared university Wi-Fi / mobile NAT IPs).
 *      b) IP + studentID key (`login:ip_student:<ip>:<studentID>`): max 6 failed attempts / 15 min.
 *
 * 2. auth.register, auth.forgotPassword, auth.resetPassword:
 *    - Separate bucket per procedure per IP (`<procedure>:ip:<ip>`): max 10 attempts / 15 min each.
 *    - Does NOT share counters with auth.login or with each other.
 *
 * 3. files.createUploadIntent:
 *    - Per authenticated user (`uploadIntent:user:<userId>`), NOT per IP: max 30 attempts / 15 min.
 *
 * TODO: move this in-memory Map to Redis when scaling horizontally across multiple instances.
 */

export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export const LOGIN_IP_MAX_FAILED = 20;
export const LOGIN_IP_STUDENT_MAX_FAILED = 6;
export const AUTH_ACTION_IP_MAX = 10; // register, forgotPassword, resetPassword (each separate)
export const UPLOAD_INTENT_USER_MAX = 30;

const SEPARATE_AUTH_IP_PROCEDURES = new Set([
  "auth.register",
  "auth.forgotPassword",
  "auth.resetPassword",
]);

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, 60 * 1000);
sweeper.unref();

export function resetAuthRateLimitBuckets(): void {
  buckets.clear();
}

function getClientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

function getActiveBucket(key: string, now: number): Bucket | undefined {
  const bucket = buckets.get(key);
  if (!bucket) return undefined;
  if (bucket.resetAt <= now) {
    buckets.delete(key);
    return undefined;
  }
  return bucket;
}

function incrementBucket(key: string, now: number): Bucket {
  let bucket = getActiveBucket(key, now);
  if (!bucket) {
    bucket = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
    buckets.set(key, bucket);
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
  if (typeof obj.studentID === "string" && obj.studentID.trim()) {
    return obj.studentID.trim().toLowerCase();
  }
  if (obj.json && typeof obj.json === "object") {
    const inner = obj.json as Record<string, unknown>;
    if (typeof inner.studentID === "string" && inner.studentID.trim()) {
      return inner.studentID.trim().toLowerCase();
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

/**
 * Checks if a login request is currently blocked by either:
 * - IP failed limit (20 / 15m)
 * - IP + studentID failed limit (6 / 15m)
 */
export function checkLoginRateLimitBeforeAttempt(req: Request, rawInput: unknown): {
  ipKey: string;
  ipStudentKey: string;
} {
  const ip = getClientIp(req);
  const studentID = extractStudentIdFromRawInput(rawInput);
  const now = Date.now();

  const ipKey = `login:ip:${ip}`;
  const ipStudentKey = `login:ip_student:${ip}:${studentID}`;

  const ipBucket = getActiveBucket(ipKey, now);
  if (ipBucket && ipBucket.count >= LOGIN_IP_MAX_FAILED) {
    throwRateLimitError(ipBucket.resetAt, now);
  }

  const ipStudentBucket = getActiveBucket(ipStudentKey, now);
  if (ipStudentBucket && ipStudentBucket.count >= LOGIN_IP_STUDENT_MAX_FAILED) {
    throwRateLimitError(ipStudentBucket.resetAt, now);
  }

  return { ipKey, ipStudentKey };
}

/**
 * Records a FAILED login attempt against both the IP key and the IP+studentID key.
 * Must only be called when login fails.
 */
export function recordFailedLoginAttempt(keys: { ipKey: string; ipStudentKey: string }): void {
  const now = Date.now();
  incrementBucket(keys.ipKey, now);
  incrementBucket(keys.ipStudentKey, now);
}

/**
 * Enforces rate limits for non-login sensitive procedures:
 * - auth.register, auth.forgotPassword, auth.resetPassword: 10 / 15m per IP (each independent)
 * - files.createUploadIntent: 30 / 15m per authenticated user
 */
export function enforceProcedureRateLimit(
  req: Request,
  path: string,
  fallbackUserId?: number | string | null
): void {
  const now = Date.now();

  if (SEPARATE_AUTH_IP_PROCEDURES.has(path)) {
    const ip = getClientIp(req);
    const key = `${path}:ip:${ip}`;
    const bucket = incrementBucket(key, now);
    if (bucket.count > AUTH_ACTION_IP_MAX) {
      throwRateLimitError(bucket.resetAt, now);
    }
    return;
  }

  if (path === "files.createUploadIntent") {
    const userKey = extractAuthenticatedUserKey(req, fallbackUserId);
    if (!userKey) return;
    const key = `uploadIntent:user:${userKey}`;
    const bucket = incrementBucket(key, now);
    if (bucket.count > UPLOAD_INTENT_USER_MAX) {
      throwRateLimitError(bucket.resetAt, now);
    }
  }
}
