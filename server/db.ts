import { gt, eq, or, and, sql, desc, lt, isNull, isNotNull, like, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import * as schema from "../drizzle/schema";
import {
  InsertUser, users,
  colleges, DEFAULT_COLLEGE_ID, DEFAULT_COLLEGE_SEED,
  students, academicFiles, InsertAcademicFile,
  comments, InsertComment, fileVotes, fileReports,
  Student, InsertStudent,
  favorites, notifications, InsertNotification,
  adminAuthState, appSettings, takedownRequests, auditLog, professorSubjects, fileDownloads,
  fileViews, fileReviews, userCourses, studentCourses
} from "../drizzle/schema";
import {
  doesFileMatchSubject,
  MAX_STUDENT_SELECTED_COURSES,
  resolveSubjectMetadata,
  type ResolvedSubjectInfo,
} from "../shared/libraryCatalog";
import { formatProfessorBadgeLabel } from "../shared/professorPortal";
import {
  computeTrustedUploaderTransition,
  DEFAULT_TRUSTED_UPLOADER_THRESHOLD,
  formatReportReasonSummary,
  type ReportReasonCategory,
} from "../shared/moderationPolicy";
import { ENV } from './_core/env';
import mysql from "mysql2/promise";
import { serverCache } from "./cache";

// -------------------- Pool & Schema Initialization --------------------
let _db: ReturnType<typeof drizzle<typeof schema>> | null = null;
let _pool: mysql.Pool | null = null;
let _initialized = false;

const SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS colleges (
    id INT AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(64) NOT NULL UNIQUE,
    code VARCHAR(32) NOT NULL UNIQUE,
    nameAr VARCHAR(255) NOT NULL,
    nameEn VARCHAR(255) NULL,
    isActive BOOLEAN DEFAULT TRUE NOT NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP NOT NULL
  )`,
  `INSERT IGNORE INTO colleges (id, slug, code, nameAr, nameEn, isActive) VALUES (1, 'it-gharyan', 'IT-GHARYAN', 'كلية تقنية المعلومات - غريان', 'Faculty of Information Technology - Gharyan', TRUE)`,
  `CREATE TABLE IF NOT EXISTS students (
    id INT AUTO_INCREMENT PRIMARY KEY,
    studentID VARCHAR(50) UNIQUE,
    googleId VARCHAR(255) UNIQUE,
    passwordHash VARCHAR(255),
    fullName VARCHAR(255) NOT NULL,
    role ENUM('student', 'professor', 'admin') DEFAULT 'student' NOT NULL,
    email VARCHAR(320),
    avatarUrl TEXT,
    resetToken VARCHAR(255),
    resetTokenExpiry TIMESTAMP NULL,
    securityQuestion TEXT,
    securityAnswerHash VARCHAR(255),
    failedAttempts INT DEFAULT 0 NOT NULL,
    lockoutUntil TIMESTAMP NULL,
    enrolledCourses TEXT,
    coursesUpdatedAt TIMESTAMP NULL,
    lastInteractionAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    isAccountLocked BOOLEAN DEFAULT FALSE NOT NULL,
    deletedAt TIMESTAMP NULL,
    petals INT DEFAULT 0 NOT NULL,
    verificationStatus ENUM('PENDING', 'VERIFIED', 'REJECTED') DEFAULT 'PENDING' NOT NULL,
    onboardingCompleted BOOLEAN DEFAULT FALSE NOT NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS academicFiles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    fileName VARCHAR(255) NOT NULL,
    fileType VARCHAR(50) NOT NULL,
    subject VARCHAR(255) NOT NULL,
    courseCode VARCHAR(20),
    doctorName VARCHAR(255),
    year INT NOT NULL,
    description TEXT,
    uploadedByStudentID INT NOT NULL,
    fileKey VARCHAR(255) NOT NULL,
    fileUrl VARCHAR(512) NOT NULL,
    fileHash VARCHAR(64) UNIQUE,
    fileSize INT NOT NULL,
    lectureNumber INT,
    academicYear VARCHAR(20),
    mimeType VARCHAR(100) NOT NULL,
    views INT DEFAULT 0 NOT NULL,
    isApproved BOOLEAN DEFAULT FALSE NOT NULL,
    reportsCount INT DEFAULT 0 NOT NULL,
    deletedAt TIMESTAMP NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS fileVotes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    fileID INT NOT NULL,
    studentID INT NOT NULL,
    voteType INT NOT NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS comments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    text TEXT NOT NULL,
    fileID INT NOT NULL,
    studentID INT NOT NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS favorites (
    id INT AUTO_INCREMENT PRIMARY KEY,
    studentID INT NOT NULL,
    fileID INT NOT NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,
    userId INT NOT NULL,
    type ENUM('LIKE', 'SYSTEM') DEFAULT 'SYSTEM' NOT NULL,
    message TEXT NOT NULL,
    isRead BOOLEAN DEFAULT FALSE NOT NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS studentCourses (
    id INT AUTO_INCREMENT PRIMARY KEY,
    studentId VARCHAR(50) NOT NULL,
    courseId VARCHAR(255) NOT NULL,
    addedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    semester VARCHAR(20),
    academicYear VARCHAR(20),
    UNIQUE KEY student_course_idx (studentId, courseId)
  )`,
  `CREATE TABLE IF NOT EXISTS loginAttempts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(320) NOT NULL,
    ipAddress VARCHAR(45),
    attemptedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    wasSuccessful BOOLEAN NOT NULL
  )`,
  `ALTER TABLE students ADD COLUMN onboardingCompleted BOOLEAN DEFAULT FALSE NOT NULL`,
  `ALTER TABLE students MODIFY COLUMN role ENUM('student', 'professor', 'moderator', 'admin') DEFAULT 'student' NOT NULL`,
  `ALTER TABLE students ADD COLUMN moderatorPermissions TEXT`,
  `ALTER TABLE students ADD COLUMN registrationStatus ENUM('pending', 'approved', 'rejected', 'suspended') DEFAULT 'pending' NOT NULL`,
  `ALTER TABLE students ADD COLUMN isApproved BOOLEAN DEFAULT FALSE NOT NULL`,
  `ALTER TABLE students ADD COLUMN approvedAt TIMESTAMP NULL`,
  `ALTER TABLE students ADD COLUMN approvedBy INT NULL`,
  `ALTER TABLE students ADD COLUMN rejectionReason TEXT NULL`,
  `ALTER TABLE students ADD COLUMN lastLoginAt TIMESTAMP NULL`,
  `ALTER TABLE academicFiles ADD COLUMN status ENUM('uploading', 'processing', 'ready', 'failed', 'pending', 'approved', 'rejected', 'flagged') DEFAULT 'pending' NOT NULL`,
  `ALTER TABLE academicFiles ADD COLUMN approvedAt TIMESTAMP NULL`,
  `ALTER TABLE academicFiles ADD COLUMN approvedBy INT NULL`,
  `ALTER TABLE academicFiles ADD COLUMN rejectedAt TIMESTAMP NULL`,
  `ALTER TABLE academicFiles ADD COLUMN rejectedBy INT NULL`,
  `ALTER TABLE academicFiles ADD COLUMN rejectionReason TEXT NULL`,
  `ALTER TABLE academicFiles ADD COLUMN failReason TEXT NULL`,
  `CREATE TABLE IF NOT EXISTS announcements (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255),
    content TEXT NOT NULL,
    createdBy INT NOT NULL,
    isActive BOOLEAN DEFAULT TRUE NOT NULL,
    targetAudience ENUM('all', 'students', 'moderators') DEFAULT 'all' NOT NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
  )`,
  `ALTER TABLE academicFiles ADD COLUMN downloads INT DEFAULT 0 NOT NULL`,
  `ALTER TABLE academicFiles ADD COLUMN semester VARCHAR(50) NULL`,
  `ALTER TABLE academicFiles ADD COLUMN academicYear VARCHAR(20) NULL`,
  `CREATE TABLE IF NOT EXISTS aiJobs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    fileId INT NOT NULL,
    status ENUM('pending', 'processing', 'completed', 'failed') DEFAULT 'pending' NOT NULL,
    attempts INT DEFAULT 0 NOT NULL,
    errorReason TEXT,
    lockedAt TIMESTAMP NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP NOT NULL
  )`,
  `ALTER TABLE aiJobs ADD COLUMN lockedAt TIMESTAMP NULL`,
  `CREATE TABLE IF NOT EXISTS professorInviteCodes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(20) UNIQUE NOT NULL,
    status ENUM('active', 'used', 'revoked') DEFAULT 'active' NOT NULL,
    usedByStudentId INT,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    usedAt TIMESTAMP NULL
  )`,
  `CREATE TABLE IF NOT EXISTS adminAuthState (
    id INT AUTO_INCREMENT PRIMARY KEY,
    stateKey VARCHAR(128) NOT NULL UNIQUE,
    stateValue TEXT NOT NULL,
    updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP NOT NULL
  )`,
  `ALTER TABLE students ADD COLUMN teacherUsername VARCHAR(64) UNIQUE NULL`,
  `ALTER TABLE students ADD COLUMN mustChangePassword BOOLEAN DEFAULT FALSE NOT NULL`,
  `ALTER TABLE students ADD COLUMN termsAcceptedAt TIMESTAMP NULL`,
  `ALTER TABLE students ADD COLUMN termsVersion VARCHAR(20) NULL`,
  `ALTER TABLE students ADD COLUMN passwordChangedAt TIMESTAMP(3) NULL`,
  `ALTER TABLE students ADD COLUMN archivedStudentID VARCHAR(50) NULL`,
  `ALTER TABLE students ADD COLUMN archivedEmail VARCHAR(320) NULL`,
  `ALTER TABLE students ADD COLUMN archivedTeacherUsername VARCHAR(64) NULL`,
  `ALTER TABLE students ADD COLUMN archivedGoogleId VARCHAR(255) NULL`,
  `ALTER TABLE professorInviteCodes ADD COLUMN codeHash VARCHAR(64) UNIQUE NULL`,
  `ALTER TABLE professorInviteCodes ADD COLUMN codePrefix VARCHAR(24) NULL`,
  `ALTER TABLE professorInviteCodes ADD COLUMN expiresAt TIMESTAMP NULL`,
  `ALTER TABLE professorInviteCodes ADD COLUMN createdByAdmin VARCHAR(64) NULL`,
  `ALTER TABLE professorInviteCodes ADD COLUMN revokedAt TIMESTAMP NULL`,
  `ALTER TABLE students ADD COLUMN collegeId INT DEFAULT 1 NOT NULL`,
  `ALTER TABLE academicFiles ADD COLUMN collegeId INT DEFAULT 1 NOT NULL`,
  `ALTER TABLE userCourses ADD COLUMN collegeId INT DEFAULT 1 NOT NULL`,
  `ALTER TABLE studentCourses ADD COLUMN collegeId INT DEFAULT 1 NOT NULL`,
  `ALTER TABLE semesters ADD COLUMN collegeId INT DEFAULT 1 NOT NULL`,
  `ALTER TABLE announcements ADD COLUMN collegeId INT DEFAULT 1 NOT NULL`,
  `ALTER TABLE announcements ADD COLUMN tone ENUM('neutral', 'sage', 'sky', 'amber', 'rose') DEFAULT 'neutral' NOT NULL`,
  `ALTER TABLE announcements ADD COLUMN sticker VARCHAR(16) NULL`,
  `ALTER TABLE announcements ADD COLUMN imageKey VARCHAR(512) NULL`,
  `ALTER TABLE professorInviteCodes ADD COLUMN collegeId INT DEFAULT 1 NOT NULL`,
  `ALTER TABLE professorInviteCodes ADD COLUMN hiddenAt TIMESTAMP NULL`,
  `ALTER TABLE professorInviteCodes MODIFY COLUMN code VARCHAR(20) NULL`,
  `ALTER TABLE academicFiles ADD COLUMN deletedBy INT NULL`,
  `ALTER TABLE academicFiles ADD COLUMN deletedByRole ENUM('student', 'professor', 'moderator', 'admin') NULL`,
  `ALTER TABLE academicFiles ADD COLUMN deletionReason VARCHAR(500) NULL`,
  `CREATE TABLE IF NOT EXISTS fileReports (
    id INT AUTO_INCREMENT PRIMARY KEY,
    fileId INT NOT NULL,
    studentId INT NOT NULL,
    reason VARCHAR(500) NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE KEY file_student_report_uq (fileId, studentId),
    KEY file_reports_file_idx (fileId)
  )`,
  `CREATE INDEX idx_academic_files_search ON academicFiles(subject, year, fileType)`,
  `CREATE INDEX idx_ai_jobs_status ON aiJobs(status)`,
  `CREATE TABLE IF NOT EXISTS app_settings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    collegeId INT NOT NULL DEFAULT 1,
    currentAcademicYear VARCHAR(20) NOT NULL DEFAULT '2025-2026',
    currentTerm VARCHAR(50) NOT NULL DEFAULT 'Spring',
    allowCurrentTermExams BOOLEAN NOT NULL DEFAULT FALSE,
    updatedBy VARCHAR(64) NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP NOT NULL,
    UNIQUE KEY app_settings_college_uq (collegeId)
  )`,
  `INSERT IGNORE INTO app_settings (collegeId, currentAcademicYear, currentTerm, allowCurrentTermExams) VALUES (1, '2025-2026', 'Spring', FALSE)`,
  `CREATE TABLE IF NOT EXISTS takedown_requests (
    id INT AUTO_INCREMENT PRIMARY KEY,
    collegeId INT NOT NULL DEFAULT 1,
    requesterName VARCHAR(150) NOT NULL,
    requesterRole ENUM('professor', 'administration', 'rights_holder', 'student', 'other') NOT NULL,
    targetReference VARCHAR(500) NOT NULL,
    fileId INT NULL,
    reason TEXT NOT NULL,
    contactInfo VARCHAR(255) NOT NULL,
    status ENUM('new', 'in_progress', 'resolved') NOT NULL DEFAULT 'new',
    adminNotes VARCHAR(1000) NULL,
    resolvedBy VARCHAR(64) NULL,
    resolvedAt TIMESTAMP NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP NOT NULL,
    KEY takedown_college_status_created_idx (collegeId, status, createdAt),
    KEY takedown_file_id_idx (fileId)
  )`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    collegeId INT NOT NULL DEFAULT 1,
    actorId INT NULL,
    action VARCHAR(80) NOT NULL,
    entityType VARCHAR(50) NOT NULL,
    entityId VARCHAR(64) NOT NULL,
    meta TEXT NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    KEY audit_college_created_idx (collegeId, createdAt),
    KEY audit_action_entity_idx (action, entityType)
  )`,
  `ALTER TABLE students ADD COLUMN consecutiveApprovedUploads INT NOT NULL DEFAULT 0`,
  `ALTER TABLE students ADD COLUMN isTrustedUploader BOOLEAN NOT NULL DEFAULT FALSE`,
  `ALTER TABLE app_settings ADD COLUMN trustedUploaderThreshold INT NOT NULL DEFAULT 5`,
  `ALTER TABLE app_settings ADD COLUMN supportContact VARCHAR(500) NULL`,
  `ALTER TABLE fileReports ADD COLUMN reasonCategory ENUM('wrong_subject', 'wrong_year', 'unreadable', 'duplicate', 'inappropriate', 'other') NOT NULL DEFAULT 'other'`,
  `ALTER TABLE fileReports ADD COLUMN details VARCHAR(500) NULL`,
  `ALTER TABLE academicFiles ADD COLUMN kind ENUM('file', 'video') NOT NULL DEFAULT 'file'`,
  `ALTER TABLE academicFiles ADD COLUMN youtubeId VARCHAR(16) NULL`,
  `ALTER TABLE academicFiles ADD COLUMN professorNote VARCHAR(500) NULL`,
  `ALTER TABLE academicFiles ADD COLUMN professorNoteVersion INT NOT NULL DEFAULT 0`,
  `ALTER TABLE academicFiles ADD COLUMN uploaderRole ENUM('student', 'professor', 'moderator', 'admin') NOT NULL DEFAULT 'student'`,
  `CREATE TABLE IF NOT EXISTS professor_subjects (
    id INT AUTO_INCREMENT PRIMARY KEY,
    collegeId INT NOT NULL DEFAULT 1,
    professorId INT NOT NULL,
    subjectId VARCHAR(255) NOT NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE KEY professor_subjects_uq (collegeId, professorId, subjectId),
    KEY professor_subjects_prof_idx (professorId)
  )`,
  `CREATE TABLE IF NOT EXISTS file_downloads (
    id INT AUTO_INCREMENT PRIMARY KEY,
    userId INT NOT NULL,
    fileId INT NOT NULL,
    firstAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    lastAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    seenNoteVersion INT NOT NULL DEFAULT 0,
    UNIQUE KEY file_downloads_user_file_uq (userId, fileId),
    KEY file_downloads_file_idx (fileId)
  )`,
  `ALTER TABLE students ADD COLUMN dataSaverEnabled BOOLEAN NOT NULL DEFAULT FALSE`,
  `CREATE TABLE IF NOT EXISTS file_views (
    id INT AUTO_INCREMENT PRIMARY KEY,
    collegeId INT NOT NULL DEFAULT 1,
    userId INT NOT NULL,
    fileId INT NOT NULL,
    firstOpenedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    lastOpenedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    openCount INT NOT NULL DEFAULT 1,
    UNIQUE KEY file_views_user_file_uq (userId, fileId),
    KEY file_views_user_last_idx (userId, lastOpenedAt)
  )`,
  `CREATE TABLE IF NOT EXISTS file_reviews (
    id INT AUTO_INCREMENT PRIMARY KEY,
    collegeId INT NOT NULL DEFAULT 1,
    userId INT NOT NULL,
    fileId INT NOT NULL,
    reviewedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE KEY file_reviews_user_file_uq (userId, fileId),
    KEY file_reviews_user_idx (userId)
  )`,
];

