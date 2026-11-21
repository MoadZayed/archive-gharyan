import { z } from "zod";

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

export const passwordMinSchema = z
  .string()
  .min(8, "كلمة المرور يجب أن تكون 8 أحرف على الأقل");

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
