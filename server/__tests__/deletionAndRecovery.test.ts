import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

vi.hoisted(() => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "vitest-deletion-student-jwt-secret-32-chars";
  process.env.ADMIN_JWT_SECRET = process.env.ADMIN_JWT_SECRET || "vitest-deletion-admin-jwt-secret-32-chars";
  process.env.B2_BUCKET_NAME = process.env.B2_BUCKET_NAME || "gita-test-bucket";
  process.env.B2_REGION = process.env.B2_REGION || "us-west-004";
  process.env.B2_ENDPOINT = process.env.B2_ENDPOINT || "https://s3.us-west-004.backblazeb2.com";
  process.env.B2_APPLICATION_KEY_ID = process.env.B2_APPLICATION_KEY_ID || "test-key";
  process.env.B2_APPLICATION_KEY = process.env.B2_APPLICATION_KEY || "test-secret";
});

import { deletePhysicalFileAsset, permanentlyDeleteAcademicFile } from "../_core/fileStorageCleanup";

describe("Physical Storage Deletion & Zero-False-Success Guarantees", () => {
  it("1) يحذف الملف المحلي فعلياً من القرص ويكون آمناً عند التكرار (Idempotent)", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gita-del-local-"));
    const subDir = path.join(tmpDir, "101");
    fs.mkdirSync(subDir, { recursive: true });
    const filePath = path.join(subDir, "lecture.pdf");
    fs.writeFileSync(filePath, "pdf-bytes");

    try {
      const first = await deletePhysicalFileAsset(
        { fileKey: "101/lecture.pdf", fileUrl: "/uploads/101/lecture.pdf" },
        { uploadDir: tmpDir }
      );
      expect(first.deleted).toBe(true);
      expect(first.locations).toContain("local");
      expect(fs.existsSync(filePath)).toBe(false);

      // Repeating delete when file is already absent on disk succeeds idempotently
      const second = await deletePhysicalFileAsset(
        { fileKey: "101/lecture.pdf", fileUrl: "/uploads/101/lecture.pdf" },
        { uploadDir: tmpDir }
      );
      expect(second.deleted).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("2) يفشل بوضوح ولا يحذف سجل قاعدة البيانات إذا فشل حذف الملف المحلي (EACCES/IO)", async () => {
    const dbDeleteSpy = vi.fn();
    const fakeDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              { id: 10, fileName: "locked.pdf", fileKey: "101/locked.pdf", fileUrl: "/uploads/101/locked.pdf" },
            ],
          }),
        }),
      }),
      transaction: dbDeleteSpy,
    };

    const res = await permanentlyDeleteAcademicFile(fakeDb, 10, {
      uploadDir: os.tmpdir(),
      localFileExists: () => true,
      unlinkLocalFile: async () => {
        const err: any = new Error("Permission denied");
        err.code = "EACCES";
        throw err;
      },
    });

    expect(res.success).toBe(false);
    expect(res.error).toContain("التخزين المحلي");
    expect(dbDeleteSpy).not.toHaveBeenCalled();
  });

  it("3) يفشل بوضوح ولا يحذف سجل قاعدة البيانات إذا فشل حذف الكائن من Backblaze B2", async () => {
    const dbDeleteSpy = vi.fn();
    const fakeDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                id: 20,
                fileName: "cloud.pdf",
                fileKey: "uploads/5/cloud_1234.pdf",
                fileUrl: "https://gita-test-bucket.s3.us-west-004.backblazeb2.com/uploads/5/cloud_1234.pdf",
              },
            ],
          }),
        }),
      }),
      transaction: dbDeleteSpy,
    };

    const res = await permanentlyDeleteAcademicFile(fakeDb, 20, {
      localFileExists: () => false,
      deleteB2Object: async () => ({ deleted: false, error: "AccessDenied" }),
    });

    expect(res.success).toBe(false);
    expect(res.error).toContain("Backblaze B2");
    expect(dbDeleteSpy).not.toHaveBeenCalled();
  });

  it("4) يحذف سجل قاعدة البيانات فقط بعد تأكيد حذف كائن Backblaze B2، ويكون آمناً عند تكرار الطلب", async () => {
    let existsInDb = true;
    const deletedKeys: string[] = [];
    const fakeDb = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () =>
              existsInDb
                ? [
                    {
                      id: 30,
                      fileName: "ok.pdf",
                      fileKey: "uploads/5/ok_1234.pdf",
                      fileUrl: "https://gita-test-bucket.s3.us-west-004.backblazeb2.com/uploads/5/ok_1234.pdf",
                    },
                  ]
                : [],
          }),
        }),
      }),
      transaction: async (fn: any) => {
        await fn({
          delete: () => ({
            where: async () => {
              existsInDb = false;
            },
          }),
        });
      },
    };

    const first = await permanentlyDeleteAcademicFile(fakeDb, 30, {
      localFileExists: () => false,
      deleteB2Object: async (k) => {
        deletedKeys.push(k);
        return { deleted: true };
      },
    });
    expect(first).toMatchObject({ success: true, fileName: "ok.pdf" });
    expect(deletedKeys).toEqual(["uploads/5/ok_1234.pdf"]);

    // Second repeat call is idempotent
    const second = await permanentlyDeleteAcademicFile(fakeDb, 30, {
      localFileExists: () => false,
      deleteB2Object: async () => ({ deleted: true, alreadyMissing: true }),
    });
    expect(second).toMatchObject({ success: true, alreadyDeleted: true });
  });
});
