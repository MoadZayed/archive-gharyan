import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { academicFiles } from "../../drizzle/schema";
import { storageDeleteStrict } from "../storage";
import { serverCache } from "../cache";

export interface StoredFileRef {
  id?: number;
  fileName?: string | null;
  fileKey?: string | null;
  fileUrl?: string | null;
}

export interface PhysicalDeleteDeps {
  uploadDir?: string;
  deleteB2Object?: (key: string) => Promise<{ deleted: boolean; alreadyMissing?: boolean; error?: string }>;
  unlinkLocalFile?: (absPath: string) => Promise<void>;
  localFileExists?: (absPath: string) => boolean;
}

export interface PhysicalDeleteResult {
  deleted: boolean;
  locations: Array<"local" | "b2" | "external-only">;
  error?: string;
}

export function getDefaultUploadDir(): string {
  const isRailway = !!process.env.RAILWAY_ENVIRONMENT || !!process.env.RAILWAY_STATIC_URL;
  return isRailway ? path.join("/tmp", "uploads") : path.join(process.cwd(), "uploads");
}

function resolveSafeLocalPath(uploadDir: string, relativeKey: string): string | null {
  const cleaned = relativeKey.replace(/^\/+/, "").replace(/^uploads\//, "");
  if (!cleaned) return null;
  const root = path.resolve(uploadDir);
  const resolved = path.resolve(root, cleaned);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) {
    return null;
  }
  return resolved;
}

/**
 * Deletes the physical copy of an uploaded file from local disk and/or Backblaze B2.
 *
 * Guarantees:
 * - NEVER returns `{ deleted: true }` if a real storage deletion error occurs.
 * - Idempotent: missing files (ENOENT on disk / 404 NoSuchKey on B2) succeed cleanly on retries.
 * - Protects against local path traversal.
 */
export async function deletePhysicalFileAsset(
  file: StoredFileRef,
  deps: PhysicalDeleteDeps = {}
): Promise<PhysicalDeleteResult> {
  const uploadDir = deps.uploadDir ?? getDefaultUploadDir();
  const deleteB2 = deps.deleteB2Object ?? storageDeleteStrict;
  const unlinkLocal = deps.unlinkLocalFile ?? ((p: string) => fs.promises.unlink(p));
  const existsLocal = deps.localFileExists ?? ((p: string) => fs.existsSync(p));

  const fileUrl = (file.fileUrl || "").trim();
  const fileKey = (file.fileKey || "").trim();
  const locations: Array<"local" | "b2" | "external-only"> = [];

  const isExplicitLocalUrl = fileUrl.startsWith("/uploads/");
  const isExternalDemoUrl = fileUrl.startsWith("https://example.invalid/") || fileUrl.startsWith("http://example.invalid/");
  const isB2Url =
    fileUrl.includes("backblazeb2.com") ||
    (Boolean(process.env.B2_BUCKET_NAME) && fileUrl.includes(String(process.env.B2_BUCKET_NAME)));

  // 1. Check and remove local copy (if local URL or present on disk under uploadDir)
  const localCandidates = new Set<string>();
  if (isExplicitLocalUrl) {
    const p = resolveSafeLocalPath(uploadDir, fileUrl.replace(/^\/uploads\//, ""));
    if (p) localCandidates.add(p);
  }
  if (fileKey && !fileKey.startsWith("http")) {
    const p = resolveSafeLocalPath(uploadDir, fileKey);
    if (p) localCandidates.add(p);
  }

  let deletedLocalAny = false;
  for (const absPath of localCandidates) {
    if (isExplicitLocalUrl || existsLocal(absPath)) {
      try {
        await unlinkLocal(absPath);
        deletedLocalAny = true;
      } catch (err: any) {
        if (err?.code === "ENOENT") {
          // Already absent on disk — safe for retry idempotency
          deletedLocalAny = true;
        } else {
          return {
            deleted: false,
            locations,
            error: `فشل حذف الملف من التخزين المحلي (${err?.code || err?.message || "IO_ERROR"})`,
          };
        }
      }
    }
  }
  if (deletedLocalAny) {
    locations.push("local");
  }

  // 2. Delete from Backblaze B2 when fileKey belongs to B2 object storage
  const shouldDeleteFromB2 =
    Boolean(fileKey) &&
    !fileKey.startsWith("http") &&
    !isExplicitLocalUrl &&
    !isExternalDemoUrl &&
    (isB2Url || Boolean(deps.deleteB2Object) || Boolean(process.env.B2_BUCKET_NAME && process.env.B2_ENDPOINT));

  if (shouldDeleteFromB2) {
    const b2Res = await deleteB2(fileKey);
    if (!b2Res.deleted) {
      return {
        deleted: false,
        locations,
        error: `فشل حذف الملف من التخزين السحابي Backblaze B2: ${b2Res.error || "خطأ غير معروف"}`,
      };
    }
    locations.push("b2");
  } else if (locations.length === 0) {
    locations.push("external-only");
  }

  return { deleted: true, locations };
}

/**
 * Permanently deletes an academic file:
 * 1) Deletes physical asset (B2 / local) FIRST.
 * 2) Aborts WITHOUT touching the DB if physical deletion fails (zero false success, retryable).
 * 3) Deletes DB row inside a transaction (cascading votes, comments, favorites, reviews, citations, aiJobs, collectionItems).
 */
export async function permanentlyDeleteAcademicFile(
  db: any,
  fileId: number,
  deps: PhysicalDeleteDeps = {}
): Promise<{
  success: boolean;
  alreadyDeleted?: boolean;
  error?: string;
  fileName?: string;
}> {
  const rows = await db
    .select()
    .from(academicFiles)
    .where(eq(academicFiles.id, fileId))
    .limit(1);
  const file = rows[0];
  if (!file) {
    return { success: true, alreadyDeleted: true };
  }

  const physical = await deletePhysicalFileAsset(file, deps);
  if (!physical.deleted) {
    return {
      success: false,
      fileName: file.fileName,
      error:
        physical.error ||
        "تعذّر حذف النسخة الفعلية من التخزين، لم يُحذف السجل لتجنب بقاء ملف يتيم.",
    };
  }

  await db.transaction(async (tx: any) => {
    await tx.delete(academicFiles).where(eq(academicFiles.id, fileId));
  });

  serverCache.clear();
  return { success: true, fileName: file.fileName };
}