export function shouldRunLegacySchemaSql(): boolean {
  return process.env.NODE_ENV !== "production";
}

function isLocalDatabaseUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

export async function getDb() {
  if (!_db) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is missing from .env file");
    }
    try {
      const cleanUri = process.env.DATABASE_URL.replace(/[?&]ssl-mode=[^&]+/g, "").replace(/[?&]ssl=[^&]+/g, "");
      const isProd = process.env.NODE_ENV === "production";
      const useLocalNoSsl = !isProd && isLocalDatabaseUrl(cleanUri);

      _pool = mysql.createPool({
        uri: cleanUri,
        connectionLimit: 50,
        queueLimit: 0,
        waitForConnections: true,
        connectTimeout: 15000,
        enableKeepAlive: true,
        keepAliveInitialDelay: 10000,
        ...(useLocalNoSsl
          ? {}
          : {
              ssl: {
                minVersion: "TLSv1.2",
                rejectUnauthorized: true,
              },
            }),
        multipleStatements: false,
      });

      (_pool as any).on('error', (err: any) => {
        console.error('🚨 [DB Pool Error]:', err);
        if (err && err.code === 'PROTOCOL_CONNECTION_LOST') {
          console.log('🔄 [DB] Connection lost. Pool will handle reconnect.');
        } else {
          // Do not set _db to null silently. Let the queries fail and throw properly.
          // _db = null;
        }
      });

      _db = drizzle(_pool as any, { schema, mode: "default" });

      if (!_initialized && _pool) {
        if (!shouldRunLegacySchemaSql()) {
          console.log("ℹ️ [DB] Production mode: skipping legacy SCHEMA_SQL (schema is managed strictly via drizzle/schema.ts + drizzle-kit push).");
        } else {
          console.log("🛠️ [DB] Development mode: checking legacy SCHEMA_SQL compatibility...");
          for (const sql_stmt of SCHEMA_SQL) {
            try {
              await _pool.query(sql_stmt);
            } catch (err: any) {
              const code = err?.code || err?.cause?.code || "";
              if (["ENOTFOUND", "ECONNREFUSED", "ETIMEDOUT", "EAI_AGAIN"].includes(code)) {
                console.warn(`⚠️ [DB] Database host unreachable (${code}); skipping startup schema loop.`);
                break;
              }
              if (!err.message?.includes("already exists") && !err.message?.includes("Duplicate column name") && !err.message?.includes("Duplicate key name")) {
                console.error(`⚠️ [DB Schema Warning] Statement failed: ${sql_stmt.substring(0, 50)}...`, err.message);
              }
            }
          }
          console.log("✅ [DB] Schema Checked.");
        }
        _initialized = true;
      }
    } catch (error) {
      console.error("🚨 [DB Connection Error]:");
      throw error;
    }
  }
  return _db;
}

// -------------------- OAuth User Helpers --------------------
export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;

  try {
    const values: InsertUser = { openId: user.openId };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    textFields.forEach((field) => {
      if (user[field] !== undefined) {
        const normalized = user[field] ?? null;
        values[field] = normalized;
        updateSet[field] = normalized;
      }
    });

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }
    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
  } catch (error) {
    console.error("[Database] Failed to upsert user:");
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0] ?? undefined;
}

// -------------------- Colleges (Multi-College Foundation) --------------------
export async function ensureDefaultCollege() {
  const db = await getDb();
  if (!db) return null;
  try {
    await db
      .insert(colleges)
      .values({ ...DEFAULT_COLLEGE_SEED })
      .onDuplicateKeyUpdate({ set: { nameAr: DEFAULT_COLLEGE_SEED.nameAr } });
  } catch (err: any) {
    console.warn("⚠️ [Colleges] ensureDefaultCollege skipped:", err?.message || err);
  }
  return DEFAULT_COLLEGE_SEED;
}

export async function getActiveColleges() {
  const db = await getDb();
  if (!db) return [DEFAULT_COLLEGE_SEED];
  try {
    const rows = await db.select().from(colleges).where(eq(colleges.isActive, true));
    return rows.length > 0 ? rows : [DEFAULT_COLLEGE_SEED];
  } catch {
    return [DEFAULT_COLLEGE_SEED];
  }
}

// -------------------- Student Queries (enhanced) --------------------
export async function getStudentByEmail(email: string) {
  const db = await getDb();
  if (!db) throw new Error("Database connection unavailable");
  const result = await db.select().from(students)
    .where(and(eq(students.email, email), isNull(students.deletedAt)))
    .limit(1);
  return result[0] ?? undefined;
}

export async function getStudentByGoogleId(googleId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database connection unavailable");
  const result = await db.select().from(students)
    .where(and(eq(students.googleId, googleId), isNull(students.deletedAt)))
    .limit(1);
  return result[0] ?? undefined;
}

export async function getStudentByTeacherUsername(teacherUsername: string) {
  const db = await getDb();
  if (!db) throw new Error("Database connection unavailable");
  const normalized = teacherUsername.trim().toLowerCase();
  const result = await db
    .select()
    .from(students)
    .where(and(eq(students.teacherUsername, normalized), isNull(students.deletedAt)))
    .limit(1);
  return result[0] ?? undefined;
}

export async function getStudentByID(studentID: string, collegeId: number = DEFAULT_COLLEGE_ID) {
  const db = await getDb();
  if (!db) throw new Error("Database connection unavailable");
  const result = await db.select().from(students)
    .where(and(eq(students.studentID, studentID), eq(students.collegeId, collegeId), isNull(students.deletedAt)))
    .limit(1);
  if (result.length === 0) {
    return undefined;
  }
  return result[0];
}

export async function getStudentByDbId(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database connection unavailable");
  const result = await db.select().from(students)
    .where(and(eq(students.id, id), isNull(students.deletedAt)))
    .limit(1);
  return result[0] ?? undefined;
}

/** يحضر الطالب برمز الاستعادة مع فحص صلاحية الوقت */
export async function getStudentByResetToken(token: string) {
  const db = await getDb();
  if (!db) throw new Error("Database connection unavailable");
  const result = await db.select().from(students)
    .where(and(
      eq(students.resetToken, token),
      isNull(students.deletedAt),
      sql`${students.resetTokenExpiry} > NOW()`
    ))
    .limit(1);
  return result[0] ?? undefined;
}

export async function createAccount(values: InsertStudent) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db.insert(students).values(values as any);
}

export async function createStudent(
  studentID: string | null, passwordHash: string, fullName: string,
  securityQuestion?: string | null, securityAnswerHash?: string | null,
  role: "student" | "professor" | "admin" = "student",
  email?: string | null,
  extra?: Partial<InsertStudent>
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db.insert(students).values({
    studentID: studentID ?? null,
    passwordHash,
    fullName,
    email: email ?? null,
    securityQuestion: securityQuestion ?? null,
    securityAnswerHash: securityAnswerHash ?? null,
    role,
    ...extra,
  } as any);
}

export async function updateStudent(id: number, data: Partial<InsertStudent>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db.update(students).set(data).where(eq(students.id, id));
}

// -------------------- Academic Files --------------------
export async function createAcademicFile(data: InsertAcademicFile) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  if (data.uploadedByStudentID === -1) {
    const [systemUploader] = await db.select().from(students).where(eq(students.id, -1)).limit(1);
    if (!systemUploader || systemUploader.role !== "admin" || !systemUploader.isAccountLocked ||
        systemUploader.registrationStatus !== "suspended" || systemUploader.deletedAt ||
        systemUploader.collegeId !== DEFAULT_COLLEGE_ID || systemUploader.studentID ||
        systemUploader.teacherUsername || systemUploader.googleId || systemUploader.email ||
        systemUploader.passwordHash) {
      throw new Error("System uploader missing or unsafe. Apply and verify migration 0020.");
    }
  }
  return db.insert(academicFiles).values({
    ...data,
    collegeId: data.collegeId ?? DEFAULT_COLLEGE_ID,
    visibility: data.visibility ?? "public",
    reportsCount: 0,
    isApproved: data.isApproved ?? false,
  } as any);
}

export async function getAcademicFileById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(academicFiles).where(eq(academicFiles.id, id)).limit(1);
  return result[0] ?? undefined;
}

