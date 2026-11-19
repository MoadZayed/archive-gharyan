import crypto from "node:crypto";
import { createRequire } from "node:module";
import { generateSecret, generateURI } from "otplib";

const require = createRequire(import.meta.url);

/**
 * Generates an Admin TOTP secret and otpauth URI using `otplib` v13 functional API
 * (`generateSecret`, `generateURI`), renders the QR code in the terminal ONCE,
 * and generates 8 single-use backup codes (printing their SHA-256 hashes for .env).
 */
async function main() {
  const secret = generateSecret();
  const otpauthUri = generateURI({
    issuer: "GITA-Admin",
    label: "admin",
    secret,
  });

  // Generate 8 single-use backup codes (displayed ONCE) and their SHA-256 hashes
  const backupCodes = Array.from({ length: 8 }, () =>
    `${crypto.randomBytes(2).toString("hex").toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`
  );
  const backupCodeHashes = backupCodes.map((code) =>
    crypto.createHash("sha256").update(code).digest("hex")
  );

  console.log("=== GITA Admin 2FA (TOTP via otplib v13) One-Time Setup ===");
  console.log("Scan the QR code below in Google Authenticator / Authy (shown ONCE):\n");

  try {
    const qrcode = require("qrcode-terminal");
    qrcode.generate(otpauthUri, { small: true });
  } catch {
    console.log("(qrcode-terminal not loaded; use the otpauth URI below in your authenticator app)");
  }

  console.log("\nOTPAuth URI (shown ONCE):");
  console.log(otpauthUri);

  console.log("\n8 Single-Use Backup Codes (SAVE THESE NOW — shown ONCE, never stored in plaintext):");
  backupCodes.forEach((c, i) => console.log(`  ${i + 1}. ${c}`));

  console.log("\nAdd these variables to your .env / Render Environment:");
  console.log("  ADMIN_TOTP_SECRET=<the Base32 secret from the URI above>");
  console.log(`  ADMIN_BACKUP_CODE_HASHES=${backupCodeHashes.join(",")}`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  main().catch((err) => {
    console.error("Setup failed:", err.message);
    process.exit(1);
  });
}
