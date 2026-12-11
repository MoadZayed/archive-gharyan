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
export const MAX_CONCURRENT_STREAM_INSPECTIONS = 4; // Cap simultaneous streaming hash/header inspections

let activeOfficeInspections = 0;
const officeInspectionWaiters: Array<() => void> = [];

let activeStreamInspections = 0;
const streamInspectionWaiters: Array<() => void> = [];

export async function withStreamInspectionSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeStreamInspections >= MAX_CONCURRENT_STREAM_INSPECTIONS) {
    await new Promise<void>((resolve) => streamInspectionWaiters.push(resolve));
  }
  activeStreamInspections += 1;
  try {
    return await task();
  } finally {
    activeStreamInspections -= 1;
    const next = streamInspectionWaiters.shift();
    if (next) next();
  }
}

/**
 * Concurrency semaphore for full-file upload inspection and hashing.
 * Allows at most 2 full-object buffers at once; additional callers wait in FIFO order.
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

export async function storageGet(key: string, expiresIn = 3600) {
  const safeTtl = Math.max(60, Math.min(86400, Math.floor(expiresIn)));
  const url = await getSignedUrl(s3, new GetObjectCommand({
    Bucket: process.env.B2_BUCKET_NAME,
    Key: key,
  }), { expiresIn: safeTtl });
  return { key, url };
}

export async function storageDeleteStrict(
  key: string
): Promise<{ deleted: boolean; alreadyMissing?: boolean; error?: string }> {
  if (!process.env.B2_BUCKET_NAME || !process.env.B2_ENDPOINT) {
    return { deleted: false, error: "إعدادات تخزين Backblaze B2 غير مكتملة على الخادم" };
  }
  try {
    await s3.send(new DeleteObjectCommand({
      Bucket: process.env.B2_BUCKET_NAME,
      Key: key,
    }));
    console.log(`🗑️ [Storage] Permanently deleted file from B2: ${key}`);
    return { deleted: true };
  } catch (error: any) {
    const code = error?.name || error?.Code || "";
    const status = error?.$metadata?.httpStatusCode;
    if (code === "NoSuchKey" || code === "NotFound" || status === 404) {
      return { deleted: true, alreadyMissing: true };
    }
    const msg = error?.message || String(error);
    console.error(`❌ [Storage Delete Error] for ${key}:`, msg);
    return { deleted: false, error: msg };
  }
}

export async function storageDelete(key: string): Promise<boolean> {
  const res = await storageDeleteStrict(key);
  return res.deleted;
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

/**
 * Consumes a byte stream incrementally to compute SHA-256 and capture only the leading header bytes
 * (`headerBytes`, default 4100) for magic-byte verification — avoiding full-file RAM buffering
 * for PDFs and images up to 50MB. Immediately aborts if `totalBytes` exceeds `maxBytes`.
 */