export async function getFileByHash(hash: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(academicFiles)
    .where(and(eq(academicFiles.fileHash, hash), isNull(academicFiles.deletedAt)))
    .limit(1);
  return result[0] ?? undefined;
}

/** استعلام القائمة الرئيسية مع فلترة وترقيم وعزل الخصوصية والكلية */
export async function getAllAcademicFiles(
  isAdmin = false,
  studentDbId?: number | string,
  limit = 20, offset = 0,
  filters?: {
    search?: string;
    fileType?: string;
    year?: number;
    subject?: string;
    doctorName?: string;
    subjects?: string[];
    collegeId?: number;
  }
) {
  const effectiveCollegeId = filters?.collegeId ?? (!isAdmin ? DEFAULT_COLLEGE_ID : undefined);
  const cacheKey = `files_${isAdmin}_${studentDbId}_${effectiveCollegeId ?? "all"}_${limit}_${offset}_${JSON.stringify(filters || {})}`;
  const cached = serverCache.get<any[]>(cacheKey);
  if (cached) return cached;

  const db = await getDb();
  if (!db) return [];

  const whereConditions: any[] = [isNull(academicFiles.deletedAt)];
  if (effectiveCollegeId !== undefined) {
    whereConditions.push(eq(academicFiles.collegeId, effectiveCollegeId));
  }
  if (!isAdmin) {
    whereConditions.push(lt(academicFiles.reportsCount, 11));
    // Privacy invariant: private files are NEVER returned to other users, even when isApproved=true.
    whereConditions.push(or(
      and(
        eq(academicFiles.isApproved, true),
        eq(academicFiles.status, "approved"),
        eq(academicFiles.visibility, "public")
      ),
      studentDbId != null ? eq(academicFiles.uploadedByStudentID, Number(studentDbId)) : sql`0=1`
    ));
  }

  if (filters) {
    if (filters.search) {
      const s = `%${filters.search}%`;
      whereConditions.push(or(
        like(academicFiles.fileName, s),
        like(academicFiles.description, s),
        like((academicFiles as any).abstract, s),
        like((academicFiles as any).keywords, s),
        like((academicFiles as any).extractedText, s),
        like(academicFiles.subject, s),
        like(academicFiles.courseCode, s),
        like(academicFiles.doctorName, s),
        like(students.fullName, s)
      ));
    }
    if (filters.fileType) whereConditions.push(eq(academicFiles.fileType, filters.fileType));
    if (filters.year) whereConditions.push(eq(academicFiles.year, filters.year));
    if (filters.subject) whereConditions.push(like(academicFiles.subject, `%${filters.subject}%`));
    if (filters.doctorName) whereConditions.push(like(academicFiles.doctorName, `%${filters.doctorName}%`));
    if (filters.subjects && filters.subjects.length > 0) {
      if (filters.subjects.includes("_NONE_")) {
        whereConditions.push(sql`0 = 1`);
      } else {
        const subjectConditions = filters.subjects.map((s) =>
          eq(sql`LOWER(TRIM(${academicFiles.subject}))`, s.trim().toLocaleLowerCase("ar"))
        );
        whereConditions.push(or(...subjectConditions));
      }
    }
  }

  const votesCount = db.select({
    fileID: fileVotes.fileID,
    totalVotes: sql<number>`SUM(${fileVotes.voteType})`.as('totalVotes')
  }).from(fileVotes).groupBy(fileVotes.fileID).as('v');

  const result = await db.select({
    id: academicFiles.id,
    collegeId: academicFiles.collegeId,
    fileName: academicFiles.fileName,
    title: academicFiles.title,
    fileType: academicFiles.fileType, subject: academicFiles.subject,
    courseCode: academicFiles.courseCode, year: academicFiles.year,
    semester: academicFiles.semester,
    academicYear: academicFiles.academicYear,
    description: academicFiles.description, doctorName: academicFiles.doctorName,
    uploadedByStudentID: academicFiles.uploadedByStudentID,
    uploadedBy: students.fullName,
    professorName: students.professorName,
    uploaderPetals: students.petals,
    source: academicFiles.source,
    uploaderRole: academicFiles.uploaderRole,
    kind: academicFiles.kind,
    youtubeId: academicFiles.youtubeId,
    professorNote: academicFiles.professorNote,
    professorNoteVersion: academicFiles.professorNoteVersion,
    fileSize: academicFiles.fileSize,
    fileUrl: academicFiles.fileUrl, mimeType: academicFiles.mimeType,
    views: academicFiles.views, downloads: academicFiles.downloads,
    isApproved: academicFiles.isApproved,
    status: academicFiles.status,
    visibility: academicFiles.visibility,
    rejectionReason: academicFiles.rejectionReason,
    reportsCount: academicFiles.reportsCount, createdAt: academicFiles.createdAt,
    votes: sql<number>`IFNULL(${votesCount.totalVotes}, 0)`.as('votes'),
  })
    .from(academicFiles)
    .leftJoin(votesCount, eq(academicFiles.id, votesCount.fileID))
    .leftJoin(students, eq(academicFiles.uploadedByStudentID, students.id))
    .where(and(...whereConditions))
    .orderBy(desc(academicFiles.createdAt))
    .limit(limit).offset(offset);

  serverCache.set(cacheKey, result, 30);
  return result;
}

export async function incrementFileViews(id: number) {
  const db = await getDb();
  if (!db) return;
  return db.update(academicFiles).set({ views: sql`${academicFiles.views} + 1` } as any).where(eq(academicFiles.id, id));
}

export async function getStudentFiles(studentID: number) {
  const db = await getDb();
  if (!db) return [];
  const votesCount = db.select({ fileID: fileVotes.fileID, totalVotes: sql<number>`SUM(${fileVotes.voteType})`.as("totalVotes") }).from(fileVotes).groupBy(fileVotes.fileID).as("v");
  
  return db.select({
    id: academicFiles.id,
    collegeId: academicFiles.collegeId,
    fileName: academicFiles.fileName,
    fileType: academicFiles.fileType, subject: academicFiles.subject,
    year: academicFiles.year, description: academicFiles.description,
    uploadedByStudentID: academicFiles.uploadedByStudentID,
    uploadedBy: students.fullName,
    uploaderPetals: students.petals,
    fileUrl: academicFiles.fileUrl, mimeType: academicFiles.mimeType,
    views: academicFiles.views, isApproved: academicFiles.isApproved,
    status: academicFiles.status,
    deletedAt: academicFiles.deletedAt,
    visibility: academicFiles.visibility,
    createdAt: academicFiles.createdAt,
    votes: sql<number>`IFNULL(${votesCount.totalVotes}, 0)`.as('votes'),
  })
    .from(academicFiles)
    .leftJoin(votesCount, eq(academicFiles.id, votesCount.fileID))
    .leftJoin(students, eq(academicFiles.uploadedByStudentID, students.id))
    .where(and(eq(academicFiles.uploadedByStudentID, studentID), isNull(academicFiles.deletedAt)))
    .orderBy(desc(academicFiles.createdAt));
}

export type SoftDeleteMetadata = {
  deletedBy?: number | null;
  deletedByRole?: "student" | "professor" | "moderator" | "admin";
  deletionReason?: string | null;
};

export async function deleteAcademicFile(id: number, meta?: SoftDeleteMetadata) { // soft delete
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const deletedByVal = meta?.deletedBy && meta.deletedBy > 0 ? meta.deletedBy : null;
  return db
    .update(academicFiles)
    .set({
      deletedAt: new Date(),
      deletedBy: deletedByVal,
      deletedByRole: meta?.deletedByRole ?? null,
      deletionReason: meta?.deletionReason ? meta.deletionReason.slice(0, 500) : null,
    } as any)
    .where(and(eq(academicFiles.id, id), isNull(academicFiles.deletedAt)));
}

export async function hardDeleteAcademicFile(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db.delete(academicFiles).where(eq(academicFiles.id, id));
}

export async function restoreAcademicFile(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db
    .update(academicFiles)
    .set({
      deletedAt: null,
      deletedBy: null,
      deletedByRole: null,
      deletionReason: null,
    } as any)
    .where(eq(academicFiles.id, id));
}

export async function updateAcademicFile(id: number, data: Partial<InsertAcademicFile>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db.update(academicFiles).set(data).where(eq(academicFiles.id, id));
}

export async function approveAcademicFile(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const [file] = await db.select().from(academicFiles).where(eq(academicFiles.id, id)).limit(1);
  if (!file || file.deletedAt) throw new Error("File not found");

  // Privacy safeguard: approving a file NEVER changes its visibility (private stays private)
  await db
    .update(academicFiles)
    .set({ isApproved: true, status: "approved", approvedAt: new Date() } as any)
    .where(eq(academicFiles.id, id));

  if (file.uploadedByStudentID != null && file.visibility !== "private") {
    await db.insert(notifications).values({
      studentId: file.uploadedByStudentID,
      type: 'file_approved',
      title: 'تمت الموافقة',
      body: `تمت الموافقة على ملفك "${file.fileName}" وهو متاح الآن للجميع! 🎉`,
      isRead: false
    });
  }
  return { success: true };
}

export async function reportAcademicFile(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db.update(academicFiles).set({ reportsCount: sql`${academicFiles.reportsCount} + 1` } as any).where(eq(academicFiles.id, id));
}

/**
 * Deduplicated per-student file report:
 * Uses single-statement `INSERT IGNORE` against UNIQUE `(fileId, studentId)` in `fileReports`
 * (avoiding InnoDB S->X lock-upgrade deadlocks under concurrent duplicate submissions),
 * incrementing `academicFiles.reportsCount` ONLY when `affectedRows === 1`.
 */
export async function reportAcademicFileByStudent(
  fileId: number,
  studentId: number,
  reason?: string | null,
  reasonCategory: ReportReasonCategory = "other"
): Promise<{ reported: boolean; alreadyReported: boolean }> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const safeDetails = reason ? reason.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, 500) : null;
  const safeSummary = formatReportReasonSummary(reasonCategory, safeDetails);
  const insertRes = await db.execute(
    sql`INSERT IGNORE INTO \`fileReports\` (\`fileId\`, \`studentId\`, \`reasonCategory\`, \`details\`, \`reason\`) VALUES (${fileId}, ${studentId}, ${reasonCategory}, ${safeDetails}, ${safeSummary})`
  );
  const affected = Number((insertRes as any)?.[0]?.affectedRows ?? (insertRes as any)?.affectedRows ?? 0);
  if (affected === 0) {
    return { reported: false, alreadyReported: true };
  }

  await db
    .update(academicFiles)
    .set({ reportsCount: sql`${academicFiles.reportsCount} + 1` } as any)
    .where(eq(academicFiles.id, fileId));

  return { reported: true, alreadyReported: false };
}

export async function resetAcademicFileReports(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db.transaction(async (tx) => {
    await tx.delete(fileReports).where(eq(fileReports.fileId, id));
    await tx.update(academicFiles).set({ reportsCount: 0 } as any).where(eq(academicFiles.id, id));
  });
}

// -------------------- Voting (with petal safeguard) --------------------
export async function voteFile(fileID: number, studentID: number, voteType: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  return db.transaction(async (tx) => {
    const [file] = await tx.select({
      uploaderId: academicFiles.uploadedByStudentID,
      fileName: academicFiles.fileName,
    }).from(academicFiles).where(eq(academicFiles.id, fileID)).limit(1);
    if (!file) throw new Error("File not found");

    const [existing] = await tx.select().from(fileVotes).where(
      and(eq(fileVotes.fileID, fileID), eq(fileVotes.studentID, studentID))
    ).limit(1);

    let petalChange = 0;

    if (existing) {
      if (existing.voteType === voteType) {
        await tx.delete(fileVotes).where(eq(fileVotes.id, existing.id));
        if (voteType === 1) petalChange = -1;
      } else {
        await tx.update(fileVotes).set({ voteType }).where(eq(fileVotes.id, existing.id));
        if (voteType === 1) {
          petalChange = 1;
          if (file.uploaderId != null && file.uploaderId !== studentID) {
            await tx.insert(notifications).values({
              studentId: file.uploaderId, type: "system",
              title: "إعجاب جديد",
              body: `حصل ملفك "${file.fileName}" على إعجاب! ✨`, isRead: false,
            });
          }
        } else if (existing.voteType === 1) {
          petalChange = -1;
        }
      }
    } else {
      await tx.insert(fileVotes).values({ fileID, studentID, voteType });
      if (voteType === 1) {
        petalChange = 1;
        if (file.uploaderId != null && file.uploaderId !== studentID) {
          await tx.insert(notifications).values({
            studentId: file.uploaderId, type: "system",
            title: "إعجاب جديد",
            body: `حصل ملفك "${file.fileName}" على إعجاب جديد! ✨`, isRead: false,
          });
        }
      }
    }

    if (petalChange !== 0 && file.uploaderId != null) {
      await tx.update(students)
        .set({ petals: sql`GREATEST(0, ${students.petals} + ${petalChange})` } as any)
        .where(eq(students.id, file.uploaderId));
    }
    return { success: true };
  });
}

