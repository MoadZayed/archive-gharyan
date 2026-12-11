/**
 * Shared "Past-Exams-Only" (`امتحانات منتهية فقط`) policy helpers.
 * Used identically on the server (authoritative enforcement) and in upload UIs.
 */

export const DEFAULT_CURRENT_ACADEMIC_YEAR = "2025-2026";
export const DEFAULT_CURRENT_TERM = "Spring" as const;

export const ACADEMIC_TERMS = ["Spring", "Fall", "Summer"] as const;
export type CanonicalAcademicTerm = (typeof ACADEMIC_TERMS)[number];

export const EXAM_FILE_TYPES = new Set<string>(["exam_mid", "exam_final"]);

export const PAST_EXAM_CONFIRMATION_TEXT =
  "أؤكد أن هذا الامتحان أُجري فعلاً في فصل أو سنة سابقة";

export interface ExamPolicySettings {
  currentAcademicYear: string;
  currentTerm: string;
  allowCurrentTermExams: boolean;
}

export function isExamFileType(fileType: string | null | undefined): boolean {
  if (!fileType) return false;
  return EXAM_FILE_TYPES.has(fileType.trim());
}

export type UploadReviewStatus = "approved" | "pending" | "flagged";

export function resolveUploadReviewStatus(params: {
  fileType: string;
  uploaderRole: "admin" | "professor" | "moderator" | "student";
  isTrustedStudent: boolean;
  isPrivate: boolean;
}): UploadReviewStatus {
  if (params.isPrivate) return "approved";

  const declaredExam = isExamFileType(params.fileType);
  if (params.uploaderRole === "student" && declaredExam) return "pending";

  if (
    params.uploaderRole === "admin" ||
    params.uploaderRole === "professor" ||
    (params.uploaderRole === "student" && params.isTrustedStudent)
  ) {
    return "approved";
  }

  return "pending";
}

/**
 * Maps Arabic and English term variants to a canonical identifier (`Spring` | `Fall` | `Summer`).
 */
export function normalizeAcademicTerm(rawTerm: string | null | undefined): string {
  const cleaned = (rawTerm ?? "").trim();
  if (!cleaned) return "";
  const lower = cleaned.toLowerCase();

  if (
    lower === "spring" ||
    cleaned === "ربيع" ||
    cleaned === "الربيع" ||
    cleaned === "الفصل الربيعي" ||
    cleaned === "فصل الربيع"
  ) {
    return "Spring";
  }

  if (
    lower === "fall" ||
    lower === "autumn" ||
    cleaned === "خريف" ||
    cleaned === "الخريف" ||
    cleaned === "الفصل الخريفي" ||
    cleaned === "فصل الخريف"
  ) {
    return "Fall";
  }

  if (
    lower === "summer" ||
    cleaned === "صيف" ||
    cleaned === "الصيف" ||
    cleaned === "الفصل الصيفي" ||
    cleaned === "فصل الصيف"
  ) {
    return "Summer";
  }

  return cleaned;
}

export function formatAcademicTermAr(rawTerm: string | null | undefined): string {
  const norm = normalizeAcademicTerm(rawTerm);
  if (norm === "Spring") return "ربيع";
  if (norm === "Fall") return "خريف";
  if (norm === "Summer") return "صيف";
  return rawTerm?.trim() || "";
}

/**
 * Normalizes academic year strings such as `2025 / 2026` or `2025–2026` to `2025-2026`.
 */
export function normalizeAcademicYear(rawYear: string | null | undefined): string {
  const cleaned = (rawYear ?? "").trim();
  if (!cleaned) return "";
  return cleaned
    .replace(/[–—/\\]/g, "-")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, "");
}

export function isCurrentTermExamMatch(
  academicYear: string | null | undefined,
  semester: string | null | undefined,
  policy: Pick<ExamPolicySettings, "currentAcademicYear" | "currentTerm">
): boolean {
  const normUploadYear = normalizeAcademicYear(academicYear);
  const normPolicyYear = normalizeAcademicYear(policy.currentAcademicYear);
  const normUploadTerm = normalizeAcademicTerm(semester);
  const normPolicyTerm = normalizeAcademicTerm(policy.currentTerm);

  if (!normUploadYear || !normPolicyYear || !normUploadTerm || !normPolicyTerm) {
    return false;
  }

  return normUploadYear === normPolicyYear && normUploadTerm === normPolicyTerm;
}

export type ExamPolicyEvaluation =
  | { allowed: true }
  | { allowed: false; code: "BAD_REQUEST" | "FORBIDDEN"; message: string };

export function evaluateExamUploadPolicy(params: {
  fileType: string | null | undefined;
  academicYear: string | null | undefined;
  semester: string | null | undefined;
  confirmPastExam?: boolean | null;
  requireConfirmation?: boolean;
  policy: ExamPolicySettings;
}): ExamPolicyEvaluation {
  if (!isExamFileType(params.fileType)) {
    return { allowed: true };
  }

  const normYear = normalizeAcademicYear(params.academicYear);
  const normTerm = normalizeAcademicTerm(params.semester);

  if (!normYear || !normTerm) {
    return {
      allowed: false,
      code: "BAD_REQUEST",
      message: "يرجى تحديد السنة الأكاديمية والفصل الدراسي لملفات الامتحانات.",
    };
  }

  if (
    !params.policy.allowCurrentTermExams &&
    isCurrentTermExamMatch(normYear, normTerm, params.policy)
  ) {
    const termAr = formatAcademicTermAr(params.policy.currentTerm);
    return {
      allowed: false,
      code: "FORBIDDEN",
      message: `لا يُسمح برفع امتحانات الفصل الحالي (${termAr} ${normalizeAcademicYear(params.policy.currentAcademicYear)}) إلا بعد انتهاء الامتحانات وتفعيل السماح من الإدارة.`,
    };
  }

  const mustConfirm = params.requireConfirmation ?? true;
  if (mustConfirm && params.confirmPastExam !== true) {
    return {
      allowed: false,
      code: "BAD_REQUEST",
      message: `يجب الإقرار بـ: "${PAST_EXAM_CONFIRMATION_TEXT}" قبل رفع الامتحان.`,
    };
  }

  return { allowed: true };
}
