import { TRPCError } from "@trpc/server";
import type { Request } from "express";

/**
 * Strict per-IP rate limit for sensitive tRPC procedures:
 * - auth.login, auth.register, auth.forgotPassword, auth.resetPassword
 * - files.createUploadIntent
 * - any other auth.* mutation
 *
 * TODO: move this in-memory Map to Redis when running multiple instances.
 */

export const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const AUTH_RATE_LIMIT_MAX = 6; // 6 attempts per window per IP; 7th is blocked with 429

const EXCLUDED_AUTH_PATHS = new Set(["auth.me", "auth.version"]);
const STRICT_EXTRA_PATHS = new Set(["files.createUploadIntent"]);

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, 60 * 1000);
sweeper.unref();

export function isStrictRateLimitedPath(path: string): boolean {
  if (STRICT_EXTRA_PATHS.has(path)) return true;
  return path.startsWith("auth.") && !EXCLUDED_AUTH_PATHS.has(path);
}

export function resetAuthRateLimitBuckets(): void {
  buckets.clear();
}

export function enforceAuthRateLimit(req: Request, path: string): void {
  if (!isStrictRateLimitedPath(path)) return;

  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const bucketKey = `${ip}:${path.startsWith("auth.") ? "auth" : path}`;
  const now = Date.now();

  let bucket = buckets.get(bucketKey);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + AUTH_RATE_LIMIT_WINDOW_MS };
    buckets.set(bucketKey, bucket);
  }

  bucket.count += 1;

  if (bucket.count > AUTH_RATE_LIMIT_MAX) {
    const retryAfterSec = Math.ceil((bucket.resetAt - now) / 1000);
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: `محاولات كثيرة جداً، حاول مرة أخرى بعد ${Math.ceil(retryAfterSec / 60)} دقيقة`,
    });
  }
}
