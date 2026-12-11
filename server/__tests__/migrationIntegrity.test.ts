import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { applyPendingMigrations } from "../../scripts/apply-migrations.mjs";

const hash = (text: string) => createHash("sha256").update(text).digest("hex");

describe("migration integrity", () => {
  it("accepts historical CRLF checksums but rejects changed SQL before execution", async () => {
    const original = "SELECT 1;\n";
    const connection = {
      query: async (statement: string) => {
        expect(statement).toContain("SELECT `name`, `sha256`");
        return [[{ name: "0020_test.sql", sha256: hash(original.replace(/\n/g, "\r\n")) }]];
      },
    };
    const options = {
      connection,
      dryRun: true,
      migrationsList: [{ name: "0020_test.sql", sql: original, sha256: hash(original) }],
    };
    const result = await applyPendingMigrations(options);
    expect(result.alreadyApplied).toEqual(["0020_test.sql"]);
    await expect(applyPendingMigrations({
      ...options,
      migrationsList: [{ name: "0020_test.sql", sql: "SELECT 2;\n", sha256: hash("SELECT 2;\n") }],
    })).rejects.toThrow("Migration checksum mismatch");
  });
});
