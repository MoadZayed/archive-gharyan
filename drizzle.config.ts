import { defineConfig } from "drizzle-kit";

const rawConnectionString = process.env.DATABASE_URL;
if (!rawConnectionString) {
  throw new Error("DATABASE_URL is required to run drizzle commands");
}

const cleanBase = rawConnectionString.replace(/[?&]ssl-mode=[^&]+/g, "").replace(/[?&]ssl=[^&]+/g, "");
const separator = cleanBase.includes("?") ? "&" : "?";
const connectionString = `${cleanBase}${separator}ssl=${encodeURIComponent(JSON.stringify({ minVersion: "TLSv1.2", rejectUnauthorized: true }))}`;

export default defineConfig({
  schema: "./drizzle/schema.ts",
  out: "./drizzle",
  dialect: "mysql",
  dbCredentials: {
    url: connectionString,
  },
});