// -------------------- Comments --------------------
export async function addCommentToDb(data: InsertComment) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db.insert(comments).values(data as any);
}

export async function getCommentsByFileId(fileID: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    id: comments.id, content: comments.content, createdAt: comments.createdAt,
    studentName: students.fullName,
  }).from(comments).innerJoin(students, eq(comments.studentId, students.id))
    .where(eq(comments.fileId, fileID));
}

export async function getStudentComments(studentID: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    id: comments.id, content: comments.content, createdAt: comments.createdAt,
    fileName: academicFiles.fileName, fileId: academicFiles.id,
  }).from(comments).innerJoin(academicFiles, eq(comments.fileId, academicFiles.id))
    .where(eq(comments.studentId, studentID));
}

// -------------------- Stats --------------------
export async function getAdminStats() {
  const cacheKey = 'admin_stats';
  const cached = serverCache.get<any>(cacheKey);
  if (cached) return cached;

  const db = await getDb();
  if (!db) return { students: 0, files: 0, comments: 0 };
  const [s, f, c] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(students).where(and(isNull(students.deletedAt), gt(students.id, 0))),
    db.select({ count: sql<number>`count(*)` }).from(academicFiles).where(isNull(academicFiles.deletedAt)),
    db.select({ count: sql<number>`count(*)` }).from(comments),
  ]);
  const result = { students: Number(s[0].count), files: Number(f[0].count), comments: Number(c[0].count) };
  serverCache.set(cacheKey, result, 60);
  return result;
}

export async function getPublicPlatformStats() {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const [s, f] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(students).where(and(eq(students.collegeId, DEFAULT_COLLEGE_ID), eq(students.role, "student"), eq(students.isModerator, false), eq(students.registrationStatus, "approved"), eq(students.isAccountLocked, false), isNull(students.deletedAt), gt(students.id, 0))),
    db.select({ count: sql<number>`count(*)` }).from(academicFiles).where(and(eq(academicFiles.collegeId, DEFAULT_COLLEGE_ID), eq(academicFiles.status, "approved"), eq(academicFiles.isApproved, true), isNull(academicFiles.deletedAt))),
  ]);
  return { students: Number(s[0].count), files: Number(f[0].count) };
}

export async function getAdvancedSystemStats() {
  const cacheKey = 'advanced_stats';
  const cached = serverCache.get<any>(cacheKey);
  if (cached) return cached;

  const db = await getDb();
  if (!db) return null;

  const [s, f] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(students).where(and(isNull(students.deletedAt), gt(students.id, 0))),
    db.select({ count: sql<number>`count(*)` }).from(academicFiles).where(isNull(academicFiles.deletedAt)),
  ]);
  const totalStorage = await db.select({ total: sql<number>`COALESCE(SUM(${academicFiles.fileSize}),0)` }).from(academicFiles).where(isNull(academicFiles.deletedAt));
  const topSubjects = await db.select({ subject: academicFiles.subject, count: sql<number>`count(*)` }).from(academicFiles).where(isNull(academicFiles.deletedAt)).groupBy(academicFiles.subject).orderBy(sql`count(*) DESC`).limit(5);
  // TiDB ONLY_FULL_GROUP_BY strictness: compute DATE(createdAt) as a named column in a derived table
  // so SELECT, GROUP BY, and ORDER BY all reference the exact same column identifier (`daily_src`.`uploadDay`)
  // instead of mismatched table-qualified vs unqualified DATE(...) expressions.
  const dailyUploadsSource = db
    .select({
      uploadDay: sql<string>`DATE(${academicFiles.createdAt})`.as("uploadDay"),
    })
    .from(academicFiles)
    .where(
      and(
        isNull(academicFiles.deletedAt),
        sql`${academicFiles.createdAt} >= DATE_SUB(NOW(), INTERVAL 7 DAY)`
      )
    )
    .as("daily_src");
  const last7Days = await db
    .select({
      date: dailyUploadsSource.uploadDay,
      count: sql<number>`count(*)`,
    })
    .from(dailyUploadsSource)
    .groupBy(dailyUploadsSource.uploadDay)
    .orderBy(sql`${dailyUploadsSource.uploadDay} ASC`);

  const result = {
    totalStudents: Number(s[0]?.count ?? 0), totalFiles: Number(f[0]?.count ?? 0),
    totalStorageBytes: Number(totalStorage[0]?.total ?? 0), topSubjects, dailyUploads: last7Days
  };
  serverCache.set(cacheKey, result, 60);
  return result;
}

// -------------------- Admin Listing --------------------
export async function getAllFilesWithUploader() {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    id: academicFiles.id, fileName: academicFiles.fileName,
    fileType: academicFiles.fileType, subject: academicFiles.subject,
    year: academicFiles.year, semester: academicFiles.semester,
    academicYear: academicFiles.academicYear, status: academicFiles.status,
    fileUrl: academicFiles.fileUrl,
    uploadedBy: students.fullName,
    studentID: students.studentID,
    uploadedByStudentID: academicFiles.uploadedByStudentID, source: academicFiles.source,
    isApproved: academicFiles.isApproved, reportsCount: academicFiles.reportsCount,
    deletedAt: academicFiles.deletedAt, createdAt: academicFiles.createdAt,
  }).from(academicFiles).leftJoin(students, eq(academicFiles.uploadedByStudentID, students.id))
    .where(isNull(academicFiles.deletedAt));
}

export async function getDeletedAcademicFiles() {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    id: academicFiles.id, fileName: academicFiles.fileName,
    fileType: academicFiles.fileType, subject: academicFiles.subject,
    year: academicFiles.year, semester: academicFiles.semester,
    academicYear: academicFiles.academicYear, status: academicFiles.status,
    fileUrl: academicFiles.fileUrl,
    uploadedBy: students.fullName,
    studentID: students.studentID,
    uploadedByStudentID: academicFiles.uploadedByStudentID, source: academicFiles.source,
    isApproved: academicFiles.isApproved, reportsCount: academicFiles.reportsCount,
    deletedAt: academicFiles.deletedAt,
    deletedBy: academicFiles.deletedBy,
    deletedByRole: academicFiles.deletedByRole,
    deletionReason: academicFiles.deletionReason,
    createdAt: academicFiles.createdAt,
  }).from(academicFiles).leftJoin(students, eq(academicFiles.uploadedByStudentID, students.id))
    .where(isNotNull(academicFiles.deletedAt));
}

// -------------------- Petals & Leaderboard --------------------
export async function incrementPetals(studentId: number, points: number) {
  const db = await getDb();
  if (!db) return;
  return db.update(students).set({ petals: sql`${students.petals} + ${points}` } as any).where(eq(students.id, studentId));
}

export async function getTopStudents(limit = 10, collegeId = DEFAULT_COLLEGE_ID) {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    id: students.id,
    fullName: students.fullName,
    petals: students.petals,
    avatarUrl: students.avatarUrl,
  }).from(students).where(and(
    eq(students.collegeId, collegeId),
    eq(students.role, "student"),
    eq(students.registrationStatus, "approved"),
    eq(students.verificationStatus, "VERIFIED"),
    isNull(students.deletedAt),
  )).orderBy(desc(students.petals)).limit(limit);
}

export async function getAllStudents() {
  const db = await getDb();
  if (!db) return [];
  // Admin UI/export needs account and academic fields, never credential material.
  return db.select({
    id: students.id,
    collegeId: students.collegeId,
    studentID: students.studentID,
    teacherUsername: students.teacherUsername,
    archivedStudentID: students.archivedStudentID,
    archivedTeacherUsername: students.archivedTeacherUsername,
    fullName: students.fullName,
    role: students.role,
    isModerator: students.isModerator,
    moderatorPermissions: students.moderatorPermissions,
    email: students.email,
    avatarUrl: students.avatarUrl,
    enrolledCourses: students.enrolledCourses,
    coursesUpdatedAt: students.coursesUpdatedAt,
    isAccountLocked: students.isAccountLocked,
    petals: students.petals,
    verificationStatus: students.verificationStatus,
    registrationStatus: students.registrationStatus,
    isApproved: students.isApproved,
    approvedAt: students.approvedAt,
    approvedBy: students.approvedBy,
    rejectionReason: students.rejectionReason,
    lastLoginAt: students.lastLoginAt,
    onboardingCompleted: students.onboardingCompleted,
    professorName: students.professorName,
    professorSubjects: students.professorSubjects,
    professorOnboardingCompleted: students.professorOnboardingCompleted,
    createdAt: students.createdAt,
    updatedAt: students.updatedAt,
  }).from(students).where(and(isNull(students.deletedAt), gt(students.id, 0)));
}

// -------------------- Course Reset --------------------
export async function resetAllStudentsCourses(collegeId = DEFAULT_COLLEGE_ID) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db.transaction(async (tx) => {
    await tx.update(students)
      .set({ enrolledCourses: null, onboardingCompleted: false, coursesUpdatedAt: new Date() } as any)
      .where(eq(students.collegeId, collegeId));
    await tx.delete(schema.studentCourses).where(eq(schema.studentCourses.collegeId, collegeId));
    await tx.delete(schema.userCourses).where(eq(schema.userCourses.collegeId, collegeId));
    return { success: true, collegeId };
  });
}

export async function resetStudentCourses(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  return db.transaction(async (tx) => {
    await tx.update(students)
      .set({ enrolledCourses: null, onboardingCompleted: false, coursesUpdatedAt: new Date() } as any)
      .where(eq(students.id, id));
    await tx.delete(schema.studentCourses).where(eq(schema.studentCourses.studentId, String(id)));
    await tx.delete(schema.userCourses).where(eq(schema.userCourses.studentID, id));
    return { success: true, studentId: id };
  });
}

// -------------------- Favorites --------------------
export async function toggleFavoriteInDb(studentID: number, fileID: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const existing = await db.select().from(favorites).where(and(eq(favorites.studentID, studentID), eq(favorites.fileID, fileID))).limit(1);
  if (existing.length > 0) {
    await db.delete(favorites).where(eq(favorites.id, existing[0].id));
    return { isFavorite: false };
  } else {
    await db.insert(favorites).values({ studentID, fileID });
    return { isFavorite: true };
  }
}

export async function getStudentFavoritesFromDb(studentID: number) {
  const db = await getDb();
  if (!db) return [];
  const votesCount = db.select({ fileID: fileVotes.fileID, totalVotes: sql<number>`SUM(${fileVotes.voteType})`.as("totalVotes") }).from(fileVotes).groupBy(fileVotes.fileID).as("v");
  return db.select({
    id: academicFiles.id, fileName: academicFiles.fileName,
    fileType: academicFiles.fileType, subject: academicFiles.subject,
    year: academicFiles.year, description: academicFiles.description,
    uploadedByStudentID: academicFiles.uploadedByStudentID,
    collegeId: academicFiles.collegeId,
    visibility: academicFiles.visibility,
    uploadedBy: students.fullName,
    uploaderPetals: students.petals,
    fileUrl: academicFiles.fileUrl, mimeType: academicFiles.mimeType,
    views: academicFiles.views, isApproved: academicFiles.isApproved,
    status: academicFiles.status,
    deletedAt: academicFiles.deletedAt,
    createdAt: academicFiles.createdAt,
    votes: sql<number>`IFNULL(${votesCount.totalVotes},0)`.as("votes"),
  }).from(favorites).innerJoin(academicFiles, eq(favorites.fileID, academicFiles.id))
    .leftJoin(students, eq(academicFiles.uploadedByStudentID, students.id))
    .leftJoin(votesCount, eq(academicFiles.id, votesCount.fileID))
    .where(and(eq(favorites.studentID, studentID), isNull(academicFiles.deletedAt)));
}

// -------------------- Misc --------------------
export async function getExistingLectureNumbers(
  subject: string,
  doctorName: string,
  academicYear: string,
  options?: { collegeId?: number; onlyUploaderId?: number }
): Promise<number[]> {
  const db = await getDb();
  if (!db) return [];
  const conds: any[] = [
    isNull(academicFiles.deletedAt),
    like(academicFiles.subject, `%${subject}%`),
    like(academicFiles.doctorName, `%${doctorName}%`),
    eq(academicFiles.academicYear, academicYear),
  ];
  if (options?.collegeId) {
    conds.push(eq(academicFiles.collegeId, options.collegeId));
  }
  if (typeof options?.onlyUploaderId === "number") {
    conds.push(eq(academicFiles.uploadedByStudentID, options.onlyUploaderId));
  }
  const rows = await db
    .select({ lectureNumber: academicFiles.lectureNumber })
    .from(academicFiles)
    .where(and(...conds));
  const lectureNumbers = rows
    .map(r => r.lectureNumber)
    .filter((l): l is number => l !== null && Number.isInteger(l));
  
  return [...new Set(lectureNumbers)].sort((a, b) => a - b);
}

/**
 * Archives unique identifiers (`studentID`, `email`, `teacherUsername`, `googleId`) into
 * non-unique `archived*` audit columns and clears the UNIQUE columns to `NULL` so another
 * legitimate registration can reuse the freed `studentID` or `email` without violating UNIQUE constraints.
 */