export async function consumeStreamForHashAndHeader(
  body: any,
  maxBytes: number = MAX_UPLOAD_SIZE_BYTES,
  headerBytes: number = 4100
): Promise<{ firstBytes: Buffer; sha256Hex: string; totalBytes: number }> {
  if (!body) {
    return {
      firstBytes: Buffer.alloc(0),
      sha256Hex: crypto.createHash("sha256").digest("hex"),
      totalBytes: 0,
    };
  }

  const hash = crypto.createHash("sha256");
  const headerChunks: Buffer[] = [];
  let collectedHeader = 0;
  let totalBytes = 0;

  const processChunk = (rawChunk: Uint8Array | Buffer) => {
    const buf = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk.buffer, rawChunk.byteOffset, rawChunk.byteLength);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      const err: any = new Error(`Stream exceeded maximum allowed size (${maxBytes} bytes)`);
      err.code = "FILE_SIZE_EXCEEDED";
      throw err;
    }
    hash.update(buf);
    if (collectedHeader < headerBytes) {
      const needed = headerBytes - collectedHeader;
      const slice = buf.length <= needed ? buf : buf.subarray(0, needed);
      headerChunks.push(Buffer.from(slice));
      collectedHeader += slice.length;
    }
  };

  try {
    if (typeof body[Symbol.asyncIterator] === "function") {
      for await (const chunk of body as AsyncIterable<Uint8Array | Buffer>) {
        processChunk(chunk);
      }
    } else if (typeof body.transformToWebStream === "function" || typeof body.getReader === "function") {
      const webStream = typeof body.transformToWebStream === "function" ? body.transformToWebStream() : body;
      const reader = webStream.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) processChunk(value);
        }
      } finally {
        try { await reader.cancel(); } catch {}
      }
    } else if (typeof body.transformToByteArray === "function") {
      const bytes = await body.transformToByteArray();
      processChunk(bytes);
    } else {
      throw new Error("Unsupported S3 response body stream type");
    }
  } catch (err) {
    if (typeof body?.destroy === "function") {
      try { body.destroy(); } catch {}
    }
    throw err;
  }

  return {
    firstBytes: headerChunks.length === 1 ? headerChunks[0] : Buffer.concat(headerChunks, collectedHeader),
    sha256Hex: hash.digest("hex"),
    totalBytes,
  };
}

/**
 * Streams an S3/B2 object to compute SHA-256 and inspect leading magic bytes without loading the full object into memory.
 */
export async function storageInspectObjectStream(
  key: string,
  maxBytes: number = MAX_UPLOAD_SIZE_BYTES,
  timeoutMs: number = 60_000
): Promise<{ firstBytes: Buffer; sha256Hex: string; totalBytes: number }> {
  return withStreamInspectionSlot(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();
    try {
      const response = await s3.send(
        new GetObjectCommand({
          Bucket: process.env.B2_BUCKET_NAME,
          Key: key,
        }),
        { abortSignal: controller.signal }
      );
      return await consumeStreamForHashAndHeader(response.Body, maxBytes, 4100);
    } finally {
      clearTimeout(timer);
    }
  });
}

export async function storageGetSignedUrl(key: string, expiresIn = 3600): Promise<string> {
  const { url } = await storageGet(key, expiresIn);
  return url;
}

export async function storageGetSignedPutUrl(
  key: string,
  mimeType: string,
  fileSize: number | undefined,
  expectedSha256: string,
  _expiresIn = 600
): Promise<{ url: string; finalKey: string; checksumSha256: string }> {
  if (!(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(mimeType)) {
    throw new Error("Unsupported MIME type for presigned URL");
  }
  if (!expectedSha256 || !/^[a-f0-9]{64}$/i.test(expectedSha256)) {
    throw new Error("A valid SHA-256 checksum is required for presigned uploads");
  }
  const maxAllowed = isOfficeUpload(mimeType, key) ? MAX_OFFICE_FILE_SIZE_BYTES : MAX_UPLOAD_SIZE_BYTES;
  if (fileSize !== undefined && (fileSize <= 0 || fileSize > maxAllowed)) {
    throw new Error("File size exceeds maximum allowed limit");
  }
  const checksumSha256 = Buffer.from(expectedSha256, "hex").toString("base64");
  const finalKey = appendHashSuffix(normalizeKey(key));
  const command = new PutObjectCommand({
    Bucket: process.env.B2_BUCKET_NAME,
    Key: finalKey,
    ContentType: mimeType,
    ChecksumSHA256: checksumSha256,
    ...(fileSize !== undefined ? { ContentLength: fileSize } : {}),
  });
  const url = await getSignedUrl(s3, command, {
    expiresIn: _expiresIn,
    signableHeaders:
      fileSize !== undefined
        ? new Set(["content-type", "content-length", "x-amz-checksum-sha256"])
        : new Set(["content-type", "x-amz-checksum-sha256"]),
    unhoistableHeaders: new Set(["x-amz-checksum-sha256"]),
  });

  return { url, finalKey, checksumSha256 };
}
