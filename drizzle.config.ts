import { defineConfig } from "drizzle-kit";

const rawConnectionString = process.env.DATABASE_URL;
if (!rawConnectionString) {
  throw new Error("DATABASE_URL is required to run drizzle commands");
}

function isLocalDatabaseUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

const cleanBase = rawConnectionString
  .replace(/[?&]ssl-mode=[^&]+/g, "")
  .replace(/[?&]ssl=[^&]+/g, "");

let connectionString = cleanBase;
if (!isLocalDatabaseUrl(cleanBase)) {
  const separator = cleanBase.includes("?") ? "&" : "?";
  connectionString = `${cleanBase}${separator}ssl=${encodeURIComponent(
    JSON.stringify({ minVersion: "TLSv1.2", rejectUnauthorized: true })
  )}`;
}

export default defineConfig({
  schema: "./drizzle/schema.ts",
  out: "./drizzle",
  dialect: "mysql",
  dbCredentials: {
    url: connectionString,
  },
});
