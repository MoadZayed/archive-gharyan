import crypto from "node:crypto";
import mysql from "mysql2/promise";

/**
 * Issues N (default: 10) high-entropy professor invite codes using `crypto.randomBytes`.
 * Stores ONLY SHA-256 hashes + safe prefixes in `professorInviteCodes`.
 * Prints the plaintext codes ONCE for the administrator to distribute out-of-band.
 *
 * Usage:
 *   node --env-file=.env scripts/generate-professor-invites.mjs --count 10 --days 30
 */

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateCode() {
  const bytes = crypto.randomBytes(20);
  const chars = Array.from(bytes, (b) => INVITE_ALPHABET[b & 31]);
  return `PROF-${chars.slice(0, 5).join("")}-${chars.slice(5, 10).join("")}-${chars.slice(10, 15).join("")}-${chars.slice(15, 20).join("")}`;
}

function parseArgInt(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || !process.argv[idx + 1]) return fallback;
  const val = Number.parseInt(process.argv[idx + 1], 10);
  return Number.isFinite(val) && val > 0 ? val : fallback;
}

async function main() {
  const count = Math.min(parseArgInt("--count", 10), 100);
  const days = Math.min(parseArgInt("--days", 30), 365);
  const adminLabel = process.env.ADMIN_USERNAME?.trim() || "cli-admin";
  const dbUrl = process.env.DATABASE_URL?.trim();

  if (!dbUrl) {
    throw new Error("DATABASE_URL is required in .env");
  }

  const cleanUri = dbUrl.replace(/[?&]ssl-mode=[^&]+/g, "").replace(/[?&]ssl=[^&]+/g, "");
  const isLocal = cleanUri.includes("127.0.0.1") || cleanUri.includes("localhost");

  const conn = await mysql.createConnection({
    uri: cleanUri,
    charset: "utf8mb4",
    ssl: isLocal ? undefined : { minVersion: "TLSv1.2", rejectUnauthorized: true },
  });

  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const generated = [];
  const seen = new Set();

  while (generated.length < count) {
    const code = generateCode();
    if (seen.has(code)) continue;
    seen.add(code);
    const codeHash = crypto.createHash("sha256").update(code).digest("hex");
    const codePrefix = `${code.slice(0, 10)}…`;
    await conn.execute(
      `INSERT INTO professorInviteCodes (code, codeHash, codePrefix, status, expiresAt, createdByAdmin)
       VALUES (NULL, ?, ?, 'active', ?, ?)`,
      [codeHash, codePrefix, expiresAt, adminLabel]
    );
    generated.push(code);
  }

  await conn.end();

  console.log(`\n✅ تم إنشاء وحفظ تجزئات (SHA-256) لـ ${generated.length} كود دعوة للأساتذة بنجاح.`);
  console.log(`⏳ تنتهي الصلاحية في: ${expiresAt.toISOString()} (${days} يوماً).`);
  console.log("⚠️ احفظ الأكواد التالية الآن في مكان آمن — لن تُعرض مرة أخرى ولن تُخزّن كنص صريح:\n");
  generated.forEach((c, i) => {
    console.log(`  ${String(i + 1).padStart(2, "0")}. ${c}`);
  });
  console.log("");
}

main().catch((err) => {
  console.error("[GenerateProfessorInvites] Failed:", err.code || err.message);
  process.exit(1);
});
