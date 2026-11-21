import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { fileTypeFromBuffer } from "file-type";
import crypto from "crypto";

export const OFFICE_OPENXML_MIME_TYPES = new Set<string>([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // docx
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",       // xlsx
  "application/vnd.openxmlformats-officedocument.presentationml.presentation", // pptx
]);

export const ALLOWED_UPLOAD_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024; // 50MB general limit
export const MAX_OFFICE_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15MB strict limit for full-file Office inspection
export const MAX_CONCURRENT_OFFICE_INSPECTIONS = 2; // Cap simultaneous full Office buffer reads to protect RAM

let activeOfficeInspections = 0;
const officeInspectionWaiters: Array<() => void> = [];

/**
 * Concurrency semaphore for full-file Office inspections (docx/xlsx/pptx):
 * Allows at most 2 concurrent full-buffer reads/inspections; additional callers wait in FIFO queue.
 */
export async function withOfficeInspectionSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeOfficeInspections >= MAX_CONCURRENT_OFFICE_INSPECTIONS) {
    await new Promise<void>((resolve) => officeInspectionWaiters.push(resolve));
  }
  activeOfficeInspections += 1;
  try {
    return await task();
  } finally {
    activeOfficeInspections -= 1;
    const next = officeInspectionWaiters.shift();
    if (next) next();
  }
}

export function getOfficeInspectionStats() {
  return {
    active: activeOfficeInspections,
    queued: officeInspectionWaiters.length,
    maxConcurrent: MAX_CONCURRENT_OFFICE_INSPECTIONS,
  };
}

const s3 = new S3Client({
  endpoint: process.env.B2_ENDPOINT!,
  region: process.env.B2_REGION!,
  credentials: {
    accessKeyId: process.env.B2_APPLICATION_KEY_ID!,
    secretAccessKey: process.env.B2_APPLICATION_KEY!,
  },
});

export const s3Client = s3;

function normalizeKey(relKey: string): string {
  return relKey.replace(/^\/+/, "").replace(/\\/g, "/");
}

function appendHashSuffix(relKey: string): string {
  const hash = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const lastDot = relKey.lastIndexOf(".");
  if (lastDot === -1) return `${relKey}_${hash}`;
  return `${relKey.slice(0, lastDot)}_${hash}${relKey.slice(lastDot)}`;
}

export function isOfficeUpload(mimeType: string, fileName?: string): boolean {
  if (OFFICE_OPENXML_MIME_TYPES.has(mimeType)) return true;
  if (fileName && /\.(docx|xlsx|pptx)$/i.test(fileName)) return true;
  return false;
}

export async function storagePut(key: string, body: Buffer, mime: string) {
  const finalKey = appendHashSuffix(normalizeKey(key));
  await s3.send(new PutObjectCommand({
    Bucket: process.env.B2_BUCKET_NAME,
    Key: finalKey,
    Body: body,
    ContentType: mime,
  }));
  return {
    key: finalKey,
    url: `https://${process.env.B2_BUCKET_NAME}.s3.${process.env.B2_REGION}.backblazeb2.com/${finalKey}`
  };
}

export async function storageGet(key: string) {
  const url = await getSignedUrl(s3, new GetObjectCommand({
    Bucket: process.env.B2_BUCKET_NAME,
    Key: key,
  }), { expiresIn: 3600 });
  return { key, url };
}

export async function storageDelete(key: string): Promise<boolean> {
  try {
    await s3.send(new DeleteObjectCommand({
      Bucket: process.env.B2_BUCKET_NAME,
      Key: key,
    }));
    console.log(`🗑️ [Storage] Permanently deleted file from B2: ${key}`);
    return true;
  } catch (error) {
    console.error(`❌ [Storage Delete Error] for ${key}:`, error);
    return false;
  }
}

export async function storageHeadObject(key: string) {
  try {
    const response = await s3.send(new HeadObjectCommand({
      Bucket: process.env.B2_BUCKET_NAME,
      Key: key,
    }));
    return {
      exists: true,
      contentLength: response.ContentLength,
      contentType: response.ContentType,
    };
  } catch (error: any) {
    if (error.name === "NotFound" || error.$metadata?.httpStatusCode === 404) {
      return { exists: false };
    }
    throw error;
  }
}

export async function storageGetFirstBytes(key: string, numBytes = 4100): Promise<Buffer> {
  const response = await s3.send(new GetObjectCommand({
    Bucket: process.env.B2_BUCKET_NAME,
    Key: key,
    Range: `bytes=0-${numBytes - 1}`,
  }));
  if (!response.Body) {
    return Buffer.alloc(0);
  }
  const byteArray = await response.Body.transformToByteArray();
  return Buffer.from(byteArray);
}

export async function storageGetFullObject(key: string): Promise<Buffer> {
  const response = await s3.send(new GetObjectCommand({
    Bucket: process.env.B2_BUCKET_NAME,
    Key: key,
  }));
  if (!response.Body) {
    return Buffer.alloc(0);
  }
  const byteArray = await response.Body.transformToByteArray();
  return Buffer.from(byteArray);
}

/**
 * Validates file binary type strictly using `file-type` (v22 ESM `fileTypeFromBuffer`).
 * - For Office OpenXML files (docx/xlsx/pptx), the caller passes the FULL file buffer (must be < 15MB)
 *   so `fileTypeFromBuffer` can inspect the internal OpenXML ZIP entries and reject plain .zip archives.
 * - For other allowed types (pdf, jpeg, png, webp), the first 4100 bytes are sufficient.
 */
export async function verifyMagicBytes(
  buf: Buffer,
  declaredMimeType: string
): Promise<{ valid: boolean; detectedMime?: string; detectedExt?: string }> {
  if (!buf || buf.length === 0) {
    return { valid: false };
  }
  if (!(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(declaredMimeType)) {
    return { valid: false };
  }

  const detected = await fileTypeFromBuffer(buf);
  if (!detected) {
    return { valid: false };
  }

  return {
    valid: detected.mime === declaredMimeType,
    detectedMime: detected.mime,
    detectedExt: detected.ext,
  };
}

export async function storageGetSignedUrl(key: string, _expiresIn = 3600): Promise<string> {
  const { url } = await storageGet(key);
  return url;
}

export async function storageGetSignedPutUrl(
  key: string,
  mimeType: string,
  fileSize?: number,
  _expiresIn = 600
): Promise<{ url: string; finalKey: string }> {
  if (!(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(mimeType)) {
    throw new Error("Unsupported MIME type for presigned URL");
  }
  const maxAllowed = isOfficeUpload(mimeType, key) ? MAX_OFFICE_FILE_SIZE_BYTES : MAX_UPLOAD_SIZE_BYTES;
  if (fileSize !== undefined && (fileSize <= 0 || fileSize > maxAllowed)) {
    throw new Error("File size exceeds maximum allowed limit");
  }
  const finalKey = appendHashSuffix(normalizeKey(key));
  const command = new PutObjectCommand({
    Bucket: process.env.B2_BUCKET_NAME,
    Key: finalKey,
    ContentType: mimeType,
    ...(fileSize !== undefined ? { ContentLength: fileSize } : {}),
  });
  const url = await getSignedUrl(s3, command, {
    expiresIn: _expiresIn,
    signableHeaders: fileSize !== undefined ? new Set(["content-type", "content-length"]) : new Set(["content-type"]),
  });

  return { url, finalKey };
}
