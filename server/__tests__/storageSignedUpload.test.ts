import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.B2_ENDPOINT = "https://s3.us-west-004.backblazeb2.com";
  process.env.B2_REGION = "us-west-004";
  process.env.B2_BUCKET_NAME = "gita-test-bucket";
  process.env.B2_APPLICATION_KEY_ID = "test-key-id";
  process.env.B2_APPLICATION_KEY = "test-application-key";
});

import { storageGetSignedPutUrl } from "../storage";

describe("signed upload checksum binding", () => {
  it("binds the expected SHA-256 to the signed request", async () => {
    const expectedSha256 = "ab".repeat(32);
    const checksumSha256 = Buffer.from(expectedSha256, "hex").toString("base64");

    const result = await storageGetSignedPutUrl(
      "uploads/12/notes.pdf",
      "application/pdf",
      42,
      expectedSha256
    );

    expect(result.checksumSha256).toBe(checksumSha256);
    const url = new URL(result.url);
    expect(url.searchParams.get("X-Amz-SignedHeaders")?.split(";")).toContain(
      "x-amz-checksum-sha256"
    );
    expect(url.searchParams.has("x-amz-checksum-sha256")).toBe(false);
  });

  it("rejects malformed or missing checksums", async () => {
    await expect(
      storageGetSignedPutUrl("uploads/12/notes.pdf", "application/pdf", 42, "not-a-hash")
    ).rejects.toThrow("A valid SHA-256 checksum is required");

    await expect(
      storageGetSignedPutUrl("uploads/12/notes.pdf", "application/pdf", 42, "")
    ).rejects.toThrow("A valid SHA-256 checksum is required");
  });
});
