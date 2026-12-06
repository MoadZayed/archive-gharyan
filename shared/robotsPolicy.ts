/**
 * Centralized search-engine indexing policy for GITA.
 * ONLY `/` (landing) and `/privacy` (privacy policy) may be indexed.
 * Every other route (student archive, auth, takedown, admin, API, assets) MUST emit `noindex, nofollow`.
 */

const INDEXABLE_PATHS = new Set<string>(["/", "/privacy"]);

export function normalizePathnameForRobots(rawPath: string): string {
  if (!rawPath || typeof rawPath !== "string") return "/";
  const withoutQueryOrHash = rawPath.split(/[?#]/, 1)[0] || "/";
  const collapsed = withoutQueryOrHash.replace(/\/{2,}/g, "/");
  if (collapsed === "/") return "/";
  return collapsed.replace(/\/+$/, "") || "/";
}

export function isIndexablePath(rawPath: string): boolean {
  return INDEXABLE_PATHS.has(normalizePathnameForRobots(rawPath));
}

export function getRobotsDirectiveForPath(rawPath: string): "index, follow" | "noindex, nofollow" {
  return isIndexablePath(rawPath) ? "index, follow" : "noindex, nofollow";
}

export const ROBOTS_TXT_CONTENT = [
  "User-agent: *",
  "Allow: /$",
  "Allow: /privacy$",
  "Allow: /privacy/",
  "Disallow: /",
  "",
].join("\n");
