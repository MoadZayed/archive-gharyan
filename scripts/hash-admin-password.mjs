import bcryptjs from "bcryptjs";
import readline from "node:readline";

/**
 * Prompts for the admin password with hidden terminal input (no echo)
 * and outputs ONLY the bcrypt (cost 12) hash for ADMIN_PASSWORD_HASH.
 *
 * Usage:
 *   node scripts/hash-admin-password.mjs
 */

function readHiddenPassword(promptText) {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });

    process.stderr.write(promptText);
    rl._writeToOutput = function _writeToOutput() {
      // Suppress character echoing so the password is never printed on screen
    };

    rl.question("", (answer) => {
      process.stderr.write("\n");
      rl.close();
      resolve(answer);
    });

    rl.on("SIGINT", () => {
      process.stderr.write("\nAborted.\n");
      rl.close();
      reject(new Error("Interrupted"));
    });
  });
}

async function main() {
  const password = (await readHiddenPassword("Enter admin password (hidden): ")).trim();
  if (!password || password.length < 8) {
    console.error("Error: Password must be at least 8 characters.");
    process.exit(1);
  }
  const hash = await bcryptjs.hash(password, 12);
  // Output ONLY the hash
  process.stdout.write(`${hash}\n`);
}

main().catch(() => process.exit(1));
