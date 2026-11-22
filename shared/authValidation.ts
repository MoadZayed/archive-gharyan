import { z } from "zod";
import { COMMON_PASSWORDS } from "./commonPasswords";

const ARABIC_INDIC_MAP: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
};

/**
 * Normalizes Arabic-Indic and Extended Arabic-Indic numerals to standard ASCII digits (0-9)
 * and trims surrounding whitespace while preserving leading zeros as a string.
 */
export function normalizeStudentIdInput(raw: string): string {
  return String(raw ?? "")
    .trim()
    .replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

export const STUDENT_ID_REGEX = /^\d{8}$/;
export const STUDENT_ID_ERROR_MSG = "رقم القيد يجب أن يتكون من 8 أرقام بالضبط";

export const studentIdSchema = z
  .string({ message: STUDENT_ID_ERROR_MSG })
  .transform((val) => normalizeStudentIdInput(val))
  .refine((val) => STUDENT_ID_REGEX.test(val), {
    message: STUDENT_ID_ERROR_MSG,
  });

export const TEACHER_USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,50}$/;
export const TEACHER_USERNAME_ERROR_MSG =
  "معرّف الأستاذ يجب أن يتكون من 3 إلى 50 حرفاً (أحرف إنجليزية أو أرقام أو . _ -)";

export function normalizeTeacherUsername(raw: string): string {
  return String(raw ?? "").trim().toLowerCase();
}

export const teacherUsernameSchema = z
  .string({ message: TEACHER_USERNAME_ERROR_MSG })
  .transform((val) => normalizeTeacherUsername(val))
  .refine((val) => TEACHER_USERNAME_REGEX.test(val), {
    message: TEACHER_USERNAME_ERROR_MSG,
  });

export const PASSWORD_TOO_SHORT_MSG = "كلمة المرور يجب أن تكون 8 أحرف على الأقل";
export const PASSWORD_MATCHES_IDENTIFIER_MSG =
  "لا يمكن أن تكون كلمة المرور مطابقة لرقم القيد أو اسم المستخدم";
export const PASSWORD_TOO_COMMON_MSG =
  "كلمة المرور هذه شائعة جداً وسهلة التخمين، يرجى اختيار كلمة مرور أخرى أكثر أماناً";

export const passwordMinSchema = z.string().min(8, PASSWORD_TOO_SHORT_MSG);

export type PasswordPolicyResult =
  | { valid: true }
  | {
      valid: false;
      reason: "too_short" | "matches_identifier" | "too_common";
      message: string;
    };

/**
 * Validates a new password WITHOUT arbitrary complexity rules:
 * 1. Minimum length: 8 characters.
 * 2. Must NOT equal `studentID` (including Arabic-Indic numeral forms) or `teacherUsername`.
 * 3. Must NOT appear in the top 1,000+ common passwords denylist.
 */
export function validatePasswordAgainstPolicy(
  password: string,
  context?: {
    studentID?: string | null;
    teacherUsername?: string | null;
  }
): PasswordPolicyResult {
  if (typeof password !== "string" || password.length < 8) {
    return { valid: false, reason: "too_short", message: PASSWORD_TOO_SHORT_MSG };
  }

  const trimmed = password.trim();
  const normalizedLower = trimmed.toLowerCase();
  const normalizedDigits = normalizeStudentIdInput(trimmed).toLowerCase();

  if (context?.studentID) {
    const normStudentId = normalizeStudentIdInput(context.studentID).toLowerCase();
    if (
      normStudentId.length > 0 &&
      (normalizedLower === normStudentId || normalizedDigits === normStudentId)
    ) {
      return {
        valid: false,
        reason: "matches_identifier",
        message: PASSWORD_MATCHES_IDENTIFIER_MSG,
      };
    }
  }

  if (context?.teacherUsername) {
    const normTeacher = normalizeTeacherUsername(context.teacherUsername);
    if (normTeacher.length > 0 && normalizedLower === normTeacher) {
      return {
        valid: false,
        reason: "matches_identifier",
        message: PASSWORD_MATCHES_IDENTIFIER_MSG,
      };
    }
  }

  if (COMMON_PASSWORDS.has(normalizedLower) || COMMON_PASSWORDS.has(normalizedDigits)) {
    return {
      valid: false,
      reason: "too_common",
      message: PASSWORD_TOO_COMMON_MSG,
    };
  }

  return { valid: true };
}

export const optionalEmailSchema = z
  .string()
  .optional()
  .nullable()
  .transform((val) => {
    const trimmed = val?.trim().toLowerCase();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  })
  .refine((val) => !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
    message: "يجب إدخال بريد إلكتروني صحيح",
  });

export const inviteCodeInputSchema = z
  .string({ message: "كود الدعوة مطلوب" })
  .transform((val) => val.trim().toUpperCase())
  .refine((val) => val.length >= 8 && val.length <= 64, {
    message: "كود الدعوة غير صالح",
  });
