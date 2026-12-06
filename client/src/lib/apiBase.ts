/**
 * Resolves the backend API base URL cleanly for both local Vite dev and Netlify production/preview builds.
 *
 * - When `VITE_API_URL` is configured (e.g., `https://api.example.edu.ly`), returns it without trailing slashes.
 * - When `VITE_API_URL` is omitted:
 *   - Returns `""` (same-origin relative `/api/...`), which works automatically with:
 *     - Vite dev proxy (`vite.config.ts`)
 *     - Netlify `_redirects` / `netlify.toml` reverse proxy rules (if configured)
 * - NEVER falls back to `http://localhost:4001` in production builds.
 */
export function getApiBaseUrl(): string {
  const configured = ((import.meta as any).env?.VITE_API_URL || "").trim().replace(/\/+$/, "");
  if (configured) {
    return configured;
  }
  return "";
}

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalizedPath}` : normalizedPath;
}
