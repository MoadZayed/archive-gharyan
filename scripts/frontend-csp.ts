export function frontendCsp(api?: string, storage?: string) {
  const httpsOrigin = (value?: string) => {
    if (!value) return undefined;
    try {
      const url = new URL(value);
      if (url.protocol === "https:" && !url.username && !url.password) return url.origin;
    } catch {}
    return undefined;
  };
  const apiOrigin = httpsOrigin(api);
  const storageOrigin = httpsOrigin(storage);
  const google = "https://accounts.google.com";
  return [
    "default-src 'self'", "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'",
    `script-src 'self' ${google}`, "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com",
    "font-src 'self' https://fonts.gstatic.com",
    ["img-src 'self' data: blob: https://i.ytimg.com https://lh3.googleusercontent.com", storageOrigin].filter(Boolean).join(" "),
    ["connect-src 'self'", google, apiOrigin, storageOrigin, apiOrigin?.replace("https:", "wss:")].filter(Boolean).join(" "),
    ["frame-src 'self' blob: https://www.youtube-nocookie.com https://www.youtube.com", google, storageOrigin].filter(Boolean).join(" "),
    "worker-src 'self' blob:", "form-action 'self'", "manifest-src 'self'",
  ].join("; ");
}

