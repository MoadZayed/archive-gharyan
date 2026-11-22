import { JWT } from "google-auth-library";
import zlib from "node:zlib";

export interface SafeStudentExportRow {
  id: number;
  fullName: string;
  studentID: string;
  email: string;
  major: string;
  createdAt: string;
}

/**
 * Extracts only the 6 permitted columns (id, الاسم, رقم القيد, الإيميل, التخصص, التاريخ).
 * Explicitly excludes passwordHash, securityAnswerHash, resetToken, and any tokens.
 */
export function toSafeStudentExportRow(student: {
  id: number;
  fullName: string;
  studentID: string | null;
  email: string | null;
  role?: string | null;
  enrolledCourses?: string | null;
  professorSubjects?: string | null;
  createdAt?: Date | string | null;
}): SafeStudentExportRow {
  let major = student.role === "professor" ? "عضو هيئة تدريس" : "تقنية المعلومات";
  if (student.enrolledCourses) {
    try {
      const parsed = JSON.parse(student.enrolledCourses);
      if (Array.isArray(parsed) && parsed.length > 0) {
        major = `تقنية المعلومات (${parsed.slice(0, 3).join("، ")})`;
      }
    } catch {
      // keep default major
    }
  }
  const createdIso =
    student.createdAt instanceof Date
      ? student.createdAt.toISOString()
      : typeof student.createdAt === "string"
        ? student.createdAt
        : new Date().toISOString();

  return {
    id: student.id,
    fullName: student.fullName || "",
    studentID: student.studentID || "",
    email: student.email || "",
    major,
    createdAt: createdIso,
  };
}

const FORMULA_DANGEROUS_START_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CSV/XLSX/Google Sheets DDE & formula execution).
 * Any cell beginning with `=`, `+`, `-`, `@`, TAB (`\t`), or CR (`\r`) is prefixed with a single quote (`'`).
 */
export function neutralizeSpreadsheetCell(value: unknown): string {
  const str = String(value ?? "");
  if (str.length === 0) return "";
  if (FORMULA_DANGEROUS_START_RE.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Appends a single newly-registered student row to a private Google Sheet
 * via Google Sheets API v4 (spreadsheets.values.append) using a Service Account.
 * Uses `valueInputOption=RAW` AND neutralizes dangerous formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).
 * Runs in the background inside try/catch; failures never interrupt registration.
 */
export async function appendStudentToGoogleSheet(
  row: SafeStudentExportRow,
  options?: {
    accessTokenOverride?: string;
    fetchImpl?: typeof fetch;
  }
): Promise<boolean> {
  try {
    const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
    const rawPrivateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
    const spreadsheetId = process.env.GOOGLE_SHEET_ID?.trim();
    const range = process.env.GOOGLE_SHEET_RANGE?.trim() || "Sheet1!A:F";

    if (!spreadsheetId || (!options?.accessTokenOverride && (!clientEmail || !rawPrivateKey))) {
      console.warn("⚠️ [GoogleSheet] Service account env vars not configured; skipping sheet sync.");
      return false;
    }

    let accessToken = options?.accessTokenOverride;
    if (!accessToken) {
      const privateKey = rawPrivateKey!.replace(/\\n/g, "\n");
      const auth = new JWT({
        email: clientEmail,
        key: privateKey,
        scopes: ["https://www.googleapis.com/auth/spreadsheets"],
      });

      const tokenRes = await auth.getAccessToken();
      accessToken = typeof tokenRes === "string" ? tokenRes : tokenRes?.token ?? undefined;
      if (!accessToken) {
        throw new Error("Could not obtain Google Service Account access token");
      }
    }

    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW`;

    const values = [[
      row.id,
      neutralizeSpreadsheetCell(row.fullName),
      neutralizeSpreadsheetCell(row.studentID),
      neutralizeSpreadsheetCell(row.email),
      neutralizeSpreadsheetCell(row.major),
      neutralizeSpreadsheetCell(row.createdAt),
    ]];

    const fetchFn = options?.fetchImpl ?? globalThis.fetch;
    const resp = await fetchFn(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        majorDimension: "ROWS",
        values,
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Google Sheets API HTTP ${resp.status}: ${errText.slice(0, 200)}`);
    }
    return true;
  } catch (err: any) {
    console.error("⚠️ [GoogleSheet] Background sync failed (registration unaffected):", err?.message || err);
    return false;
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZipArchive(entries: { name: string; data: Buffer }[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const uncompressed = entry.data;
    const compressed = zlib.deflateRawSync(uncompressed);
    const crc = crc32(uncompressed);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

/**
 * Builds a valid OpenXML (.xlsx) buffer containing ONLY the 6 columns:
 * (id، الاسم، رقم القيد، الإيميل، التخصص، التاريخ)
 */
export function buildStudentsXlsxBuffer(rows: SafeStudentExportRow[]): Buffer {
  const headers = ["id", "الاسم", "رقم القيد", "الإيميل", "التخصص", "التاريخ"];
  const colLetters = ["A", "B", "C", "D", "E", "F"];

  const xmlRows: string[] = [];

  // Header row (Row 1)
  const headerCells = headers
    .map((h, idx) => `<c r="${colLetters[idx]}1" t="inlineStr"><is><t>${escapeXml(h)}</t></is></c>`)
    .join("");
  xmlRows.push(`<row r="1">${headerCells}</row>`);

  // Data rows (every text cell uses explicit inlineStr type + formula-prefix neutralization)
  rows.forEach((r, rowIdx) => {
    const rNum = rowIdx + 2;
    const cells = [
      `<c r="A${rNum}" t="n"><v>${Number(r.id) || 0}</v></c>`,
      `<c r="B${rNum}" t="inlineStr"><is><t>${escapeXml(neutralizeSpreadsheetCell(r.fullName))}</t></is></c>`,
      `<c r="C${rNum}" t="inlineStr"><is><t>${escapeXml(neutralizeSpreadsheetCell(r.studentID))}</t></is></c>`,
      `<c r="D${rNum}" t="inlineStr"><is><t>${escapeXml(neutralizeSpreadsheetCell(r.email))}</t></is></c>`,
      `<c r="E${rNum}" t="inlineStr"><is><t>${escapeXml(neutralizeSpreadsheetCell(r.major))}</t></is></c>`,
      `<c r="F${rNum}" t="inlineStr"><is><t>${escapeXml(neutralizeSpreadsheetCell(r.createdAt))}</t></is></c>`,
    ].join("");
    xmlRows.push(`<row r="${rNum}">${cells}</row>`);
  });

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews>
  <sheetData>${xmlRows.join("")}</sheetData>
</worksheet>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Students" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  return createZipArchive([
    { name: "[Content_Types].xml", data: Buffer.from(contentTypesXml, "utf8") },
    { name: "_rels/.rels", data: Buffer.from(relsXml, "utf8") },
    { name: "xl/workbook.xml", data: Buffer.from(workbookXml, "utf8") },
    { name: "xl/_rels/workbook.xml.rels", data: Buffer.from(workbookRelsXml, "utf8") },
    { name: "xl/worksheets/sheet1.xml", data: Buffer.from(sheetXml, "utf8") },
  ]);
}
