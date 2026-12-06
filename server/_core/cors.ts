/**
 * Strict CORS origin evaluator separating production origins from Netlify deploy previews
 * and local development origins.
 *
 * Security invariants:
 * - NEVER allows arbitrary wildcard hosting domains (`*.vercel.app`, `*.netlify.app`,
 *   `*.railway.app`, `*.onrender.com`) with `credentials: true`.
 * - Production accepts ONLY explicitly configured `FRONTEND_URL` and `ALLOWED_ORIGINS`.
 * - Netlify deploy previews (`https://<id>--<site>.netlify.app`) are ONLY accepted when
 *   BOTH `ALLOW_NETLIFY_PREVIEWS=true` AND `NETLIFY_SITE_NAME=<site>` are explicitly set
 *   (intended for staging backends, NOT production).
 */

export interface CorsEnvConfig {
  nodeEnv?: string;
  frontendUrl?: string;
  allowedOriginsCsv?: string;
  allowNetlifyPreviews?: string;
  netlifySiteName?: string;
}

const DEV_LOCAL_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5175",
  "http://localhost:4001",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
  "http://127.0.0.1:5175",
  "http://127.0.0.1:4001",
];

export function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return `${parsed.protocol}//${parsed.host}`.toLowerCase();
  } catch {
    return null;
  }
}

export function getAllowedOriginsSet(env: CorsEnvConfig = {}): Set<string> {
  const nodeEnv = env.nodeEnv ?? process.env.NODE_ENV;
  const isProd = nodeEnv === "production";
  const set = new Set<string>();

  if (!isProd) {
    for (const o of DEV_LOCAL_ORIGINS) {
      set.add(o);
    }
  }

  const frontendUrl = env.frontendUrl ?? process.env.FRONTEND_URL ?? "";
  const normalizedFrontend = normalizeOrigin(frontendUrl);
  if (normalizedFrontend) {
    set.add(normalizedFrontend);
  }

  const csv = env.allowedOriginsCsv ?? process.env.ALLOWED_ORIGINS ?? "";
  for (const entry of csv.split(",")) {
    const norm = normalizeOrigin(entry);
    if (norm) set.add(norm);
  }

  return set;
}

export function isOriginAllowed(
  origin: string | undefined,
  env: CorsEnvConfig = {}
): boolean {
  if (!origin) return true;

  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;

  const allowedSet = getAllowedOriginsSet(env);
  if (allowedSet.has(normalized)) {
    return true;
  }

  const nodeEnv = env.nodeEnv ?? process.env.NODE_ENV;
  const isProd = nodeEnv === "production";

  // Local LAN testing only in non-production
  if (
    !isProd &&
    (normalized.startsWith("http://192.168.") || normalized.startsWith("http://10."))
  ) {
    return true;
  }

  // Opt-in strictly scoped Netlify deploy previews (for staging backends only)
  const allowPreviews =
    (env.allowNetlifyPreviews ?? process.env.ALLOW_NETLIFY_PREVIEWS ?? "").trim().toLowerCase() ===
    "true";
  const siteName = (env.netlifySiteName ?? process.env.NETLIFY_SITE_NAME ?? "").trim().toLowerCase();

  if (allowPreviews && siteName && /^[a-z0-9-]+$/.test(siteName)) {
    const escapedSite = siteName.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
    const previewRegex = new RegExp(`^https://[a-z0-9-]+--${escapedSite}\\.netlify\\.app$`, "i");
    if (previewRegex.test(normalized)) {
      return true;
    }
  }

  return false;
}
