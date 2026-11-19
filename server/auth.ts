import bcryptjs from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";

const JWT_SECRET = process.env.JWT_SECRET?.trim();
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is missing. Set it in .env (no quotes, no trailing spaces).");
}
const JWT_SECRET_SAFE = JWT_SECRET as string;
const RESET_SECRET_SAFE = (process.env.RESET_TOKEN_SECRET?.trim() || `${JWT_SECRET_SAFE}::password-reset-only`);

// Precomputed cost-12 bcrypt hash used when a student account does not exist
// so login response time matches the existing-user wrong-password path.
export const DUMMY_BCRYPT_HASH = bcryptjs.hashSync("gita-dummy-timing-equalizer-2026", 12);

export async function hashPassword(password: string): Promise<string> {
  const salt = await bcryptjs.genSalt(12);
  return bcryptjs.hash(password, salt);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcryptjs.compare(password, hash);
}

export function generateToken(
  studentID: string,
  studentDbId: number | string,
  role: string = "student",
  expiresIn: string = "180d",
  moderatorPermissions?: string | null,
  isModerator: boolean = false
): string {
  const payload: any = { studentID, studentDbId, role, isModerator, purpose: "session" };
  if (moderatorPermissions) {
    payload.moderatorPermissions = moderatorPermissions;
  }
  return jwt.sign(payload, JWT_SECRET_SAFE, { expiresIn } as jwt.SignOptions);
}

export function verifyToken(
  token: string
): { studentID: string; studentDbId: number | string; role: string; moderatorPermissions?: string; isModerator: boolean } | null {
  try {
    const result = jwt.verify(token, JWT_SECRET_SAFE) as any;
    // Never accept a password-reset token as a session token
    if (!result || result.purpose === "reset") {
      return null;
    }
    return {
      studentID: result.studentID,
      studentDbId: result.studentDbId,
      role: result.role || "student",
      moderatorPermissions: result.moderatorPermissions || null,
      isModerator: result.isModerator || false,
    };
  } catch {
    return null;
  }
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
