import mysql from "mysql2/promise";

/**
 * Read-only audit script to inspect existing student records whose `studentID`
 * does NOT match the strict 8-digit policy (`^\d{8}$`).
 * Does NOT modify or delete any rows.
 *
 * Usage:
 *   node --env-file=.env scripts/audit-student-ids.mjs
 */

async function main() {
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (!dbUrl) {
    throw new Error("DATABASE_URL is required in .env");
  }
  const u = new URL(dbUrl);
  console.log(`[AuditStudentIDs] Connecting (read-only) to host: ${u.hostname}:${u.port || "3306"}`);

  const cleanUri = dbUrl.replace(/[?&]ssl-mode=[^&]+/g, "").replace(/[?&]ssl=[^&]+/g, "");
  const isLocal = cleanUri.includes("127.0.0.1") || cleanUri.includes("localhost");

  const conn = await mysql.createConnection({
    uri: cleanUri,
    charset: "utf8mb4",
    ssl: isLocal ? undefined : { minVersion: "TLSv1.2", rejectUnauthorized: true },
  });

  const [rows] = await conn.query(
    `SELECT id, role, studentID, teacherUsername, registrationStatus, createdAt
     FROM students
     WHERE deletedAt IS NULL
     ORDER BY id ASC`
  );

  const studentRows = rows.filter((r) => r.role === "student");
  const invalidStudents = studentRows.filter((r) => !/^\d{8}$/.test(String(r.studentID || "")));
  const legacyProfessorsWithoutUsername = rows.filter(
    (r) => r.role === "professor" && !r.teacherUsername
  );

  console.log(`[AuditStudentIDs] Total active accounts: ${rows.length}`);
  console.log(`[AuditStudentIDs] Active students: ${studentRows.length} | Non-8-digit students: ${invalidStudents.length}`);
  for (const s of invalidStudents) {
    const val = String(s.studentID || "");
    console.log(
      `  - student dbId=${s.id} | length=${val.length} | status=${s.registrationStatus} | createdAt=${s.createdAt}`
    );
  }

  console.log(
    `[AuditStudentIDs] Legacy professors missing teacherUsername: ${legacyProfessorsWithoutUsername.length}`
  );
  for (const p of legacyProfessorsWithoutUsername) {
    console.log(
      `  - professor dbId=${p.id} | legacyStudentID=${p.studentID ? "present" : "null"} | status=${p.registrationStatus}`
    );
  }

  await conn.end();
}

main().catch((err) => {
  console.error("[AuditStudentIDs] Failed:", err.code || err.message);
  process.exit(1);
});
