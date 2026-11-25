import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatArabicError(
  err: unknown,
  fallback = "تعذّر الاتصال بالخادم، يرجى التحقق من الإنترنت والمحاولة مرة أخرى"
): string {
  const msg =
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof (err as any).message === "string"
      ? (err as any).message.trim()
      : typeof err === "string"
      ? err.trim()
      : "";

  if (!msg) return fallback;
  if (/429|too many requests|rate limit/i.test(msg)) {
    return "تم تجاوز الحد المسموح من الطلبات، يرجى الانتظار قليلاً ثم المحاولة مرة أخرى";
  }
  if (
    /failed to fetch|networkerror|unexpected token|unexpected end of json|load failed|fetch|timeout|econn|502|503|504/i.test(
      msg
    )
  ) {
    return fallback;
  }
  if (
    /\b401\b|unauthorized|jwt expired|invalid token/i.test(msg) &&
    !/[\u0600-\u06FF]/.test(msg)
  ) {
    return "انتهت صلاحية الجلسة، يرجى تسجيل الدخول مرة أخرى";
  }
  if (/\b403\b|forbidden/i.test(msg) && !/[\u0600-\u06FF]/.test(msg)) {
    return "ليس لديك صلاحية لتنفيذ هذا الإجراء";
  }
  if (/[\u0600-\u06FF]/.test(msg)) {
    return msg;
  }
  return fallback;
}
