import crypto from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// RFC 4648 Base32 alphabet for TOTP secrets (RFC 6238 / Google Authenticator compatible)
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateBase32Secret(byteLength = 20) {
  const bytes = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

async function main() {
  let secret;
  let otpauthUri;
  try {
    const otplib = require("otplib");
    const authenticator = otplib.authenticator || otplib.default?.authenticator;
    if (authenticator) {
      secret = authenticator.generateSecret();
      otpauthUri = authenticator.keyuri("admin", "GITA-Admin", secret);
    }
  } catch {
    // Fallback to built-in RFC 6238 Base32 generator
  }

  if (!secret) {
    secret = generateBase32Secret(20);
    otpauthUri = `otpauth://totp/GITA-Admin:admin?secret=${secret}&issuer=GITA-Admin&algorithm=SHA1&digits=6&period=30`;
  }

  // Generate 8 single-use backup codes (displayed ONCE) and their SHA-256 hashes
  const backupCodes = Array.from({ length: 8 }, () =>
    `${crypto.randomBytes(2).toString("hex").toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`
  );
  const backupCodeHashes = backupCodes.map((code) =>
    crypto.createHash("sha256").update(code).digest("hex")
  );

  console.log("=== GITA Admin 2FA (TOTP) One-Time Setup ===");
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
