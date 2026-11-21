import crypto from "node:crypto";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { professorInviteCodes } from "../drizzle/schema";

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 unambiguous chars (5 bits/char)
export const DEFAULT_INVITE_EXPIRY_DAYS = 30;
export const MAX_INVITE_EXPIRY_DAYS = 365;

export function normalizeInviteCode(raw: string): string {
  return String(raw ?? "").trim().toUpperCase();
}

export function hashInviteCode(raw: string): string {
  return crypto.createHash("sha256").update(normalizeInviteCode(raw)).digest("hex");
}

export function extractInviteCodePrefix(plaintextCode: string): string {
  const norm = normalizeInviteCode(plaintextCode);
  return `${norm.slice(0, 10)}…`;
}

/**
 * Generates a single high-entropy professor invite code using `crypto.randomBytes`
 * (20 random chars from a 32-char alphabet = 100 bits of cryptographic entropy).
 * Format: PROF-XXXXX-XXXXX-XXXXX-XXXXX
 */
export function generateCryptographicInviteCode(): string {
  const bytes = crypto.randomBytes(20);
  const chars: string[] = [];
  for (let i = 0; i < 20; i++) {
    chars.push(INVITE_ALPHABET[bytes[i] & 31]);
  }
  return `PROF-${chars.slice(0, 5).join("")}-${chars.slice(5, 10).join("")}-${chars.slice(10, 15).join("")}-${chars.slice(15, 20).join("")}`;
}

/**
 * Generates `count` distinct cryptographic invite codes (never logged).
 */
export function generateUniqueInviteCodeBatch(count: number): string[] {
  const set = new Set<string>();
  while (set.size < count) {
    set.add(generateCryptographicInviteCode());
  }
  return [...set];
}

export function computeInviteExpiryDate(expiresInDays = DEFAULT_INVITE_EXPIRY_DAYS): Date {
  const safeDays = Math.min(Math.max(1, Math.floor(expiresInDays)), MAX_INVITE_EXPIRY_DAYS);
  return new Date(Date.now() + safeDays * 24 * 60 * 60 * 1000);
}

/**
 * Atomically consumes an active, unexpired professor invite code by its SHA-256 hash.
 * Uses a single conditional UPDATE (`WHERE codeHash = ? AND status = 'active' AND expiresAt > NOW()`)
 * so concurrent requests with the same code can NEVER both succeed.
 */
export async function consumeProfessorInviteCodeAtomically(
  db: any,
  rawCode: string
): Promise<{ consumed: true; inviteId: number } | { consumed: false }> {
  const codeHash = hashInviteCode(rawCode);
  const now = new Date();

  const updateRes = await db
    .update(professorInviteCodes)
    .set({ status: "used", usedAt: now })
    .where(
      and(
        eq(professorInviteCodes.codeHash, codeHash),
        eq(professorInviteCodes.status, "active"),
        or(
          isNull(professorInviteCodes.expiresAt),
          sql`${professorInviteCodes.expiresAt} > NOW()`
        )
      )
    );

  const affectedRows =
    updateRes?.[0]?.affectedRows ?? updateRes?.affectedRows ?? 0;

  if (affectedRows !== 1) {
    return { consumed: false };
  }

  const rows = await db
    .select({ id: professorInviteCodes.id })
    .from(professorInviteCodes)
    .where(eq(professorInviteCodes.codeHash, codeHash))
    .limit(1);

  if (!rows.length) {
    return { consumed: false };
  }

  return { consumed: true, inviteId: rows[0].id };
}

export async function bindInviteCodeToProfessor(
  db: any,
  inviteId: number,
  professorDbId: number
): Promise<void> {
  await db
    .update(professorInviteCodes)
    .set({ usedByStudentId: professorDbId })
    .where(eq(professorInviteCodes.id, inviteId));
}

export async function releaseConsumedInviteCode(
  db: any,
  inviteId: number
): Promise<void> {
  await db
    .update(professorInviteCodes)
    .set({ status: "active", usedAt: null, usedByStudentId: null })
    .where(eq(professorInviteCodes.id, inviteId));
}