export async function archiveAndReleaseStudentIdentifiers(
  id: number,
  extraSet: Partial<InsertStudent> = {},
  expected?: {
    role?: Student["role"];
    registrationStatus?: Student["registrationStatus"];
    isModerator?: Student["isModerator"];
    activeOnly?: boolean;
  }
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const conditions = [eq(students.id, id)];
  if (expected?.role) conditions.push(eq(students.role, expected.role));
  if (expected?.registrationStatus) {
    conditions.push(eq(students.registrationStatus, expected.registrationStatus));
  }
  if (expected?.isModerator !== undefined) {
    conditions.push(eq(students.isModerator, expected.isModerator));
  }
  if (expected?.activeOnly) conditions.push(isNull(students.deletedAt));
  const predicate = and(...conditions);

  const [existing] = await db.select().from(students).where(predicate).limit(1);
  if (!existing) return null;

  return db
    .update(students)
    .set({
      archivedStudentID: existing.archivedStudentID ?? existing.studentID ?? null,
      archivedEmail: existing.archivedEmail ?? existing.email ?? null,
      archivedTeacherUsername:
        existing.archivedTeacherUsername ?? existing.teacherUsername ?? null,
      archivedGoogleId: existing.archivedGoogleId ?? existing.googleId ?? null,
      studentID: null,
      email: null,
      teacherUsername: null,
      googleId: null,
      resetToken: null,
      resetTokenExpiry: null,
      ...extraSet,
    })
    // Repeat the expected state in the UPDATE so a concurrent approval/deletion
    // cannot turn a stale read into a destructive account change.
    .where(predicate);
}

export async function deleteStudentFromDb(id: number) {
  return archiveAndReleaseStudentIdentifiers(id, {
    deletedAt: new Date(),
  });
}

// -------------------- Notifications --------------------
export async function getUnreadNotifications(studentId: number) {
  const db = await getDb();
  return db?.select().from(notifications).where(and(eq(notifications.studentId, studentId), eq(notifications.isRead, false))).orderBy(desc(notifications.createdAt)) ?? [];
}

export async function markNotificationsAsRead(studentId: number) {
  const db = await getDb();
  if (!db) return;
  return db.update(notifications).set({ isRead: true }).where(eq(notifications.studentId, studentId));
}

export async function addNotification(data: InsertNotification) {
  const db = await getDb();
  if (!db) return;
  return db.insert(notifications).values(data);
}

export async function incrementFileDownloads(fileId: number) {
  const db = await getDb();
  if (!db) return;
  await db.update(academicFiles)
    .set({ downloads: sql`${academicFiles.downloads} + 1` })
    .where(eq(academicFiles.id, fileId));
}

// -------------------- Persistent Admin 2FA State (DB-backed) --------------------
const ADMIN_TOTP_TIMESTEP_KEY = "totp:last_accepted_timestep";
const ADMIN_BACKUP_CODE_PREFIX = "backup_code_used:";

export async function getAdminLastAcceptedTotpTimeStep(): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available for admin 2FA state");
  const rows = await db
    .select()
    .from(adminAuthState)
    .where(eq(adminAuthState.stateKey, ADMIN_TOTP_TIMESTEP_KEY))
    .limit(1);
  if (!rows.length) return -1;
  const parsed = Number.parseInt(rows[0].stateValue, 10);
  return Number.isFinite(parsed) ? parsed : -1;
}

/**
 * Atomically claims a TOTP 30-second `timeStep` using compare-and-set (`CAST(stateValue AS SIGNED) < timeStep`).
 * Returns `true` ONLY for the single winning request; concurrent or replayed requests receive `false`.
 */
export async function claimAdminTotpTimeStepAtomically(timeStep: number): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available for admin 2FA state");

  await db
    .insert(adminAuthState)
    .values({
      stateKey: ADMIN_TOTP_TIMESTEP_KEY,
      stateValue: "-1",
    })
    .onDuplicateKeyUpdate({
      set: { stateKey: ADMIN_TOTP_TIMESTEP_KEY },
    });

  const updateRes = await db
    .update(adminAuthState)
    .set({ stateValue: String(timeStep), updatedAt: new Date() })
    .where(
      and(
        eq(adminAuthState.stateKey, ADMIN_TOTP_TIMESTEP_KEY),
        sql`CAST(${adminAuthState.stateValue} AS SIGNED) < ${timeStep}`
      )
    );

  const affected = Number((updateRes as any)?.[0]?.affectedRows ?? (updateRes as any)?.affectedRows ?? 0);
  return affected === 1;
}

export async function setAdminLastAcceptedTotpTimeStep(timeStep: number): Promise<void> {
  await claimAdminTotpTimeStepAtomically(timeStep);
}

export async function isAdminBackupCodeUsed(codeHash: string): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available for admin 2FA state");
  const key = `${ADMIN_BACKUP_CODE_PREFIX}${codeHash.toLowerCase()}`;
  const rows = await db
    .select({ id: adminAuthState.id })
    .from(adminAuthState)
    .where(eq(adminAuthState.stateKey, key))
    .limit(1);
  return rows.length > 0;
}

export async function markAdminBackupCodeUsed(codeHash: string): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available for admin 2FA state");
  const key = `${ADMIN_BACKUP_CODE_PREFIX}${codeHash.toLowerCase()}`;
  try {
    const insertRes = await db.insert(adminAuthState).values({
      stateKey: key,
      stateValue: new Date().toISOString(),
    });
    const affected = Number((insertRes as any)?.[0]?.affectedRows ?? (insertRes as any)?.affectedRows ?? 1);
    return affected === 1;
  } catch (err: any) {
    // Unique constraint (`adminAuthState.stateKey`) guarantees only one concurrent request can insert
    const code = err?.code || err?.cause?.code || "";
    const errno = err?.errno || err?.cause?.errno;
    if (code === "ER_DUP_ENTRY" || errno === 1062) return false;
    throw err;
  }
}

/**
 * Fast DB readiness check (`SELECT 1`) used by `GET /readyz`.
 * Never throws; returns `true` if TiDB/MySQL responds within `timeoutMs`, otherwise `false`.
 */
export async function pingDatabase(timeoutMs: number = 3000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const checkPromise = (async () => {
      const db = await getDb();
      if (!db || !_pool) return false;
      await _pool.query("SELECT 1");
      return true;
    })();
    const timeoutPromise = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    return await Promise.race([checkPromise, timeoutPromise]);
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// -------------------- Phase 0: App Settings & Takedown Requests --------------------

export async function getAppSettingsForCollege(collegeId: number = DEFAULT_COLLEGE_ID) {
  const safeCollegeId = Number.isInteger(collegeId) && collegeId > 0 ? collegeId : DEFAULT_COLLEGE_ID;
  const fallback = {
    collegeId: safeCollegeId,
    currentAcademicYear: "2025-2026",
    currentTerm: "Spring",
    allowCurrentTermExams: false,
    trustedUploaderThreshold: DEFAULT_TRUSTED_UPLOADER_THRESHOLD,
    updatedBy: null as string | null,
    updatedAt: null as Date | null,
  };

  try {
    const db = await getDb();
    if (!db) return fallback;
    const rows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.collegeId, safeCollegeId))
      .limit(1);
    if (rows.length === 0) return fallback;
    return {
      collegeId: rows[0].collegeId,
      currentAcademicYear: rows[0].currentAcademicYear,
      currentTerm: rows[0].currentTerm,
      allowCurrentTermExams: Boolean(rows[0].allowCurrentTermExams),
      trustedUploaderThreshold:
        typeof rows[0].trustedUploaderThreshold === "number" && rows[0].trustedUploaderThreshold > 0
          ? rows[0].trustedUploaderThreshold
          : DEFAULT_TRUSTED_UPLOADER_THRESHOLD,
      updatedBy: rows[0].updatedBy ?? null,
      updatedAt: rows[0].updatedAt ?? null,
    };
  } catch {
    return fallback;
  }
}

export async function upsertAppSettingsForCollege(
  collegeId: number,
  updates: {
    currentAcademicYear: string;
    currentTerm: string;
    allowCurrentTermExams: boolean;
    trustedUploaderThreshold?: number;
    updatedBy?: string | null;
  }
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const safeCollegeId = Number.isInteger(collegeId) && collegeId > 0 ? collegeId : DEFAULT_COLLEGE_ID;
  const current = await getAppSettingsForCollege(safeCollegeId);
  const nextThreshold =
    typeof updates.trustedUploaderThreshold === "number" && updates.trustedUploaderThreshold >= 1
      ? Math.min(50, Math.floor(updates.trustedUploaderThreshold))
      : current.trustedUploaderThreshold;

  await db
    .insert(appSettings)
    .values({
      collegeId: safeCollegeId,
      currentAcademicYear: updates.currentAcademicYear,
      currentTerm: updates.currentTerm,
      allowCurrentTermExams: updates.allowCurrentTermExams,
      trustedUploaderThreshold: nextThreshold,
      updatedBy: updates.updatedBy ?? null,
    })
    .onDuplicateKeyUpdate({
      set: {
        currentAcademicYear: updates.currentAcademicYear,
        currentTerm: updates.currentTerm,
        allowCurrentTermExams: updates.allowCurrentTermExams,
        trustedUploaderThreshold: nextThreshold,
        updatedBy: updates.updatedBy ?? null,
        updatedAt: new Date(),
      },
    });

  serverCache.clear();
  return await getAppSettingsForCollege(safeCollegeId);
}

