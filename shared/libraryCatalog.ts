/**
 * Phase 3: Student Library (`مكتبتي`) shared catalog, subject matching,
 * theme-variable book cover mapping, file size formatting, and safe post-login redirects.
 */

export interface CatalogCourse {
  code: string;
  name: string;
  semester: string;
  canonicalLabel: string;
}

export const SEMESTER_COURSE_GROUPS: ReadonlyArray<{
  semester: string;
  courses: ReadonlyArray<{ code: string; name: string }>;
}> = [
  {
    semester: "الفصل الأول",
    courses: [
      { code: "ITGS111", name: "مقدمة في تقنية المعلومات" },
      { code: "ITGS112", name: "الحلول التقنية" },
      { code: "ITMM111", name: "رياضة 1" },
      { code: "ITPH111", name: "فيزياء" },
      { code: "ITAR111", name: "لغة عربية 1" },
      { code: "ITEL111", name: "لغة انجليزية 1" },
    ],
  },
  {
    semester: "الفصل الثاني",
    courses: [
      { code: "ITGS121", name: "مقدمة في البرمجة" },
      { code: "ITGS122", name: "تحليل وتصميم النظم" },
      { code: "ITGS123", name: "الدوائر المنطقية" },
      { code: "ITMM121", name: "رياضة 2" },
      { code: "ITAR121", name: "لغة عربية 2" },
      { code: "ITEL121", name: "لغة انجليزية 2" },
    ],
  },
  {
    semester: "الفصل الثالث",
    courses: [
      { code: "ITGS211", name: "مقدمة في هندسة البرمجيات" },
      { code: "ITGS222", name: "تراكيب البيانات" },
      { code: "ITGS213", name: "مقدمة في الشبكات" },
      { code: "ITGS214", name: "معمارية الحاسوب" },
      { code: "ITGS215", name: "الطرق العددية" },
      { code: "ITGS216", name: "التراكيب المنفصلة" },
    ],
  },
  {
    semester: "الفصل الرابع",
    courses: [
      { code: "ITGS212", name: "البرمجة الشيئية" },
      { code: "ITGS223", name: "أمن المعلومات" },
      { code: "ITGS224", name: "مقدمة في برمجة الانترنت" },
      { code: "ITGS225", name: "مقدمة في قواعد البيانات" },
      { code: "ITST221", name: "مبادئ الإحصاء والاحتمالات" },
      { code: "ITGS221", name: "أساسيات نظم المعلومات" },
    ],
  },
  {
    semester: "الفصل الخامس",
    courses: [
      { code: "ITSE311", name: "تحليل متطلبات البرمجيات" },
      { code: "ITSE312", name: "قواعد بيانات المتقدمة" },
      { code: "ITSE313", name: "البرمجة المرئية" },
      { code: "ITGS301", name: "إدارة مشاريع تقنية المعلومات" },
      { code: "ITGS302", name: "تصميم وتحليل الخوارزميات" },
    ],
  },
  {
    semester: "الفصل السادس",
    courses: [
      { code: "ITSE303", name: "نظم تشغيل" },
      { code: "ITSE304", name: "الكتابة العلمية" },
      { code: "ITSE321", name: "بناء البرمجيات" },
      { code: "ITGS322", name: "الجافا المتقدمة" },
      { code: "ITSE323", name: "برمجة الانترنت المتقدمة" },
    ],
  },
  {
    semester: "الفصل السابع",
    courses: [
      { code: "ITSE401", name: "تصميم وهيكلة البرمجيات" },
      { code: "ITSE402", name: "التجارة الالكترونية" },
      { code: "ITSE403", name: "تفاعل الانسان مع الحاسوب" },
      { code: "ITSE404", name: "أخلاقيات هندسة البرمجيات" },
    ],
  },
  {
    semester: "الفصل الثامن",
    courses: [
      { code: "ITSE405", name: "جودة واختبار البرمجيات" },
      { code: "ITSE406", name: "إعادة استخدام البرمجيات" },
      { code: "ITSE407", name: "أنماط تصميم البرمجيات" },
    ],
  },
  {
    semester: "المواد الاختيارية",
    courses: [
      { code: "ITSE302", name: "تنقيب البيانات" },
      { code: "ITGS310", name: "تصميم واجهات المستخدم" },
      { code: "ITGS305", name: "نظم وسائط متعددة" },
      { code: "ITGS306", name: "مواضيع مختارة" },
      { code: "ITGS307", name: "معالجة الصور" },
    ],
  },
];

export const ALL_CATALOG_COURSES: ReadonlyArray<CatalogCourse> =
  SEMESTER_COURSE_GROUPS.flatMap((g) =>
    g.courses.map((c) => ({
      code: c.code,
      name: c.name,
      semester: g.semester,
      canonicalLabel: `${c.code} - ${c.name}`,
    }))
  );

export const MAX_STUDENT_SELECTED_COURSES = 6;

export function normalizeArabicTextForMatch(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .toLocaleLowerCase("ar")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/multimedia/gi, "متعدده")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export interface ResolvedSubjectInfo {
  /** URL-safe subject identifier (course code when known, e.g. `ITSE303`, otherwise trimmed raw identifier) */
  id: string;
  code: string;
  name: string;
  semester: string | null;
  canonicalLabel: string;
}

/**
 * Resolves any stored subject label (`"ITSE303 - نظم تشغيل"`, `"ITSE303"`, `"نظم تشغيل"`, or custom college course)
 * into a consistent `ResolvedSubjectInfo`.
 */
