/**
 * Shared Phase 2 helpers for the One-Way Professor Portal (`بوابة الأستاذ`):
 * - Strict YouTube URL host/format validation & 11-char video ID extraction
 * - Privacy-enhanced `youtube-nocookie.com` facade & `i.ytimg.com` thumbnail builders
 * - Plain-text Professor Note validation (<= 500 chars, zero HTML, zero clickable URLs)
 * - Professor badge formatting (`د. {الاسم}`)
 */

export const ALLOWED_YOUTUBE_HOSTS = new Set<string>([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
]);

export const YOUTUBE_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
export const MAX_PROFESSOR_VIDEO_TITLE_LENGTH = 120;
export const MAX_PROFESSOR_NOTE_LENGTH = 500;
export const PROFESSOR_HOURLY_PUBLISH_LIMIT = 20;

/**
 * Accepts ONLY `youtube.com`, `www.youtube.com`, `m.youtube.com`, and `youtu.be`
 * in formats: `/watch?v=ID`, `youtu.be/ID`, `/shorts/ID`, and `/embed/ID`.
 * Returns the validated 11-char `youtubeId` or `null` if invalid.
 */
export function extractStrictYoutubeId(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  let candidateId: string | null = null;

  if (host === "youtu.be") {
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length === 1) {
      candidateId = segments[0];
    }
  } else {
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (parsed.pathname === "/watch") {
      candidateId = parsed.searchParams.get("v");
    } else if (
      segments.length === 2 &&
      (segments[0] === "shorts" || segments[0] === "embed")
    ) {
      candidateId = segments[1];
    }
  }

  if (!candidateId || !YOUTUBE_VIDEO_ID_REGEX.test(candidateId)) {
    return null;
  }

  return candidateId;
}

export function isValidYoutubeId(id: string | null | undefined): id is string {
  return typeof id === "string" && YOUTUBE_VIDEO_ID_REGEX.test(id);
}

export function buildYoutubeThumbnailUrl(youtubeId: string): string {
  if (!isValidYoutubeId(youtubeId)) return "";
  return `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
}

export function buildYoutubeNocookieEmbedUrl(youtubeId: string): string {
  if (!isValidYoutubeId(youtubeId)) return "";
  return `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0`;
}

const HTML_TAG_PATTERN = /<[a-z!/][^>]*>/i;
const URL_IN_TEXT_PATTERN =
  /(?:https?:\/\/|www\.|\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:com|net|org|edu|gov|ly|io|me|co|app|dev|info|biz|tv|be)\b)/i;

export type ProfessorNoteValidation =
  | { valid: true; value: string | null }
  | { valid: false; message: string };

/**
 * Validates and normalizes an attached professor note:
 * - Plain text only (strips control chars except `\n`)
 * - Up to 500 characters
 * - Rejects HTML tags and URLs/links
 */
export function validateProfessorNote(
  rawNote: string | null | undefined
): ProfessorNoteValidation {
  if (rawNote === null || rawNote === undefined) {
    return { valid: true, value: null };
  }

  const cleaned = rawNote
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();

  if (!cleaned) {
    return { valid: true, value: null };
  }

  if (cleaned.length > MAX_PROFESSOR_NOTE_LENGTH) {
    return {
      valid: false,
      message: `الرسالة المرفقة يجب أن لا تتجاوز ${MAX_PROFESSOR_NOTE_LENGTH} حرف.`,
    };
  }

  if (HTML_TAG_PATTERN.test(cleaned)) {
    return {
      valid: false,
      message: "الرسالة المرفقة يجب أن تكون نصاً صرفاً بدون أي وسوم HTML.",
    };
  }

  if (URL_IN_TEXT_PATTERN.test(cleaned)) {
    return {
      valid: false,
      message: "لا يُسمح بإدراج روابط داخل رسالة الأستاذ المرفقة.",
    };
  }

  return { valid: true, value: cleaned };
}

export function formatProfessorBadgeLabel(rawName: string | null | undefined): string {
  const cleaned = (rawName ?? "")
    .trim()
    .replace(/^(?:د\.|د\/|الدكتور|دكتور)\s*/i, "")
    .trim();
  return cleaned ? `د. ${cleaned}` : "د. أستاذ المادة";
}
