import bcryptjs from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const JWT_SECRET = process.env.JWT_SECRET?.trim();
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is missing. Set it in .env (no quotes, no trailing spaces).");
}
const JWT_SECRET_SAFE = JWT_SECRET as string;
const RESET_SECRET_SAFE = process.env.RESET_TOKEN_SECRET?.trim() || `${JWT_SECRET_SAFE}::password-reset-only`;

function getAdminJwtSecret(): string {
  const secret = process.env.ADMIN_JWT_SECRET?.trim();
  if (secret && secret !== JWT_SECRET_SAFE) {
    return secret;
  }
  return `${JWT_SECRET_SAFE}::admin-isolated-jwt-secret-v2`;
}

// Precomputed cost-12 bcrypt hash used when a student or admin hash is missing
// so login response time is constant.
export const DUMMY_BCRYPT_HASH = bcryptjs.hashSync("gita-dummy-timing-equalizer-2026", 12);

const usedAdminBackupCodeHashes = new Set<string>();

export async function hashPassword(password: string): Promise<string> {
  const salt = await bcryptjs.genSalt(12);
  return bcryptjs.hash(password, salt);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!hash || !hash.startsWith("$2")) {
    await bcryptjs.compare(password, DUMMY_BCRYPT_HASH);
    return false;
  }
  return bcryptjs.compare(password, hash);
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(String(a)).digest();
  const hashB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function generateToken(
  studentID: string,
  studentDbId: number | string,
  role: string = "student",
  expiresIn: string = "180d",
  moderatorPermissions?: string | null,
  isModerator: boolean = false
): string {
  const payload: any = {
    studentID,
    studentDbId,
    role,
    isModerator,
    purpose: "session",
    aud: "student",
  };
  if (moderatorPermissions) {
    payload.moderatorPermissions = moderatorPermissions;
  }
  return jwt.sign(payload, JWT_SECRET_SAFE, { expiresIn } as jwt.SignOptions);
}

/**
 * Verifies a student/moderator session token ONLY.
 * Explicitly rejects password-reset tokens and admin tokens (aud="admin").
 */
export function verifyToken(
  token: string
): { studentID: string; studentDbId: number; role: string; moderatorPermissions?: string; isModerator: boolean } | null {
  try {
    const result = jwt.verify(token, JWT_SECRET_SAFE) as any;
    if (
      !result ||
      result.purpose === "reset" ||
      result.purpose === "admin-session" ||
      result.aud === "admin" ||
      result.role === "admin" ||
      result.studentDbId === -1
    ) {
      return null;
    }
    return {
      studentID: result.studentID,
      studentDbId: Number(result.studentDbId),
      role: result.role || "student",
      moderatorPermissions: result.moderatorPermissions || null,
      isModerator: result.isModerator || false,
    };
  } catch {
    return null;
  }
}

/**
 * Generates an isolated Admin session token:
 * - Separate secret (ADMIN_JWT_SECRET)
 * - 2-hour expiry ("2h")
 * - Claim aud="admin" and purpose="admin-session"
 */
export function generateAdminToken(
  username: string,
  expiresIn: string | number = "2h"
): string {
  return jwt.sign(
    {
      studentID: username,
      studentDbId: -1,
      role: "admin",
      isModerator: false,
      purpose: "admin-session",
    },
    getAdminJwtSecret(),
    {
      expiresIn,
      audience: "admin",
    } as jwt.SignOptions
  );
}

/**
 * Verifies an Admin session token ONLY against ADMIN_JWT_SECRET and aud="admin".
 * Student tokens are strictly rejected.
 */
export function verifyAdminToken(
  token: string
): { studentID: string; studentDbId: -1; role: "admin"; aud: "admin" } | null {
  try {
    const decoded = jwt.verify(token, getAdminJwtSecret(), {
      audience: "admin",
    }) as any;
    if (
      !decoded ||
      decoded.aud !== "admin" ||
      decoded.purpose !== "admin-session" ||
      decoded.role !== "admin"
    ) {
      return null;
    }
    return {
      studentID: decoded.studentID || "admin",
      studentDbId: -1,
      role: "admin",
      aud: "admin",
    };
  } catch {
    return null;
  }
}

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function computeHotp(secretBase32: string, counter: number): string {
  const key = decodeBase32(secretBase32);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1_000_000;
  return String(code).padStart(6, "0");
}

export function generateAdminTotpCode(secretBase32: string, timestampMs = Date.now()): string {
  try {
    const otplib = require("otplib");
    const authenticator = otplib.authenticator || otplib.default?.authenticator;
    if (authenticator && timestampMs === Date.now()) {
      return authenticator.generate(secretBase32);
    }
  } catch {
    // use RFC 6238 implementation below
  }
  const counter = Math.floor(timestampMs / 1000 / 30);
  return computeHotp(secretBase32, counter);
}

/**
 * Constant-time TOTP (or single-use backup code) verification for admin login.
 */
export function verifyAdminTotpOrBackupCode(
  inputCode: string,
  secretBase32: string | undefined,
  backupHashesCsv?: string
): boolean {
  const normalizedCode = (inputCode || "").trim();
  const effectiveSecret = secretBase32?.trim() || "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
  const currentCounter = Math.floor(Date.now() / 1000 / 30);

  // Always compute 3 window steps (-1, 0, +1) and compare in constant time
  let totpMatched = false;
  for (const delta of [-1, 0, 1]) {
    const expected = computeHotp(effectiveSecret, currentCounter + delta);
    if (constantTimeStringEqual(normalizedCode, expected)) {
      totpMatched = true;
    }
  }

  // Also check single-use backup code hashes in constant time
  const incomingBackupHash = crypto
    .createHash("sha256")
    .update(normalizedCode.toUpperCase())
    .digest("hex");
  const configuredHashes = (backupHashesCsv || process.env.ADMIN_BACKUP_CODE_HASHES || "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  let matchedBackupHash: string | null = null;
  for (const h of configuredHashes) {
    if (!usedAdminBackupCodeHashes.has(h) && constantTimeStringEqual(incomingBackupHash, h)) {
      matchedBackupHash = h;
    }
  }

  if (!secretBase32?.trim()) {
    return false;
  }

  if (totpMatched) {
    return true;
  }
  if (matchedBackupHash) {
    usedAdminBackupCodeHashes.add(matchedBackupHash);
    return true;
  }
  return false;
}

export function generateResetToken(studentId: number): string {
  return jwt.sign(
    { id: studentId, purpose: "reset", jti: crypto.randomUUID() },
    RESET_SECRET_SAFE,
    { expiresIn: "15m" }
  );
}

export function verifyResetToken(token: string): { id: number; purpose: "reset" } | null {
  try {
    const decoded = jwt.verify(token, RESET_SECRET_SAFE) as any;
    if (!decoded || decoded.purpose !== "reset" || typeof decoded.id !== "number") {
      return null;
    }
    return { id: decoded.id, purpose: "reset" };
  } catch {
    return null;
  }
}

export function hashResetToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}