export function resolveSubjectMetadata(rawInput: string): ResolvedSubjectInfo {
  const trimmed = decodeURIComponent(rawInput || "").trim();
  if (!trimmed) {
    return {
      id: "UNKNOWN",
      code: "COURSE",
      name: "مادة غير محددة",
      semester: null,
      canonicalLabel: "مادة غير محددة",
    };
  }

  const upper = trimmed.toUpperCase();
  const dashIdx = trimmed.indexOf(" - ");
  const leftPart = dashIdx !== -1 ? trimmed.slice(0, dashIdx).trim().toUpperCase() : upper;
  const rightPart = dashIdx !== -1 ? trimmed.slice(dashIdx + 3).trim() : trimmed;
  const normInput = normalizeArabicTextForMatch(trimmed);
  const normRight = normalizeArabicTextForMatch(rightPart);

  for (const c of ALL_CATALOG_COURSES) {
    if (c.code.toUpperCase() === upper || c.code.toUpperCase() === leftPart) {
      return {
        id: c.code,
        code: c.code,
        name: c.name,
        semester: c.semester,
        canonicalLabel: c.canonicalLabel,
      };
    }
    const normCatalogName = normalizeArabicTextForMatch(c.name);
    const normCatalogFull = normalizeArabicTextForMatch(c.canonicalLabel);
    if (
      normInput === normCatalogName ||
      normRight === normCatalogName ||
      normInput === normCatalogFull
    ) {
      return {
        id: c.code,
        code: c.code,
        name: c.name,
        semester: c.semester,
        canonicalLabel: c.canonicalLabel,
      };
    }
  }

  // Fallback for future/custom college courses outside static IT catalog
  if (dashIdx !== -1 && leftPart.length >= 2 && leftPart.length <= 20) {
    return {
      id: leftPart,
      code: leftPart,
      name: rightPart || trimmed,
      semester: null,
      canonicalLabel: `${leftPart} - ${rightPart || trimmed}`,
    };
  }

  return {
    id: trimmed,
    code: trimmed.slice(0, 10).toUpperCase(),
    name: trimmed,
    semester: null,
    canonicalLabel: trimmed,
  };
}

/**
 * Checks whether an `academicFiles` record belongs to the target `ResolvedSubjectInfo`.
 */
export function doesFileMatchSubject(
  file: { subject?: string | null; courseCode?: string | null },
  target: ResolvedSubjectInfo
): boolean {
  const targetCodeUpper = target.code.toUpperCase();
  if (file.courseCode && file.courseCode.trim().toUpperCase() === targetCodeUpper) {
    return true;
  }

  const rawFileSub = (file.subject || "").trim();
  if (!rawFileSub) return false;

  const resolvedFileSub = resolveSubjectMetadata(rawFileSub);
  if (resolvedFileSub.id.toUpperCase() === target.id.toUpperCase()) {
    return true;
  }

  const normFile = normalizeArabicTextForMatch(rawFileSub);
  const normTargetName = normalizeArabicTextForMatch(target.name);
  if (normFile && normTargetName && normFile === normTargetName) {
    return true;
  }
  if (
    normFile &&
    normTargetName &&
    Math.min(normFile.length, normTargetName.length) >= 6 &&
    (normFile.includes(normTargetName) || normTargetName.includes(normFile))
  ) {
    return true;
  }

  return false;
}

export type BookThemeSlot = 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Deterministically maps a subject code/name to one of 6 CSS theme variable slots (`1..6`).
 * All actual colors live in `client/src/index.css` under light & dark mode (`--book-cover-1..6`, `--book-spine-1..6`, `--book-accent-1..6`),
 * harmonized with `var(--accent-primary)`.
 */
export function getBookCoverThemeSlot(codeOrName: string): BookThemeSlot {
  const str = (codeOrName || "COURSE").trim().toUpperCase();
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((Math.abs(hash) % 6) + 1) as BookThemeSlot;
}

export function getBookCoverCssVars(codeOrName: string): {
  slot: BookThemeSlot;
  coverBg: string;
  spineBg: string;
  accentColor: string;
  badgeBg: string;
} {
  const slot = getBookCoverThemeSlot(codeOrName);
  return {
    slot,
    coverBg: `var(--book-cover-${slot})`,
    spineBg: `var(--book-spine-${slot})`,
    accentColor: `var(--book-accent-${slot})`,
    badgeBg: `var(--book-badge-${slot})`,
  };
}

/**
 * Formats byte sizes clearly for students before downloading (`حجم الملف قبل التحميل ظاهر دائماً`).
 */
export function formatFileSizeAr(
  bytes: number | null | undefined,
  kind: "file" | "video" | string = "file"
): string {
  if (kind === "video") return "فيديو مدمج";
  const safeBytes = Number(bytes ?? 0);
  if (!Number.isFinite(safeBytes) || safeBytes <= 0) return "أقل من 1 KB";
  if (safeBytes < 1024) return `${safeBytes} B`;
  const kb = safeBytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb < 10 ? 2 : 1)} MB`;
}

/**
 * Validates a post-login internal redirect path (`?redirect=...`) so copied file links
 * (`/subject/ITSE303?file=12` or `/files?file=12-slug`) redirect to `/login` and back safely
 * while strictly blocking Open Redirects (`//evil.com`, `https://...`, `/\evil.com`, auth loops).
 */
export function sanitizeInternalRedirectPath(
  raw: string | null | undefined,
  fallback = "/library"
): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("..") ||
    /[\\\u0000-\u0020\u007F]/.test(trimmed)
  ) {
    return fallback;
  }
  let parsed: URL;
  let decodedPath: string;
  try {
    parsed = new URL(trimmed, "https://gita.local");
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return fallback;
  }
  if (
    parsed.origin !== "https://gita.local" ||
    decodedPath.startsWith("//") ||
    decodedPath.includes("\\") ||
    decodedPath.includes("..") ||
    /^\/(|login|register|choose-role|admin-login)(\/|$)/.test(decodedPath)
  ) {
    return fallback;
  }
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