export async function createTakedownRequestRecord(input: {
  collegeId: number;
  requesterName: string;
  requesterRole: "professor" | "administration" | "rights_holder" | "student" | "other";
  targetReference: string;
  fileId?: number | null;
  reason: string;
  contactInfo: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  let verifiedCollegeId = DEFAULT_COLLEGE_ID;
  if (Number.isInteger(input.collegeId) && input.collegeId > 0) {
    const colRows = await db
      .select({ id: colleges.id })
      .from(colleges)
      .where(eq(colleges.id, input.collegeId))
      .limit(1);
    if (colRows.length > 0) {
      verifiedCollegeId = colRows[0].id;
    }
  }

  let verifiedFileId: number | null = null;
  if (typeof input.fileId === "number" && Number.isInteger(input.fileId) && input.fileId > 0) {
    const fileRows = await db
      .select({ id: academicFiles.id, collegeId: academicFiles.collegeId })
      .from(academicFiles)
      .where(eq(academicFiles.id, input.fileId))
      .limit(1);
    if (fileRows.length > 0 && fileRows[0].collegeId === verifiedCollegeId) {
      verifiedFileId = fileRows[0].id;
    }
  }

  const [ins] = await db.insert(takedownRequests).values({
    collegeId: verifiedCollegeId,
    requesterName: input.requesterName,
    requesterRole: input.requesterRole,
    targetReference: input.targetReference,
    fileId: verifiedFileId,
    reason: input.reason,
    contactInfo: input.contactInfo,
    status: "new",
  });

  const insertedId = Number((ins as any)?.insertId ?? 0);

  await db
    .insert(schema.adminNotifications)
    .values({
      type: "SYSTEM_ERROR",
      title: "طلب إزالة محتوى جديد",
      message: `ورد طلب إزالة جديد من "${input.requesterName}" بخصوص: ${input.targetReference.slice(0, 140)}`,
      referenceId: insertedId ? String(insertedId) : "takedown",
    })
    .catch(() => {});

  return { id: insertedId, collegeId: verifiedCollegeId };
}

export async function listTakedownRequestsRecords(params: {
  collegeId?: number;
  status?: "new" | "in_progress" | "resolved";
  limit: number;
  offset: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const conditions = [];
  if (typeof params.collegeId === "number" && params.collegeId > 0) {
    conditions.push(eq(takedownRequests.collegeId, params.collegeId));
  }
  if (params.status) {
    conditions.push(eq(takedownRequests.status, params.status));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRow] = whereClause
    ? await db
        .select({ count: sql<number>`count(*)` })
        .from(takedownRequests)
        .where(whereClause)
    : await db.select({ count: sql<number>`count(*)` }).from(takedownRequests);

  const items = whereClause
    ? await db
        .select()
        .from(takedownRequests)
        .where(whereClause)
        .orderBy(desc(takedownRequests.createdAt), desc(takedownRequests.id))
        .limit(params.limit)
        .offset(params.offset)
    : await db
        .select()
        .from(takedownRequests)
        .orderBy(desc(takedownRequests.createdAt), desc(takedownRequests.id))
        .limit(params.limit)
        .offset(params.offset);

  return {
    items,
    total: Number(countRow?.count ?? 0),
  };
}

export async function updateTakedownRequestStatusRecord(params: {
  id: number;
  collegeId?: number;
  status: "new" | "in_progress" | "resolved";
  adminNotes?: string | null;
  resolvedBy: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const existingRows = await db
    .select()
    .from(takedownRequests)
    .where(eq(takedownRequests.id, params.id))
    .limit(1);

  if (existingRows.length === 0) {
    return null;
  }

  if (
    typeof params.collegeId === "number" &&
    params.collegeId > 0 &&
    existingRows[0].collegeId !== params.collegeId
  ) {
    return "FORBIDDEN_COLLEGE" as const;
  }

  const nextResolvedAt = params.status === "resolved" ? new Date() : null;
  const nextResolvedBy = params.status === "resolved" ? params.resolvedBy : null;

  await db
    .update(takedownRequests)
    .set({
      status: params.status,
      ...(params.adminNotes !== undefined ? { adminNotes: params.adminNotes } : {}),
      resolvedAt: nextResolvedAt,
      resolvedBy: nextResolvedBy,
      updatedAt: new Date(),
    })
    .where(eq(takedownRequests.id, params.id));

  const [updated] = await db
    .select()
    .from(takedownRequests)
    .where(eq(takedownRequests.id, params.id))
    .limit(1);

  return updated ?? null;
}

// -------------------- Phase 1: Audit Log, Trusted Uploader & Report Moderation --------------------

export interface AuditLogWriteInput {
  collegeId?: number | null;
  actorId?: number | null;
  actorRole?: string | null;
  actorLabel?: string | null;
  action: string;
  entityType: string;
  entityId: string | number;
  meta?: Record<string, unknown> | null;
}

export async function recordAuditLog(input: AuditLogWriteInput): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;

    const safeCollegeId =
      typeof input.collegeId === "number" && input.collegeId > 0
        ? input.collegeId
        : DEFAULT_COLLEGE_ID;
    const safeActorId =
      typeof input.actorId === "number" && input.actorId > 0 ? input.actorId : null;

    const payloadMeta: Record<string, unknown> = {
      ...(input.meta ?? {}),
    };
    if (input.actorRole) payloadMeta.actorRole = input.actorRole;
    if (input.actorLabel) payloadMeta.actorLabel = input.actorLabel;

    await db.insert(auditLog).values({
      collegeId: safeCollegeId,
      actorId: safeActorId,
      action: input.action.slice(0, 80),
      entityType: input.entityType.slice(0, 50),
      entityId: String(input.entityId).slice(0, 64),
      meta: Object.keys(payloadMeta).length > 0 ? JSON.stringify(payloadMeta) : null,
    });
  } catch (err: any) {
    console.warn("⚠️ [AuditLog] Failed to write audit entry:", err?.code || err?.message);
  }
}

export async function listAuditLogsRecords(params: {
  collegeId?: number;
  action?: string;
  entityType?: string;
  limit: number;
  offset: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const conditions = [];
  if (typeof params.collegeId === "number" && params.collegeId > 0) {
    conditions.push(eq(auditLog.collegeId, params.collegeId));
  }
  if (params.action) {
    conditions.push(eq(auditLog.action, params.action));
  }
  if (params.entityType) {
    conditions.push(eq(auditLog.entityType, params.entityType));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRow] = whereClause
    ? await db.select({ count: sql<number>`count(*)` }).from(auditLog).where(whereClause)
    : await db.select({ count: sql<number>`count(*)` }).from(auditLog);

  const baseQuery = db
    .select({
      id: auditLog.id,
      collegeId: auditLog.collegeId,
      actorId: auditLog.actorId,
      actorName: students.fullName,
      action: auditLog.action,
      entityType: auditLog.entityType,
      entityId: auditLog.entityId,
      meta: auditLog.meta,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .leftJoin(students, eq(auditLog.actorId, students.id));

  const items = whereClause
    ? await baseQuery
        .where(whereClause)
        .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
        .limit(params.limit)
        .offset(params.offset)
    : await baseQuery
        .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
        .limit(params.limit)
        .offset(params.offset);

  return {
    items,
    total: Number(countRow?.count ?? 0),
  };
}

export async function applyTrustedUploaderEventInDb(params: {
  uploaderStudentId: number;
  event: "file_approved" | "file_rejected" | "report_confirmed";
  actorId?: number | null;
  actorRole?: string | null;
  actorLabel?: string | null;
  triggerFileId?: number | null;
}) {
  if (!Number.isInteger(params.uploaderStudentId) || params.uploaderStudentId <= 0) {
    return null;
  }

  const db = await getDb();
  if (!db) return null;

  const [uploader] = await db
    .select({
      id: students.id,
      collegeId: students.collegeId,
      fullName: students.fullName,
      role: students.role,
      consecutiveApprovedUploads: students.consecutiveApprovedUploads,
      isTrustedUploader: students.isTrustedUploader,
    })
    .from(students)
    .where(eq(students.id, params.uploaderStudentId))
    .limit(1);

  if (!uploader || uploader.role !== "student") {
    return null;
  }

  const settings = await getAppSettingsForCollege(uploader.collegeId);
  const result = computeTrustedUploaderTransition(
    {
      consecutiveApprovedUploads: uploader.consecutiveApprovedUploads ?? 0,
      isTrustedUploader: Boolean(uploader.isTrustedUploader),
    },
    params.event,
    settings.trustedUploaderThreshold
  );

  await db
    .update(students)
    .set({
      consecutiveApprovedUploads: result.consecutiveApprovedUploads,
      isTrustedUploader: result.isTrustedUploader,
    })
    .where(eq(students.id, uploader.id));

  if (result.transition !== "none") {
    await recordAuditLog({
      collegeId: uploader.collegeId,
      actorId: params.actorId ?? null,
      actorRole: params.actorRole ?? "system",
      actorLabel: params.actorLabel ?? null,
      action:
        result.transition === "granted"
          ? "trusted_uploader.grant"
          : "trusted_uploader.revoke",
      entityType: "student",
      entityId: uploader.id,
      meta: {
        studentName: uploader.fullName,
        triggerEvent: params.event,
        triggerFileId: params.triggerFileId ?? null,
        consecutiveApprovedUploads: result.consecutiveApprovedUploads,
        threshold: settings.trustedUploaderThreshold,
      },
    });
  }

  return result;
}

export async function listReportedFilesRecords(params: {
  collegeId?: number;
  limit: number;
  offset: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const conditions = [
    sql`${academicFiles.reportsCount} > 0`,
    isNull(academicFiles.deletedAt),
    sql`${academicFiles.visibility} != 'private'`,
  ];
  if (typeof params.collegeId === "number" && params.collegeId > 0) {
    conditions.push(eq(academicFiles.collegeId, params.collegeId));
  }

  const whereClause = and(...conditions);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(academicFiles)
    .where(whereClause);

  const files = await db
    .select({
      id: academicFiles.id,
      collegeId: academicFiles.collegeId,
      fileName: academicFiles.fileName,
      fileType: academicFiles.fileType,
      subject: academicFiles.subject,
      year: academicFiles.year,
      academicYear: academicFiles.academicYear,
      uploadedByStudentID: academicFiles.uploadedByStudentID,
      uploaderName: students.fullName,
      reportsCount: academicFiles.reportsCount,
      mimeType: academicFiles.mimeType,
      fileUrl: academicFiles.fileUrl,
      createdAt: academicFiles.createdAt,
    })
    .from(academicFiles)
    .leftJoin(students, eq(academicFiles.uploadedByStudentID, students.id))
    .where(whereClause)
    .orderBy(desc(academicFiles.reportsCount), desc(academicFiles.createdAt))
    .limit(params.limit)
    .offset(params.offset);

  const items = await Promise.all(
    files.map(async (f) => {
      const reports = await db
        .select({
          id: fileReports.id,
          reasonCategory: fileReports.reasonCategory,
          details: fileReports.details,
          reason: fileReports.reason,
          createdAt: fileReports.createdAt,
        })
        .from(fileReports)
        .where(eq(fileReports.fileId, f.id))
        .orderBy(desc(fileReports.createdAt))
        .limit(20);

      return {
        ...f,
        reports,
      };
    })
  );

  return {
    items,
    total: Number(countRow?.count ?? 0),
  };
}

// -------------------- Phase 2: Professor Subjects, File Downloads & Note Hooks --------------------

export type ProfessorNoteUpdatedListener = (payload: {
  fileId: number;
  collegeId: number;
  professorId: number;
  professorName: string;
  fileName: string;
  subject: string;
  version: number;
  priorDownloaderIds: number[];
}) => Promise<void> | void;

const professorNoteListeners: ProfessorNoteUpdatedListener[] = [];

/**
 * Extension point prepared in Phase 2 for Phase 5 internal/Telegram notifications.
 */
export function registerProfessorNoteUpdatedListener(
  fn: ProfessorNoteUpdatedListener
): () => void {
  professorNoteListeners.push(fn);
  return () => {
    const idx = professorNoteListeners.indexOf(fn);
    if (idx !== -1) professorNoteListeners.splice(idx, 1);
  };
}

export async function syncProfessorSubjectsInDb(
  professorId: number,
  collegeId: number,
  subjects: string[]
): Promise<string[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const safeCollegeId = collegeId > 0 ? collegeId : DEFAULT_COLLEGE_ID;
  const uniqueSubjects = Array.from(
    new Set(subjects.map((s) => s.trim()).filter((s) => s.length > 0))
  );

  await db.transaction(async (tx) => {
    await tx
      .delete(professorSubjects)
      .where(
        and(
          eq(professorSubjects.collegeId, safeCollegeId),
          eq(professorSubjects.professorId, professorId)
        )
      );

    if (uniqueSubjects.length > 0) {
      await tx.insert(professorSubjects).values(
        uniqueSubjects.map((subjectId) => ({
          collegeId: safeCollegeId,
          professorId,
          subjectId,
        }))
      );
    }

    await tx
      .update(students)
      .set({
        professorSubjects: JSON.stringify(uniqueSubjects),
        professorOnboardingCompleted: uniqueSubjects.length > 0,
      })
      .where(eq(students.id, professorId));
  });

  return uniqueSubjects;
}

export async function getAssignedSubjectsForProfessor(
  professorId: number,
  collegeId: number = DEFAULT_COLLEGE_ID
): Promise<string[]> {
  const db = await getDb();
  if (!db) return [];

  const rows = await db
    .select({ subjectId: professorSubjects.subjectId })
    .from(professorSubjects)
    .where(
      and(
        eq(professorSubjects.collegeId, collegeId > 0 ? collegeId : DEFAULT_COLLEGE_ID),
        eq(professorSubjects.professorId, professorId)
      )
    );

  if (rows.length > 0) {
    return rows.map((r) => r.subjectId);
  }

  // Fallback for legacy professor rows whose JSON column hasn't been synced into `professor_subjects` yet
  const [stu] = await db
    .select({ professorSubjects: students.professorSubjects })
    .from(students)
    .where(eq(students.id, professorId))
    .limit(1);

  if (!stu?.professorSubjects) return [];
  try {
    const parsed = JSON.parse(stu.professorSubjects);
    if (Array.isArray(parsed)) {
      const cleaned = parsed
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((x) => x.trim());
      if (cleaned.length > 0) {
        await syncProfessorSubjectsInDb(professorId, collegeId, cleaned).catch(() => {});
      }
      return cleaned;
    }
  } catch {}
  return [];
}

export async function recordUserFileDownload(
  userId: number,
  fileId: number
): Promise<{ seenNoteVersion: number }> {
  const db = await getDb();
  if (!db || !Number.isInteger(userId) || userId <= 0) {
    return { seenNoteVersion: 0 };
  }

  await db
    .insert(fileDownloads)
    .values({
      userId,
      fileId,
      firstAt: new Date(),
      lastAt: new Date(),
      seenNoteVersion: 0,
    })
    .onDuplicateKeyUpdate({
      set: {
        lastAt: new Date(),
      },
    });

  const [row] = await db
    .select({ seenNoteVersion: fileDownloads.seenNoteVersion })
    .from(fileDownloads)
    .where(and(eq(fileDownloads.userId, userId), eq(fileDownloads.fileId, fileId)))
    .limit(1);

  return { seenNoteVersion: Number(row?.seenNoteVersion ?? 0) };
}

export async function markUserProfessorNoteSeen(
  userId: number,
  fileId: number,
  version: number
): Promise<void> {
  const db = await getDb();
  if (!db || !Number.isInteger(userId) || userId <= 0) return;

  const safeVer = Math.max(0, Math.floor(version));
  await db
    .insert(fileDownloads)
    .values({
      userId,
      fileId,
      firstAt: new Date(),
      lastAt: new Date(),
      seenNoteVersion: safeVer,
    })
    .onDuplicateKeyUpdate({
      set: {
        lastAt: new Date(),
        seenNoteVersion: sql`GREATEST(${fileDownloads.seenNoteVersion}, ${safeVer})`,
      },
    });
}

export async function getUserSeenNoteVersionsMap(
  userId: number,
  fileIds: number[]
): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  if (!Number.isInteger(userId) || userId <= 0 || fileIds.length === 0) return map;
  const db = await getDb();
  if (!db) return map;

  const rows = await db
    .select({
      fileId: fileDownloads.fileId,
      seenNoteVersion: fileDownloads.seenNoteVersion,
    })
    .from(fileDownloads)
    .where(and(eq(fileDownloads.userId, userId), inArray(fileDownloads.fileId, fileIds)));

  for (const r of rows) {
    map.set(r.fileId, Number(r.seenNoteVersion ?? 0));
  }
  return map;
}

export async function getPriorDownloaderIdsForFile(
  fileId: number,
  excludeUserId?: number
): Promise<number[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({ userId: fileDownloads.userId })
    .from(fileDownloads)
    .where(eq(fileDownloads.fileId, fileId));
  return rows
    .map((r) => r.userId)
    .filter((uid) => (excludeUserId ? uid !== excludeUserId : true));
}

export async function notifyProfessorNoteUpdated(
  payload: {
    fileId: number;
    collegeId: number;
    professorId: number;
    professorName: string;
    fileName: string;
    subject: string;
    version: number;
  },
  resolvePriorDownloaders: (
    fileId: number,
    excludeUserId?: number
  ) => Promise<number[]> = getPriorDownloaderIdsForFile
): Promise<number[]> {
  const priorDownloaderIds = await resolvePriorDownloaders(
    payload.fileId,
    payload.professorId
  );

  for (const listener of professorNoteListeners) {
    try {
      await listener({ ...payload, priorDownloaderIds });
    } catch (err: any) {
      console.warn("⚠️ [ProfNoteHook] Listener error:", err?.message || err);
    }
  }

  return priorDownloaderIds;
}

export async function getProfessorOwnContentWithStats(
  professorId: number,
  collegeId: number = DEFAULT_COLLEGE_ID,
  subjectFilter?: string
) {
  const db = await getDb();
  if (!db) return [];

  const conds: any[] = [
    eq(academicFiles.uploadedByStudentID, professorId),
    eq(academicFiles.source, "professor"),
    eq(academicFiles.collegeId, collegeId > 0 ? collegeId : DEFAULT_COLLEGE_ID),
  ];
  if (subjectFilter && subjectFilter !== "all") {
    conds.push(eq(academicFiles.subject, subjectFilter));
  }

  const rows = await db
    .select({
      id: academicFiles.id,
      collegeId: academicFiles.collegeId,
      fileName: academicFiles.fileName,
      title: academicFiles.title,
      fileType: academicFiles.fileType,
      subject: academicFiles.subject,
      courseCode: academicFiles.courseCode,
      year: academicFiles.year,
      semester: academicFiles.semester,
      academicYear: academicFiles.academicYear,
      lectureNumber: academicFiles.lectureNumber,
      description: academicFiles.description,
      kind: academicFiles.kind,
      youtubeId: academicFiles.youtubeId,
      professorNote: academicFiles.professorNote,
      professorNoteVersion: academicFiles.professorNoteVersion,
      views: academicFiles.views,
      downloads: academicFiles.downloads,
      status: academicFiles.status,
      isApproved: academicFiles.isApproved,
      deletedAt: academicFiles.deletedAt,
      deletedByRole: academicFiles.deletedByRole,
      createdAt: academicFiles.createdAt,
    })
    .from(academicFiles)
    .where(and(...conds))
    .orderBy(desc(academicFiles.createdAt));

  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const uniqueRows = await db
    .select({
      fileId: fileDownloads.fileId,
      uniqueStudentsCount: sql<number>`COUNT(DISTINCT ${fileDownloads.userId})`,
    })
    .from(fileDownloads)
    .where(inArray(fileDownloads.fileId, ids))
    .groupBy(fileDownloads.fileId);

  const uniqueMap = new Map<number, number>(
    uniqueRows.map((u) => [u.fileId, Number(u.uniqueStudentsCount ?? 0)])
  );

  // Strictly return aggregate numbers ONLY — NEVER expose any student names or IDs to professors!
  return rows.map((r) => ({
    ...r,
    uniqueStudentsCount: uniqueMap.get(r.id) ?? 0,
  }));
}

// ==================== Phase 3: Student Library (`مكتبتي`) Helpers ====================

/**
 * Reuses existing `studentCourses` and `userCourses` (falling back to `students.enrolledCourses` JSON)
 * without creating any duplicate course tables.
 */
export async function getStudentSelectedCoursesFromDb(
  studentDbId: number,
  collegeId: number = DEFAULT_COLLEGE_ID
): Promise<ResolvedSubjectInfo[]> {
  const db = await getDb();
  if (!db || !Number.isInteger(studentDbId) || studentDbId <= 0) return [];
  const safeCollegeId = collegeId > 0 ? collegeId : DEFAULT_COLLEGE_ID;

  const [scRows, ucRows, stuRows] = await Promise.all([
    db
      .select({ courseId: studentCourses.courseId })
      .from(studentCourses)
      .where(
        and(
          eq(studentCourses.collegeId, safeCollegeId),
          eq(studentCourses.studentId, String(studentDbId))
        )
      ),
    db
      .select({
        courseCode: userCourses.courseCode,
        courseName: userCourses.courseName,
      })
      .from(userCourses)
      .where(
        and(
          eq(userCourses.collegeId, safeCollegeId),
          eq(userCourses.studentID, studentDbId)
        )
      ),
    db
      .select({ enrolledCourses: students.enrolledCourses })
      .from(students)
      .where(eq(students.id, studentDbId))
      .limit(1),
  ]);

  const rawCandidates: string[] = [];
  for (const r of scRows) {
    if (r.courseId) rawCandidates.push(r.courseId);
  }
  for (const r of ucRows) {
    if (r.courseCode && r.courseName) {
      rawCandidates.push(`${r.courseCode} - ${r.courseName}`);
    } else if (r.courseName) {
      rawCandidates.push(r.courseName);
    } else if (r.courseCode) {
      rawCandidates.push(r.courseCode);
    }
  }
  if (rawCandidates.length === 0 && stuRows[0]?.enrolledCourses) {
    try {
      const parsed = JSON.parse(stuRows[0].enrolledCourses);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string" && item.trim()) rawCandidates.push(item.trim());
        }
      }
    } catch {}
  }

  const seenIds = new Set<string>();
  const resolved: ResolvedSubjectInfo[] = [];
  for (const raw of rawCandidates) {
    const meta = resolveSubjectMetadata(raw);
    const key = meta.id.toUpperCase();
    if (key === "UNKNOWN" || seenIds.has(key)) continue;
    seenIds.add(key);
    resolved.push(meta);
    if (resolved.length >= MAX_STUDENT_SELECTED_COURSES) break;
  }

  return resolved;
}

/**
 * Atomically syncs the student's selected courses (0..6) across BOTH existing tables:
 * `studentCourses` + `userCourses`, plus `students.enrolledCourses`.
 */
export async function syncStudentSelectedCoursesInDb(
  studentDbId: number,
  collegeId: number,
  rawSubjects: string[]
): Promise<ResolvedSubjectInfo[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const safeCollegeId = collegeId > 0 ? collegeId : DEFAULT_COLLEGE_ID;

  const seenIds = new Set<string>();
  const resolved: ResolvedSubjectInfo[] = [];
  for (const raw of rawSubjects) {
    const meta = resolveSubjectMetadata(raw);
    const key = meta.id.toUpperCase();
    if (key === "UNKNOWN" || seenIds.has(key)) continue;
    seenIds.add(key);
    resolved.push(meta);
  }
  if (resolved.length > MAX_STUDENT_SELECTED_COURSES) {
    throw new Error(`لا يمكنك اختيار أكثر من ${MAX_STUDENT_SELECTED_COURSES} مواد`);
  }

  await db.transaction(async (tx) => {
    await tx
      .select({ id: students.id })
      .from(students)
      .where(eq(students.id, studentDbId))
      .for("update");

    await tx
      .delete(studentCourses)
      .where(
        and(
          eq(studentCourses.collegeId, safeCollegeId),
          eq(studentCourses.studentId, String(studentDbId))
        )
      );

    await tx
      .delete(userCourses)
      .where(
        and(
          eq(userCourses.collegeId, safeCollegeId),
          eq(userCourses.studentID, studentDbId)
        )
      );

    if (resolved.length > 0) {
      await tx.insert(studentCourses).values(
        resolved.map((c) => ({
          collegeId: safeCollegeId,
          studentId: String(studentDbId),
          courseId: c.canonicalLabel,
          semester: c.semester ? c.semester.slice(0, 20) : null,
        }))
      );
      await tx.insert(userCourses).values(
        resolved.map((c) => ({
          collegeId: safeCollegeId,
          studentID: studentDbId,
          courseName: c.name,
          courseCode: c.code,
          semester: c.semester ? c.semester.slice(0, 20) : null,
        }))
      );
    }

    await tx
      .update(students)
      .set({
        enrolledCourses:
          resolved.length > 0
            ? JSON.stringify(resolved.map((c) => c.canonicalLabel))
            : null,
        onboardingCompleted: resolved.length > 0,
        coursesUpdatedAt: new Date(),
      } as any)
      .where(eq(students.id, studentDbId));
  });

  return resolved;
}

export async function recordStudentFileViewInDb(
  userId: number,
  fileId: number,
  collegeId: number = DEFAULT_COLLEGE_ID
): Promise<{ isFirstOpen: boolean }> {
  const db = await getDb();
  if (!db || !Number.isInteger(userId) || userId <= 0) {
    return { isFirstOpen: false };
  }
  const safeCollegeId = collegeId > 0 ? collegeId : DEFAULT_COLLEGE_ID;
  const now = new Date();

  const existing = await db
    .select({ id: fileViews.id })
    .from(fileViews)
    .where(and(eq(fileViews.userId, userId), eq(fileViews.fileId, fileId)))
    .limit(1);

  if (existing.length === 0) {
    await db
      .insert(fileViews)
      .values({
        collegeId: safeCollegeId,
        userId,
        fileId,
        firstOpenedAt: now,
        lastOpenedAt: now,
        openCount: 1,
      })
      .onDuplicateKeyUpdate({
        set: {
          lastOpenedAt: now,
          openCount: sql`${fileViews.openCount} + 1`,
        },
      });
    return { isFirstOpen: true };
  }

  await db
    .update(fileViews)
    .set({
      lastOpenedAt: now,
      openCount: sql`${fileViews.openCount} + 1`,
    })
    .where(and(eq(fileViews.userId, userId), eq(fileViews.fileId, fileId)));

  return { isFirstOpen: false };
}

export async function toggleStudentFileReviewedInDb(
  userId: number,
  fileId: number,
  collegeId: number = DEFAULT_COLLEGE_ID,
  forceReviewed?: boolean
): Promise<{ isReviewed: boolean }> {
  const db = await getDb();
  if (!db || !Number.isInteger(userId) || userId <= 0) {
    return { isReviewed: false };
  }
  const safeCollegeId = collegeId > 0 ? collegeId : DEFAULT_COLLEGE_ID;

  const existing = await db
    .select({ id: fileReviews.id })
    .from(fileReviews)
    .where(and(eq(fileReviews.userId, userId), eq(fileReviews.fileId, fileId)))
    .limit(1);

  const shouldBeReviewed =
    forceReviewed !== undefined ? forceReviewed : existing.length === 0;

  if (shouldBeReviewed) {
    if (existing.length === 0) {
      await db
        .insert(fileReviews)
        .values({
          collegeId: safeCollegeId,
          userId,
          fileId,
          reviewedAt: new Date(),
        })
        .onDuplicateKeyUpdate({ set: { reviewedAt: new Date() } });
    }
    return { isReviewed: true };
  }

  if (existing.length > 0) {
    await db
      .delete(fileReviews)
      .where(and(eq(fileReviews.userId, userId), eq(fileReviews.fileId, fileId)));
  }
  return { isReviewed: false };
}

export async function setStudentDataSaverInDb(
  userId: number,
  enabled: boolean
): Promise<boolean> {
  const db = await getDb();
  if (!db || !Number.isInteger(userId) || userId <= 0) return enabled;
  await db
    .update(students)
    .set({ dataSaverEnabled: enabled } as any)
    .where(eq(students.id, userId));
  return enabled;
}

export async function getStudentLibraryOverviewFromDb(
  userId: number,
  collegeId: number = DEFAULT_COLLEGE_ID
) {
  const db = await getDb();
  const safeCollegeId = collegeId > 0 ? collegeId : DEFAULT_COLLEGE_ID;
  if (!db || !Number.isInteger(userId) || userId <= 0) {
    return {
      subjects: [],
      lastViewedFile: null,
      dataSaverEnabled: false,
    };
  }

  const [selectedSubjects, stuRows, publicFiles, profLinks, viewedRows, reviewedRows, recentViews] =
    await Promise.all([
      getStudentSelectedCoursesFromDb(userId, safeCollegeId),
      db
        .select({ dataSaverEnabled: students.dataSaverEnabled })
        .from(students)
        .where(eq(students.id, userId))
        .limit(1),
      db
        .select({
          id: academicFiles.id,
          subject: academicFiles.subject,
          courseCode: academicFiles.courseCode,
          doctorName: academicFiles.doctorName,
          source: academicFiles.source,
        })
        .from(academicFiles)
        .where(
          and(
            eq(academicFiles.collegeId, safeCollegeId),
            eq(academicFiles.visibility, "public"),
            eq(academicFiles.isApproved, true),
            isNull(academicFiles.deletedAt)
          )
        ),
      db
        .select({
          subjectId: professorSubjects.subjectId,
          professorName: students.professorName,
          fullName: students.fullName,
        })
        .from(professorSubjects)
        .innerJoin(students, eq(professorSubjects.professorId, students.id))
        .where(
          and(
            eq(professorSubjects.collegeId, safeCollegeId),
            isNull(students.deletedAt)
          )
        ),
      db
        .select({ fileId: fileViews.fileId })
        .from(fileViews)
        .where(eq(fileViews.userId, userId)),
      db
        .select({ fileId: fileReviews.fileId })
        .from(fileReviews)
        .where(eq(fileReviews.userId, userId)),
      db
        .select({
          lastOpenedAt: fileViews.lastOpenedAt,
          fileId: academicFiles.id,
          fileName: academicFiles.fileName,
          title: academicFiles.title,
          subject: academicFiles.subject,
          courseCode: academicFiles.courseCode,
          fileSize: academicFiles.fileSize,
          mimeType: academicFiles.mimeType,
          kind: academicFiles.kind,
          youtubeId: academicFiles.youtubeId,
          source: academicFiles.source,
          uploaderRole: academicFiles.uploaderRole,
          doctorName: academicFiles.doctorName,
          professorNote: academicFiles.professorNote,
          professorNoteVersion: academicFiles.professorNoteVersion,
          uploadedByStudentID: academicFiles.uploadedByStudentID,
          fileUrl: academicFiles.fileUrl,
        })
        .from(fileViews)
        .innerJoin(academicFiles, eq(fileViews.fileId, academicFiles.id))
        .where(
          and(
            eq(fileViews.userId, userId),
            eq(academicFiles.collegeId, safeCollegeId),
            eq(academicFiles.visibility, "public"),
            eq(academicFiles.isApproved, true),
            isNull(academicFiles.deletedAt)
          )
        )
        .orderBy(desc(fileViews.lastOpenedAt))
        .limit(1),
    ]);

  const viewedSet = new Set<number>(viewedRows.map((v) => v.fileId));
  const reviewedSet = new Set<number>(reviewedRows.map((r) => r.fileId));

  const subjects = selectedSubjects.map((sub) => {
    const matchedFiles = publicFiles.filter((f) => doesFileMatchSubject(f, sub));
    const totalFilesCount = matchedFiles.length;
    let reviewedCount = 0;
    let unopenedCount = 0;
    for (const f of matchedFiles) {
      if (reviewedSet.has(f.id)) reviewedCount += 1;
      if (!viewedSet.has(f.id)) unopenedCount += 1;
    }

    // Resolve primary doctor name: prefer assigned professor in `professor_subjects`, then doctorName on professor files, then most common doctorName
    const assignedProf = profLinks.find((p) =>
      doesFileMatchSubject({ subject: p.subjectId }, sub)
    );
    let doctorName: string | null = assignedProf
      ? assignedProf.professorName || assignedProf.fullName
      : null;
    if (!doctorName) {
      const profFile = matchedFiles.find(
        (f) => f.source === "professor" && f.doctorName
      );
      if (profFile?.doctorName) {
        doctorName = profFile.doctorName;
      } else {
        const docCounts = new Map<string, number>();
        for (const f of matchedFiles) {
          if (f.doctorName && !f.doctorName.includes("عام")) {
            docCounts.set(f.doctorName, (docCounts.get(f.doctorName) ?? 0) + 1);
          }
        }
        let bestCount = 0;
        for (const [doc, cnt] of docCounts.entries()) {
          if (cnt > bestCount) {
            bestCount = cnt;
            doctorName = doc;
          }
        }
      }
    }

    const progressPercent =
      totalFilesCount > 0
        ? Math.min(100, Math.round((reviewedCount / totalFilesCount) * 100))
        : 0;

    return {
      ...sub,
      doctorName: doctorName ? formatProfessorBadgeLabel(doctorName) : null,
      totalFilesCount,
      reviewedCount,
      unopenedCount,
      hasNew: unopenedCount > 0,
      progressPercent,
    };
  });

  const lastRow = recentViews[0];
  let lastViewedFile = null;
  if (lastRow) {
    const resolvedSub = resolveSubjectMetadata(
      lastRow.courseCode || lastRow.subject
    );
    const isProf =
      lastRow.source === "professor" || lastRow.uploaderRole === "professor";
    lastViewedFile = {
      id: lastRow.fileId,
      fileName: lastRow.title || lastRow.fileName,
      fileUrl: lastRow.fileUrl,
      mimeType: lastRow.mimeType,
      fileSize: lastRow.fileSize,
      kind: lastRow.kind ?? "file",
      youtubeId: lastRow.youtubeId ?? null,
      source: lastRow.source,
      uploaderRole: lastRow.uploaderRole,
      professorNote: lastRow.professorNote ?? null,
      professorNoteVersion: Number(lastRow.professorNoteVersion ?? 0),
      doctorDisplayBadge: isProf
        ? formatProfessorBadgeLabel(lastRow.doctorName)
        : null,
      uploadedByStudentID: lastRow.uploadedByStudentID,
      subjectId: resolvedSub.id,
      subjectCode: resolvedSub.code,
      subjectName: resolvedSub.name,
      lastOpenedAt: lastRow.lastOpenedAt.toISOString(),
    };
  }

  return {
    subjects,
    lastViewedFile,
    dataSaverEnabled: Boolean(stuRows[0]?.dataSaverEnabled),
  };
}

export async function getSubjectLibraryContentFromDb(
  userId: number,
  collegeId: number,
  rawSubjectId: string,
  filters?: { year?: number; doctorName?: string }
) {
  const db = await getDb();
  const safeCollegeId = collegeId > 0 ? collegeId : DEFAULT_COLLEGE_ID;
  const subject = resolveSubjectMetadata(rawSubjectId);
  if (!db) {
    return {
      subject: { ...subject, isEnrolled: false },
      availableYears: [],
      availableDoctors: [],
      progress: { totalCount: 0, reviewedCount: 0, progressPercent: 0 },
      fromDoctor: [],
      summariesAndSheets: [],
      examsByYear: [],
      curriculum: [],
    };
  }

  const [selectedSubjects, rows, viewedRows, reviewedRows, favRows] =
    await Promise.all([
      getStudentSelectedCoursesFromDb(userId, safeCollegeId),
      db
        .select({
          id: academicFiles.id,
          fileName: academicFiles.fileName,
          title: academicFiles.title,
          fileType: academicFiles.fileType,
          subject: academicFiles.subject,
          courseCode: academicFiles.courseCode,
          doctorName: academicFiles.doctorName,
          year: academicFiles.year,
          semester: academicFiles.semester,
          academicYear: academicFiles.academicYear,
          description: academicFiles.description,
          lectureNumber: academicFiles.lectureNumber,
          fileSize: academicFiles.fileSize,
          fileUrl: academicFiles.fileUrl,
          mimeType: academicFiles.mimeType,
          views: academicFiles.views,
          downloads: academicFiles.downloads,
          source: academicFiles.source,
          uploaderRole: academicFiles.uploaderRole,
          kind: academicFiles.kind,
          youtubeId: academicFiles.youtubeId,
          professorNote: academicFiles.professorNote,
          professorNoteVersion: academicFiles.professorNoteVersion,
          uploadedByStudentID: academicFiles.uploadedByStudentID,
          createdAt: academicFiles.createdAt,
          uploaderProfName: students.professorName,
        })
        .from(academicFiles)
        .leftJoin(students, eq(academicFiles.uploadedByStudentID, students.id))
        .where(
          and(
            eq(academicFiles.collegeId, safeCollegeId),
            eq(academicFiles.visibility, "public"),
            eq(academicFiles.isApproved, true),
            isNull(academicFiles.deletedAt)
          )
        )
        .orderBy(desc(academicFiles.createdAt)),
      db
        .select({ fileId: fileViews.fileId })
        .from(fileViews)
        .where(eq(fileViews.userId, userId)),
      db
        .select({ fileId: fileReviews.fileId })
        .from(fileReviews)
        .where(eq(fileReviews.userId, userId)),
      db
        .select({ fileId: favorites.fileID })
        .from(favorites)
        .where(eq(favorites.studentID, userId)),
    ]);

  const isEnrolled = selectedSubjects.some(
    (s) => s.id.toUpperCase() === subject.id.toUpperCase()
  );

  const subjectRows = rows.filter((r) => doesFileMatchSubject(r, subject));
  const seenNoteMap = await getUserSeenNoteVersionsMap(
    userId,
    subjectRows.map((r) => r.id)
  );
  const viewedSet = new Set<number>(viewedRows.map((v) => v.fileId));
  const reviewedSet = new Set<number>(reviewedRows.map((r) => r.fileId));
  const favSet = new Set<number>(favRows.map((f) => f.fileId));

  // Overall progress for the subject across all its approved items
  const totalCount = subjectRows.length;
  let reviewedCount = 0;
  const yearsSet = new Set<number>();
  const doctorsSet = new Set<string>();

  for (const r of subjectRows) {
    if (reviewedSet.has(r.id)) reviewedCount += 1;
    if (Number.isInteger(r.year) && r.year > 1990) yearsSet.add(r.year);
    const doc = (r.uploaderProfName || r.doctorName || "").trim();
    if (doc) doctorsSet.add(doc);
  }

  const availableYears = Array.from(yearsSet).sort((a, b) => b - a);
  const availableDoctors = Array.from(doctorsSet).sort((a, b) =>
    a.localeCompare(b, "ar")
  );

  // Apply lightweight Year / Doctor filters
  const filteredRows = subjectRows.filter((r) => {
    if (filters?.year !== undefined && r.year !== filters.year) return false;
    if (filters?.doctorName) {
      const doc = (r.uploaderProfName || r.doctorName || "").trim();
      if (doc !== filters.doctorName.trim()) return false;
    }
    return true;
  });

  const enrich = (r: (typeof filteredRows)[number]) => {
    const isProf = r.source === "professor" || r.uploaderRole === "professor";
    return {
      id: r.id,
      fileName: r.title || r.fileName,
      rawFileName: r.fileName,
      fileType: r.fileType,
      subject: r.subject,
      courseCode: r.courseCode,
      doctorName: r.doctorName,
      year: r.year,
      semester: r.semester,
      academicYear: r.academicYear,
      description: r.description,
      lectureNumber: r.lectureNumber,
      fileSize: r.fileSize,
      fileUrl: r.fileUrl,
      mimeType: r.mimeType,
      views: r.views,
      downloads: r.downloads,
      source: r.source,
      uploaderRole: r.uploaderRole,
      kind: r.kind ?? "file",
      youtubeId: r.youtubeId ?? null,
      professorNote: r.professorNote ?? null,
      professorNoteVersion: Number(r.professorNoteVersion ?? 0),
      seenNoteVersion: seenNoteMap.get(r.id) ?? 0,
      // Phase 2 strict rule: `د. {الاسم}` ONLY on professor content; student files have NO badge/uploader name
      uploadedBy: null,
      doctorDisplayBadge: isProf
        ? formatProfessorBadgeLabel(r.uploaderProfName || r.doctorName)
        : null,
      uploadedByStudentID: r.uploadedByStudentID,
      isViewed: viewedSet.has(r.id),
      isReviewed: reviewedSet.has(r.id),
      isFavorite: favSet.has(r.id),
      createdAt: r.createdAt.toISOString(),
    };
  };

  const enrichedAll = filteredRows.map(enrich);

  // Tab 1: من الدكتور — professor files, videos & notes
  const fromDoctor = enrichedAll.filter(
    (f) => f.source === "professor" || f.uploaderRole === "professor"
  );

  // Tab 2: ملخصات وشيتات — student summaries & sheets
  const summariesAndSheets = enrichedAll.filter(
    (f) =>
      f.source !== "professor" &&
      f.uploaderRole !== "professor" &&
      f.fileType === "summary"
  );

  // Tab 3: نصفي ونهائي — grouped by Year, newest first
  const examItems = enrichedAll.filter(
    (f) => f.fileType === "exam_mid" || f.fileType === "exam_final"
  );
  const examsByYearMap = new Map<number, typeof enrichedAll>();
  for (const ex of examItems) {
    const yr = ex.year || new Date().getFullYear();
    const list = examsByYearMap.get(yr) ?? [];
    list.push(ex);
    examsByYearMap.set(yr, list);
  }
  const examsByYear = Array.from(examsByYearMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([year, items]) => ({ year, items }));

  // Tab 4: المنهج — syllabus / curriculum items
  const curriculum = enrichedAll.filter((f) => f.fileType === "curriculum");

  const progressPercent =
    totalCount > 0
      ? Math.min(100, Math.round((reviewedCount / totalCount) * 100))
      : 0;

  return {
    subject: { ...subject, isEnrolled },
    availableYears,
    availableDoctors,
    progress: {
      totalCount,
      reviewedCount,
      progressPercent,
    },
    fromDoctor,
    summariesAndSheets,
    examsByYear,
    curriculum,
  };
}
