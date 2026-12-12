import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { availableParallelism } from "node:os";
import { generateSecret, generateSync, verifySync, generateURI } from "otplib";
import { createPasswordQueue } from "./_core/passwordQueue";

const JWT_SECRET = process.env.JWT_SECRET?.trim();
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is missing. Set it in .env (no quotes, no trailing spaces).");
}
const JWT_SECRET_SAFE = JWT_SECRET as string;
if (process.env.NODE_ENV === "production") {
  const secrets = [JWT_SECRET_SAFE, process.env.RESET_TOKEN_SECRET?.trim(), process.env.ADMIN_JWT_SECRET?.trim()];
  if (secrets.some(secret => !secret || secret.length < 32) || new Set(secrets).size !== secrets.length) {
    throw new Error("Production requires three distinct session and reset secrets of at least 32 characters");
  }
}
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
export const DUMMY_BCRYPT_HASH = "$2b$12$TMkQnbzfOAibUPdRA0/H1O821XLuRjDRYOcAXxUaRkFIbSWWSCfAq";

const PASSWORD_COST = 12;
// Leave at least one logical core for Node, and leave space in the default libuv pool for other work.
const passwordConcurrency = Math.min(3, Math.max(1, availableParallelism() - 1));
const passwordQueue = createPasswordQueue(passwordConcurrency, 256);
const bcryptHash = /^\$2[aby]\$(?:0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/;

export interface Admin2FAStateStore {
  getLastAcceptedTimeStep: () => Promise<number>;
  setLastAcceptedTimeStep: (timeStep: number) => Promise<void>;
  claimTimeStep?: (timeStep: number) => Promise<boolean>;
  isBackupCodeUsed: (codeHash: string) => Promise<boolean>;
  markBackupCodeUsed: (codeHash: string) => Promise<boolean>;
}

async function getDefaultAdmin2FAStateStore(): Promise<Admin2FAStateStore> {
  const db = await import("./db");
  return {
    getLastAcceptedTimeStep: db.getAdminLastAcceptedTotpTimeStep,
    setLastAcceptedTimeStep: db.setAdminLastAcceptedTotpTimeStep,
    claimTimeStep: db.claimAdminTotpTimeStepAtomically,
    isBackupCodeUsed: db.isAdminBackupCodeUsed,
    markBackupCodeUsed: db.markAdminBackupCodeUsed,
  };
}

export async function hashPassword(password: string): Promise<string> {
  return passwordQueue(() => bcrypt.hash(password, PASSWORD_COST));
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const validHash = typeof hash === "string" && bcryptHash.test(hash);
  // bcryptjs accepts the corrected $2y$ prefix. Native bcrypt uses $2b$ for the same variant.
  const compatibleHash = validHash ? hash.replace(/^\$2y\$/, () => "$2b$") : DUMMY_BCRYPT_HASH;
  const matches = await passwordQueue(() => bcrypt.compare(password, compatibleHash));
  return validHash && matches;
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
  isModerator: boolean = false,
  issuedAtMs: number = Date.now()
): string {
  const payload: any = {
    studentID,
    studentDbId,
    role,
    isModerator,
    purpose: "session",
    aud: "student",
    iatMs: issuedAtMs,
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
): {
  studentID: string;
  studentDbId: number;
  role: string;
  moderatorPermissions?: string;
  isModerator: boolean;
  iat?: number;
  iatMs?: number;
} | null {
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
      iat: typeof result.iat === "number" ? result.iat : undefined,
      iatMs: typeof result.iatMs === "number" ? result.iatMs : undefined,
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

export function generateAdminTotpSecret(): string {
  return generateSecret();
}

export function generateAdminTotpUri(secretBase32: string, label = "admin", issuer = "GITA-Admin"): string {
  return generateURI({
    issuer,
    label,
    secret: secretBase32,
  });
}

export function generateAdminTotpCode(secretBase32: string, timestampMs = Date.now()): string {
  return generateSync({
    secret: secretBase32,
    epoch: Math.floor(timestampMs / 1000),
    period: 30,
  });
}

/**
 * Verifies Admin TOTP or single-use backup code with DB-backed persistent state (`adminAuthState` table):
 * - Maximum tolerance window: ±1 period (`epochTolerance: 30`, `period: 30`).
 * - Replay protection: reads/persists `lastAcceptedAdminTotpTimeStep` in the database so restarts/sleep
 *   cannot allow replaying an already-used TOTP code.
 * - Single-use backup codes: verified in constant time against SHA-256 hashes and persisted permanently
 *   as consumed in `adminAuthState` so they remain rejected across server restarts.
 */
export async function verifyAdminTotpOrBackupCode(
  inputCode: string,
  secretBase32: string | undefined,
  options?: {
    backupHashesCsv?: string;
    timestampMs?: number;
    commitReplay?: boolean;
    stateStore?: Admin2FAStateStore;
  }
): Promise<boolean> {
  const normalizedCode = (inputCode || "").trim();
  const effectiveSecret = secretBase32?.trim() || "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
  const epochSec = Math.floor((options?.timestampMs ?? Date.now()) / 1000);
  const shouldCommit = options?.commitReplay ?? true;
  const store = options?.stateStore ?? (await getDefaultAdmin2FAStateStore());

  const lastAcceptedTimeStep = await store.getLastAcceptedTimeStep();

  let totpMatched = false;
  let matchedTimeStep = -1;

  if (/^\d{6}$/.test(normalizedCode)) {
    try {
      // otplib v13 functional verifySync with ±1 period window (epochTolerance: 30s, period: 30s)
      const result = verifySync({
        secret: effectiveSecret,
        token: normalizedCode,
        epoch: epochSec,
        period: 30,
        epochTolerance: 30,
      }) as { valid: boolean; delta?: number; epoch?: number; timeStep?: number };

      if (result.valid && typeof result.timeStep === "number") {
        // Replay protection: reject if this timeStep (or a newer one) was already persisted in DB
        if (result.timeStep > lastAcceptedTimeStep) {
          totpMatched = true;
          matchedTimeStep = result.timeStep;
        }
      }
    } catch {
      totpMatched = false;
    }
  }

  // Constant-time check against single-use backup code SHA-256 hashes
  const incomingBackupHash = crypto
    .createHash("sha256")
    .update(normalizedCode.toUpperCase())
    .digest("hex");
  const configuredHashes = (options?.backupHashesCsv || process.env.ADMIN_BACKUP_CODE_HASHES || "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  let matchedBackupHash: string | null = null;
  for (const h of configuredHashes) {
    if (constantTimeStringEqual(incomingBackupHash, h)) {
      const alreadyUsed = await store.isBackupCodeUsed(h);
      if (!alreadyUsed) {
        matchedBackupHash = h;
      }
    }
  }

  if (!secretBase32?.trim()) {
    return false;
  }

  if (totpMatched) {
    if (shouldCommit) {
      if (store.claimTimeStep) {
        const claimed = await store.claimTimeStep(matchedTimeStep);
        if (!claimed) {
          return false;
        }
      } else if (matchedTimeStep > lastAcceptedTimeStep) {
        await store.setLastAcceptedTimeStep(matchedTimeStep);
      } else {
        return false;
      }
    }
    return true;
  }
  if (matchedBackupHash) {
    if (shouldCommit) {
      const marked = await store.markBackupCodeUsed(matchedBackupHash);
      if (!marked) {
        return false;
      }
    }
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
