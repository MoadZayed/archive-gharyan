/**
 * Shared Phase 1 constants & pure state helpers:
 * - Structured report reason enum & Arabic labels
 * - Moderator permissions normalization (including separate `manageExamSchedule`)
 * - Trusted uploader consecutive-approval state transitions
 */

export const REPORT_REASON_CATEGORIES = [
  "wrong_subject",
  "wrong_year",
  "unreadable",
  "duplicate",
  "inappropriate",
  "other",
] as const;

export type ReportReasonCategory = (typeof REPORT_REASON_CATEGORIES)[number];

export const REPORT_REASON_LABELS: Record<ReportReasonCategory, string> = {
  wrong_subject: "مادة خاطئة",
  wrong_year: "سنة خاطئة",
  unreadable: "غير مقروء",
  duplicate: "مكرر",
  inappropriate: "محتوى غير لائق",
  other: "أخرى",
};

export const DEFAULT_TRUSTED_UPLOADER_THRESHOLD = 5;

export interface ModeratorPermissionsShape {
  can_approve_students: boolean;
  can_approve_files: boolean;
  can_view_files: boolean;
  can_delete_files: boolean;
  can_send_announcements: boolean;
  manageExamSchedule: boolean;
}

export function normalizeModeratorPermissions(raw: unknown): ModeratorPermissionsShape {
  let obj: Record<string, unknown> = {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      obj = {};
    }
  } else if (raw && typeof raw === "object") {
    obj = raw as Record<string, unknown>;
  }

  return {
    can_approve_students: Boolean(obj.can_approve_students),
    can_approve_files: Boolean(obj.can_approve_files),
    can_view_files: Boolean(obj.can_view_files),
    can_delete_files: Boolean(obj.can_delete_files),
    can_send_announcements: Boolean(obj.can_send_announcements),
    manageExamSchedule: Boolean(obj.manageExamSchedule),
  };
}

export function formatReportReasonSummary(
  category: ReportReasonCategory,
  details?: string | null
): string {
  const label = REPORT_REASON_LABELS[category] || REPORT_REASON_LABELS.other;
  const trimmed = (details ?? "").trim();
  if (!trimmed) return label;
  return `${label}: ${trimmed}`.slice(0, 500);
}

export interface TrustedUploaderState {
  consecutiveApprovedUploads: number;
  isTrustedUploader: boolean;
}

export interface TrustedUploaderTransitionResult extends TrustedUploaderState {
  transition: "none" | "granted" | "revoked";
}

export function computeTrustedUploaderTransition(
  current: TrustedUploaderState,
  event: "file_approved" | "file_rejected" | "report_confirmed",
  threshold: number = DEFAULT_TRUSTED_UPLOADER_THRESHOLD
): TrustedUploaderTransitionResult {
  const safeThreshold = Math.max(1, Math.floor(threshold || DEFAULT_TRUSTED_UPLOADER_THRESHOLD));
  const prevCount = Math.max(0, Math.floor(current.consecutiveApprovedUploads || 0));
  const wasTrusted = Boolean(current.isTrustedUploader);

  if (event === "file_approved") {
    const nextCount = prevCount + 1;
    const nextTrusted = wasTrusted || nextCount >= safeThreshold;
    return {
      consecutiveApprovedUploads: nextCount,
      isTrustedUploader: nextTrusted,
      transition: !wasTrusted && nextTrusted ? "granted" : "none",
    };
  }

  // Rejection or confirmed report immediately revokes trusted status and resets streak
  return {
    consecutiveApprovedUploads: 0,
    isTrustedUploader: false,
    transition: wasTrusted ? "revoked" : "none",
  };
}
