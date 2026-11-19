import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { fileTypeFromBuffer } from "file-type";
import crypto from "crypto";

export const ALLOWED_UPLOAD_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024; // 50MB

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

/**
 * Validates that the actual magic bytes at the beginning of a file match the declared MIME type.
 * Rejects executables (e.g. MZ / ELF) even if renamed to .pdf/.docx.
 */
export async function verifyMagicBytes(buf: Buffer, declaredMimeType: string): Promise<boolean> {
  if (!buf || buf.length < 4) return false;
  if (!(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(declaredMimeType)) {
    return false;
  }

  // Reject Windows PE/DOS executables ("MZ") and ELF binaries immediately
  if ((buf[0] === 0x4d && buf[1] === 0x5a) || (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46)) {
    return false;
  }

  // Legacy MS Word (.doc) OLE2 Compound Document header: D0 CF 11 E0 A1 B1 1A E1
  if (declaredMimeType === "application/msword") {
    return (
      buf.length >= 8 &&
      buf[0] === 0xd0 &&
      buf[1] === 0xcf &&
      buf[2] === 0x11 &&
      buf[3] === 0xe0
    );
  }

  // PDF magic bytes: "%PDF-"
  if (declaredMimeType === "application/pdf") {
    return buf.subarray(0, 5).toString("ascii") === "%PDF-";
  }

  // DOCX is a ZIP container starting with PK\x03\x04
  if (declaredMimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    if (buf[0] !== 0x50 || buf[1] !== 0x4b || buf[2] !== 0x03 || buf[3] !== 0x04) {
      return false;
    }
    const detected = await fileTypeFromBuffer(buf);
    if (!detected) return true; // Small 4KB slice of a valid ZIP/DOCX container
    return (
      detected.mime === declaredMimeType ||
      detected.mime === "application/zip" ||
      detected.mime === "application/x-cfb"
    );
  }

  const detected = await fileTypeFromBuffer(buf);
  if (!detected) return false;
  return detected.mime === declaredMimeType;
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
  if (fileSize !== undefined && (fileSize <= 0 || fileSize > MAX_UPLOAD_SIZE_BYTES)) {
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
