import { int, mysqlEnum, mysqlTable, text, timestamp, varchar, boolean, index, uniqueIndex } from "drizzle-orm/mysql-core";

export const DEFAULT_COLLEGE_ID = 1;
export const DEFAULT_COLLEGE_SEED = {
  id: DEFAULT_COLLEGE_ID,
  slug: "it-gharyan",
  code: "IT-GHARYAN",
  nameAr: "كلية تقنية المعلومات - غريان",
  nameEn: "Faculty of Information Technology - Gharyan",
  isActive: true,
} as const;

/**
 * Colleges / Tenants table (Multi-college foundation; starts with IT Gharyan id=1)
 */
export const colleges = mysqlTable("colleges", {
  id: int("id").autoincrement().primaryKey(),
  slug: varchar("slug", { length: 64 }).notNull().unique(),
  code: varchar("code", { length: 32 }).notNull().unique(),
  nameAr: varchar("nameAr", { length: 255 }).notNull(),
  nameEn: varchar("nameEn", { length: 255 }),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type College = typeof colleges.$inferSelect;
export type InsertCollege = typeof colleges.$inferInsert;

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  googleId: varchar("googleId", { length: 128 }).unique(), // For Google-specific ID
  name: text("name"),
  email: varchar("email", { length: 320 }).unique(),
  avatarUrl: text("avatarUrl"),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Student table for academic platform
 */
export const students = mysqlTable('students', {
  id: int('id').primaryKey().autoincrement(),
  collegeId: int('collegeId').default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  studentID: varchar('studentID', { length: 50 }), // 8-digit string unique per college via (collegeId, studentID); NULL for professors or archived/rejected accounts
  teacherUsername: varchar('teacherUsername', { length: 64 }).unique(), // Unique handle for professors; NULL for students or archived accounts
  googleId: varchar('googleId', { length: 255 }).unique(), // Immutable Google OIDC `sub` (students only)
  archivedStudentID: varchar('archivedStudentID', { length: 50 }), // Preserves original studentID after rejection/soft-delete so unique studentID is freed
  archivedEmail: varchar('archivedEmail', { length: 320 }), // Preserves original email after rejection/soft-delete so unique email is freed
  archivedTeacherUsername: varchar('archivedTeacherUsername', { length: 64 }), // Preserves original teacherUsername after soft-delete/rejection
  archivedGoogleId: varchar('archivedGoogleId', { length: 255 }), // Preserves original googleId after soft-delete/rejection
  passwordHash: varchar('passwordHash', { length: 255 }),
  passwordChangedAt: timestamp("passwordChangedAt", { fsp: 3 }),
  mustChangePassword: boolean("mustChangePassword").default(false).notNull(),
  termsAcceptedAt: timestamp("termsAcceptedAt"),
  termsVersion: varchar("termsVersion", { length: 20 }),
  fullName: varchar('fullName', { length: 255 }).notNull(),
  role: mysqlEnum('role', ['student', 'professor', 'moderator', 'admin']).default('student').notNull(),
  isModerator: boolean("isModerator").default(false).notNull(),
  moderatorPermissions: text('moderatorPermissions'), // JSON representation of permissions
  email: varchar('email', { length: 320 }).unique(), // Optional for professors (NULL allowed); students keep existing policy
  avatarUrl: text("avatarUrl"),
  resetToken: varchar("resetToken", { length: 255 }),
  resetTokenExpiry: timestamp("resetTokenExpiry"),
  securityQuestion: text("securityQuestion"),
  securityAnswerHash: varchar("securityAnswerHash", { length: 255 }),
  failedAttempts: int("failedAttempts").default(0).notNull(),
  lockoutUntil: timestamp("lockoutUntil"),
  enrolledCourses: text("enrolledCourses"), // Storing as JSON string or comma-separated for compatibility
  coursesUpdatedAt: timestamp("coursesUpdatedAt"),
  lastInteractionAt: timestamp("lastInteractionAt").defaultNow(),
  isAccountLocked: boolean("isAccountLocked").default(false).notNull(),
  deletedAt: timestamp("deletedAt"),
  petals: int("petals").default(0).notNull(),
  verificationStatus: mysqlEnum('verificationStatus', ['PENDING', 'VERIFIED', 'REJECTED']).default('PENDING').notNull(),
  registrationStatus: mysqlEnum('registrationStatus', ['pending', 'approved', 'rejected', 'suspended']).default('pending').notNull(),
  isApproved: boolean("isApproved").default(false).notNull(),
  approvedAt: timestamp("approvedAt"),
  approvedBy: int("approvedBy").references((): any => students.id, { onDelete: "set null" }), // ID of admin/moderator
  rejectionReason: text("rejectionReason"),
  lastLoginAt: timestamp("lastLoginAt"),
  onboardingCompleted: boolean("onboardingCompleted").default(false).notNull(),
  professorName: varchar("professorName", { length: 255 }),
  professorSubjects: text("professorSubjects"),
  professorOnboardingCompleted: boolean("professorOnboardingCompleted").default(false).notNull(),
  consecutiveApprovedUploads: int("consecutiveApprovedUploads").default(0).notNull(),
  isTrustedUploader: boolean("isTrustedUploader").default(false).notNull(),
  dataSaverEnabled: boolean("dataSaverEnabled").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  professorNameIdx: index("professor_name_idx").on(table.professorName),
  collegeStudentIdUq: uniqueIndex("college_student_id_uq").on(table.collegeId, table.studentID),
  collegeRegStatusIdx: index("college_reg_status_idx").on(table.collegeId, table.registrationStatus, table.deletedAt),
}));

export type Student = typeof students.$inferSelect;
export type InsertStudent = typeof students.$inferInsert;

/**
 * Academic files table
 */
export const academicFiles = mysqlTable("academicFiles", {
  id: int("id").autoincrement().primaryKey(),
  collegeId: int("collegeId").default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  fileName: varchar("fileName", { length: 255 }).notNull(),
  fileType: varchar("fileType", { length: 50 }).notNull(), // "exam", "summary", "curriculum", "other"
  subject: varchar("subject", { length: 255 }).notNull(),
  courseCode: varchar("courseCode", { length: 20 }),
  doctorName: varchar("doctorName", { length: 255 }),
  year: int("year").notNull(),
  semester: varchar("semester", { length: 50 }),
  description: text("description"),
  uploadedByStudentID: int("uploadedByStudentID").notNull().references(() => students.id, { onDelete: "restrict" }),
  fileKey: varchar("fileKey", { length: 255 }).notNull(), // S3 storage key
  fileUrl: varchar("fileUrl", { length: 512 }).notNull(), // S3 presigned URL or storage path
  fileHash: varchar("fileHash", { length: 64 }).unique(),
  fileSize: int("fileSize").notNull(),
  lectureNumber: int("lectureNumber"),
  academicYear: varchar("academicYear", { length: 20 }),
  mimeType: varchar("mimeType", { length: 100 }).notNull(),
  views: int("views").default(0).notNull(),
  downloads: int("downloads").default(0).notNull(),
  isApproved: boolean("isApproved").default(false).notNull(),
  reportsCount: int("reportsCount").default(0).notNull(),
  deletedAt: timestamp("deletedAt"),
  deletedBy: int("deletedBy").references(() => students.id, { onDelete: "set null" }),
  deletedByRole: mysqlEnum("deletedByRole", ["student", "professor", "moderator", "admin"]),
  deletionReason: varchar("deletionReason", { length: 500 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  status: mysqlEnum("status", ["uploading", "processing", "ready", "failed", "pending", "approved", "rejected", "flagged"]).default("pending").notNull(),
  approvedAt: timestamp("approvedAt"),
  approvedBy: int("approvedBy").references(() => students.id, { onDelete: "set null" }),
  rejectedAt: timestamp("rejectedAt"),
  rejectedBy: int("rejectedBy").references(() => students.id, { onDelete: "set null" }),
  rejectionReason: text("rejectionReason"),
  failReason: text("failReason"),
  title: varchar("title", { length: 255 }),
  abstract: text("abstract"),
  keywords: text("keywords"),
  language: varchar("language", { length: 50 }),
  pages: int("pages"),
  extractedText: text("extractedText"),
  citationCount: int("citationCount").default(0).notNull(),
  version: int("version").default(1).notNull(),
  parentFileId: int("parentFileId").references((): any => academicFiles.id, { onDelete: "set null" }),
  visibility: mysqlEnum("visibility", ["public", "unlisted", "private"]).default("public").notNull(),
  source: mysqlEnum("source", ["student", "professor"]).default("student").notNull(),
  kind: mysqlEnum("kind", ["file", "video"]).default("file").notNull(),
  youtubeId: varchar("youtubeId", { length: 16 }),
  professorNote: varchar("professorNote", { length: 500 }),
  professorNoteVersion: int("professorNoteVersion").default(0).notNull(),
  uploaderRole: mysqlEnum("uploaderRole", ["student", "professor", "moderator", "admin"]).default("student").notNull(),
  aiProcessedAt: timestamp("aiProcessedAt"),
}, (table) => ({
  courseCodeIdx: index("courseCode_idx").on(table.courseCode),
  uploaderIdx: index("uploader_idx").on(table.uploadedByStudentID),
  fileHashIdx: index("fileHash_idx").on(table.fileHash),
  deletedAtIdx: index("deletedAt_idx").on(table.deletedAt),
  searchIdx: index("idx_academic_files_search").on(table.subject, table.year, table.fileType),
  statusIdx: index("status_idx").on(table.status),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
  sourceIdx: index("source_idx").on(table.source),
  collegeStatusVisibilityIdx: index("college_status_visibility_idx").on(table.collegeId, table.status, table.visibility, table.deletedAt),
  collegeSearchIdx: index("college_search_idx").on(table.collegeId, table.subject, table.year, table.fileType),
}));

export type AcademicFile = typeof academicFiles.$inferSelect;
export type InsertAcademicFile = typeof academicFiles.$inferInsert;

/**
 * File votes table for ranking quality content
 */
export const fileVotes = mysqlTable("fileVotes", {
  id: int("id").autoincrement().primaryKey(),
  fileID: int("fileID").notNull().references(() => academicFiles.id, { onDelete: 'cascade' }),
  studentID: int("studentID").notNull().references(() => students.id, { onDelete: 'cascade' }),
  voteType: int("voteType").notNull(), // 1 for upvote, -1 for downvote
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type FileVote = typeof fileVotes.$inferSelect;
export type InsertFileVote = typeof fileVotes.$inferInsert;

/**
 * File reports table — enforces 1 report per student per file via unique index
 */
export const fileReports = mysqlTable("fileReports", {
  id: int("id").autoincrement().primaryKey(),
  fileId: int("fileId").notNull().references(() => academicFiles.id, { onDelete: "cascade" }),
  studentId: int("studentId").notNull().references(() => students.id, { onDelete: "cascade" }),
  reasonCategory: mysqlEnum("reasonCategory", ["wrong_subject", "wrong_year", "unreadable", "duplicate", "inappropriate", "other"]).default("other").notNull(),
  details: varchar("details", { length: 500 }),
  reason: varchar("reason", { length: 500 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  fileStudentReportUq: uniqueIndex("file_student_report_uq").on(table.fileId, table.studentId),
  fileIdIdx: index("file_reports_file_idx").on(table.fileId),
}));

export type FileReport = typeof fileReports.$inferSelect;
export type InsertFileReport = typeof fileReports.$inferInsert;

/**
 * Comments table for student feedback
 */
export const comments = mysqlTable("comments", {
  id: int("id").autoincrement().primaryKey(),
  content: varchar("content", { length: 500 }).notNull(),
  fileId: int("fileId").notNull().references(() => academicFiles.id, { onDelete: 'cascade' }),
  studentId: int("studentId").notNull().references(() => students.id, { onDelete: 'cascade' }),
  parentId: int("parentId").references((): any => comments.id, { onDelete: 'cascade' }),
  isDeleted: boolean("isDeleted").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  fileIdIdx: index("fileId_idx").on(table.fileId),
  parentIdIdx: index("parentId_idx").on(table.parentId),
}));

export type Comment = typeof comments.$inferSelect;
export type InsertComment = typeof comments.$inferInsert;

/**
 * Favorites table
 */
export const favorites = mysqlTable("favorites", {
  id: int("id").autoincrement().primaryKey(),
  studentID: int("studentID").notNull().references(() => students.id, { onDelete: 'cascade' }),
  fileID: int("fileID").notNull().references(() => academicFiles.id, { onDelete: 'cascade' }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Favorite = typeof favorites.$inferSelect;
export type InsertFavorite = typeof favorites.$inferInsert;

/**
 * Semester votes table to track system resets
 */
export const semesterVotes = mysqlTable("semesterVotes", {
  id: int("id").autoincrement().primaryKey(),
  studentID: int("studentID").notNull().references(() => students.id, { onDelete: 'cascade' }),
  voteDate: timestamp("voteDate").defaultNow().notNull(),
  isNewSemester: boolean("isNewSemester").notNull(),
});

export type SemesterVote = typeof semesterVotes.$inferSelect;
export type InsertSemesterVote = typeof semesterVotes.$inferInsert;

/**
 * Detailed user courses table for add/drop management
 */
export const userCourses = mysqlTable("userCourses", {
  id: int("id").autoincrement().primaryKey(),
  collegeId: int("collegeId").default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  studentID: int("studentID").notNull().references(() => students.id, { onDelete: 'cascade' }),
  courseName: varchar("courseName", { length: 255 }).notNull(),
  courseCode: varchar("courseCode", { length: 50 }),
  semester: varchar("semester", { length: 20 }),
  addedAt: timestamp("addedAt").defaultNow().notNull(),
}, (table) => ({
  collegeStudentIdx: index("user_courses_college_student_idx").on(table.collegeId, table.studentID),
}));

export type UserCourse = typeof userCourses.$inferSelect;
export type InsertUserCourse = typeof userCourses.$inferInsert;

/**
 * Student Courses mapping table
 */
export const studentCourses = mysqlTable("studentCourses", {
  id: int("id").autoincrement().primaryKey(),
  collegeId: int("collegeId").default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  studentId: varchar("studentId", { length: 50 }).notNull(),
  courseId: varchar("courseId", { length: 255 }).notNull(),
  addedAt: timestamp("addedAt").defaultNow().notNull(),
  semester: varchar("semester", { length: 20 }),
  academicYear: varchar("academicYear", { length: 20 }),
}, (table) => ({
  uniqueMapping: index("student_course_idx").on(table.collegeId, table.studentId, table.courseId),
}));

export type StudentCourse = typeof studentCourses.$inferSelect;
export type InsertStudentCourse = typeof studentCourses.$inferInsert;

/**
 * Login Attempts for security
 */
export const loginAttempts = mysqlTable("loginAttempts", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 320 }).notNull(),
  ipAddress: varchar("ipAddress", { length: 45 }),
  attemptedAt: timestamp("attemptedAt").defaultNow().notNull(),
  wasSuccessful: boolean("wasSuccessful").notNull(),
});

export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type InsertLoginAttempt = typeof loginAttempts.$inferInsert;

/**
 * Semesters tracking table
 */
export const semesters = mysqlTable("semesters", {
  id: int("id").autoincrement().primaryKey(),
  collegeId: int("collegeId").default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  name: varchar("name", { length: 50 }).notNull(),
  startDate: timestamp("startDate").defaultNow().notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  consensusReached: boolean("consensusReached").default(false).notNull(),
}, (table) => ({
  collegeActiveIdx: index("semesters_college_active_idx").on(table.collegeId, table.isActive),
}));

export type Semester = typeof semesters.$inferSelect;
export type InsertSemester = typeof semesters.$inferInsert;

/**
 * Notifications table for internal interaction
 */
export const notifications = mysqlTable("notifications", {
  id: int("id").autoincrement().primaryKey(),
  studentId: int("studentId").notNull().references(() => students.id, { onDelete: 'cascade' }),
  type: mysqlEnum("type", ["system", "file_approved", "file_rejected", "mention", "new_follower", "review_reply"]).default("system").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  body: text("body").notNull(),
  data: text("data"), // JSON
  isRead: boolean("isRead").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  studentIdIdx: index("studentId_idx").on(table.studentId),
  isReadIdx: index("isRead_idx").on(table.isRead),
}));

export type Notification = typeof notifications.$inferSelect;
export type InsertNotification = typeof notifications.$inferInsert;

/**
 * Announcements table for system-wide notices
 */
export const announcements = mysqlTable("announcements", {
  id: int("id").autoincrement().primaryKey(),
  collegeId: int("collegeId").default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  title: varchar("title", { length: 255 }),
  content: text("content").notNull(),
  createdBy: int("createdBy").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  targetAudience: mysqlEnum("targetAudience", ["all", "students", "moderators"]).default("all").notNull(),
  tone: mysqlEnum("tone", ["neutral", "sage", "sky", "amber", "rose"]).default("neutral").notNull(),
  sticker: varchar("sticker", { length: 16 }),
  imageKey: varchar("imageKey", { length: 512 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  collegeActiveIdx: index("announcements_college_active_idx").on(table.collegeId, table.isActive),
}));

export type Announcement = typeof announcements.$inferSelect;
export type InsertAnnouncement = typeof announcements.$inferInsert;

/**
 * Background jobs for AI analysis
 */
export const aiJobs = mysqlTable("aiJobs", {
  id: int("id").autoincrement().primaryKey(),
  fileId: int("fileId").notNull().references(() => academicFiles.id, { onDelete: 'cascade' }),
  status: mysqlEnum("status", ["pending", "processing", "completed", "failed"]).default("pending").notNull(),
  attempts: int("attempts").default(0).notNull(),
  errorReason: text("errorReason"),
  lockedAt: timestamp("lockedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  statusIdx: index("status_idx").on(table.status),
}));

export type AiJob = typeof aiJobs.$inferSelect;
export type InsertAiJob = typeof aiJobs.$inferInsert;

/**
 * Admin Notifications table for admin dashboard alerts
 */
export const adminNotifications = mysqlTable("adminNotifications", {
  id: int("id").autoincrement().primaryKey(),
  type: mysqlEnum("type", ["NEW_STUDENT", "NEW_FILE", "SYSTEM_ERROR"]).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  message: text("message").notNull(),
  referenceId: varchar("referenceId", { length: 50 }),
  isRead: boolean("isRead").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  isReadIdx: index("isRead_idx").on(table.isRead),
}));

export type AdminNotification = typeof adminNotifications.$inferSelect;
export type InsertAdminNotification = typeof adminNotifications.$inferInsert;

/**
 * Collections table
 */
export const collections = mysqlTable("collections", {
  id: int("id").autoincrement().primaryKey(),
  studentId: int("studentId").notNull().references(() => students.id, { onDelete: 'cascade' }),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  isPublic: boolean("isPublic").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Collection = typeof collections.$inferSelect;
export type InsertCollection = typeof collections.$inferInsert;

export const collectionItems = mysqlTable("collectionItems", {
  id: int("id").autoincrement().primaryKey(),
  collectionId: int("collectionId").notNull().references(() => collections.id, { onDelete: 'cascade' }),
  fileId: int("fileId").notNull().references(() => academicFiles.id, { onDelete: 'cascade' }),
  addedAt: timestamp("addedAt").defaultNow().notNull(),
});

export type CollectionItem = typeof collectionItems.$inferSelect;
export type InsertCollectionItem = typeof collectionItems.$inferInsert;

/**
 * Reviews table
 */
export const reviews = mysqlTable("reviews", {
  id: int("id").autoincrement().primaryKey(),
  fileId: int("fileId").notNull().references(() => academicFiles.id, { onDelete: 'cascade' }),
  studentId: int("studentId").notNull().references(() => students.id, { onDelete: 'cascade' }),
  rating: int("rating").notNull(), // 1 to 5
  comment: text("comment"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Review = typeof reviews.$inferSelect;
export type InsertReview = typeof reviews.$inferInsert;

/**
 * Citations table
 */
export const citations = mysqlTable("citations", {
  id: int("id").autoincrement().primaryKey(),
  citingFileId: int("citingFileId").notNull().references(() => academicFiles.id, { onDelete: 'cascade' }),
  citedFileId: int("citedFileId").notNull().references(() => academicFiles.id, { onDelete: 'cascade' }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Citation = typeof citations.$inferSelect;
export type InsertCitation = typeof citations.$inferInsert;

/**
 * API Keys table
 */
export const apiKeys = mysqlTable("apiKeys", {
  id: int("id").autoincrement().primaryKey(),
  studentId: int("studentId").notNull().references(() => students.id, { onDelete: 'cascade' }),
  keyHash: varchar("keyHash", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  lastUsedAt: timestamp("lastUsedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ApiKey = typeof apiKeys.$inferSelect;
export type InsertApiKey = typeof apiKeys.$inferInsert;
export const professorInviteCodes = mysqlTable('professorInviteCodes', {
  id: int('id').autoincrement().primaryKey(),
  collegeId: int('collegeId').default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  // Legacy column kept nullable for non-destructive migration; new invites store NULL here and store ONLY codeHash.
  code: varchar('code', { length: 20 }).unique(),
  codeHash: varchar('codeHash', { length: 64 }).unique(),
  codePrefix: varchar('codePrefix', { length: 24 }),
  status: mysqlEnum('status', ['active', 'used', 'revoked']).notNull().default('active'),
  expiresAt: timestamp('expiresAt'),
  createdByAdmin: varchar('createdByAdmin', { length: 64 }),
  usedByStudentId: int('usedByStudentId').references(() => students.id, { onDelete: 'set null' }),
  createdAt: timestamp('createdAt').defaultNow().notNull(),
  usedAt: timestamp('usedAt'),
  revokedAt: timestamp('revokedAt'),
  hiddenAt: timestamp('hiddenAt'),
}, (table) => ({
  collegeStatusIdx: index("invite_codes_college_status_idx").on(table.collegeId, table.status),
}));

export type ProfessorInviteCode = typeof professorInviteCodes.$inferSelect;
export type InsertProfessorInviteCode = typeof professorInviteCodes.$inferInsert;

/**
 * Persistent Admin 2FA state table (survives Render sleep/restarts):
 * - stateKey="totp:last_accepted_timestep" -> last accepted 30s TOTP timeStep
 * - stateKey="backup_code_used:<sha256>"   -> consumed single-use backup code hash
 */
export const adminAuthState = mysqlTable("adminAuthState", {
  id: int("id").autoincrement().primaryKey(),
  stateKey: varchar("stateKey", { length: 128 }).notNull().unique(),
  stateValue: text("stateValue").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AdminAuthState = typeof adminAuthState.$inferSelect;
export type InsertAdminAuthState = typeof adminAuthState.$inferInsert;

/**
 * Phase 0: Per-college application & exam upload policy settings (`app_settings`).
 */
export const appSettings = mysqlTable("app_settings", {
  supportContact: varchar("supportContact", { length: 500 }),
  id: int("id").autoincrement().primaryKey(),
  collegeId: int("collegeId").default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  currentAcademicYear: varchar("currentAcademicYear", { length: 20 }).default("2025-2026").notNull(),
  currentTerm: varchar("currentTerm", { length: 50 }).default("Spring").notNull(),
  allowCurrentTermExams: boolean("allowCurrentTermExams").default(false).notNull(),
  trustedUploaderThreshold: int("trustedUploaderThreshold").default(5).notNull(),
  updatedBy: varchar("updatedBy", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  collegeUq: uniqueIndex("app_settings_college_uq").on(table.collegeId),
}));

export type AppSettings = typeof appSettings.$inferSelect;
export type InsertAppSettings = typeof appSettings.$inferInsert;

/**
 * Phase 0: Content takedown requests (`takedown_requests`) submitted via `/takedown`.
 */
export const takedownRequests = mysqlTable("takedown_requests", {
  id: int("id").autoincrement().primaryKey(),
  collegeId: int("collegeId").default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  requesterName: varchar("requesterName", { length: 150 }).notNull(),
  requesterRole: mysqlEnum("requesterRole", ["professor", "administration", "rights_holder", "student", "other"]).notNull(),
  targetReference: varchar("targetReference", { length: 500 }).notNull(),
  fileId: int("fileId").references(() => academicFiles.id, { onDelete: "set null" }),
  reason: text("reason").notNull(),
  contactInfo: varchar("contactInfo", { length: 255 }).notNull(),
  status: mysqlEnum("status", ["new", "in_progress", "resolved"]).default("new").notNull(),
  adminNotes: varchar("adminNotes", { length: 1000 }),
  resolvedBy: varchar("resolvedBy", { length: 64 }),
  resolvedAt: timestamp("resolvedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  collegeStatusCreatedIdx: index("takedown_college_status_created_idx").on(table.collegeId, table.status, table.createdAt),
  fileIdIdx: index("takedown_file_id_idx").on(table.fileId),
}));

export type TakedownRequest = typeof takedownRequests.$inferSelect;
export type InsertTakedownRequest = typeof takedownRequests.$inferInsert;

/**
 * Phase 1: Administrative & Moderation Audit Log (`audit_log`).
 */
export const auditLog = mysqlTable("audit_log", {
  id: int("id").autoincrement().primaryKey(),
  collegeId: int("collegeId").default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  actorId: int("actorId").references(() => students.id, { onDelete: "set null" }),
  action: varchar("action", { length: 80 }).notNull(),
  entityType: varchar("entityType", { length: 50 }).notNull(),
  entityId: varchar("entityId", { length: 64 }).notNull(),
  meta: text("meta"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  collegeCreatedIdx: index("audit_college_created_idx").on(table.collegeId, table.createdAt),
  actionEntityIdx: index("audit_action_entity_idx").on(table.action, table.entityType),
}));

export type AuditLogEntry = typeof auditLog.$inferSelect;
export type InsertAuditLogEntry = typeof auditLog.$inferInsert;

/**
 * Phase 2: Assigned subjects per professor (`professor_subjects`).
 */
export const professorSubjects = mysqlTable("professor_subjects", {
  id: int("id").autoincrement().primaryKey(),
  collegeId: int("collegeId").default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  professorId: int("professorId").notNull().references(() => students.id, { onDelete: "cascade" }),
  subjectId: varchar("subjectId", { length: 255 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  profSubjectUq: uniqueIndex("professor_subjects_uq").on(table.collegeId, table.professorId, table.subjectId),
  profIdx: index("professor_subjects_prof_idx").on(table.professorId),
}));

export type ProfessorSubjectRow = typeof professorSubjects.$inferSelect;
export type InsertProfessorSubjectRow = typeof professorSubjects.$inferInsert;

/**
 * Phase 2: Per-user file/video download & seen professor-note tracker (`file_downloads`).
 */
export const fileDownloads = mysqlTable("file_downloads", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().references(() => students.id, { onDelete: "cascade" }),
  fileId: int("fileId").notNull().references(() => academicFiles.id, { onDelete: "cascade" }),
  firstAt: timestamp("firstAt").defaultNow().notNull(),
  lastAt: timestamp("lastAt").defaultNow().notNull(),
  seenNoteVersion: int("seenNoteVersion").default(0).notNull(),
}, (table) => ({
  userFileUq: uniqueIndex("file_downloads_user_file_uq").on(table.userId, table.fileId),
  fileIdx: index("file_downloads_file_idx").on(table.fileId),
}));

export type FileDownloadRow = typeof fileDownloads.$inferSelect;
export type InsertFileDownloadRow = typeof fileDownloads.$inferInsert;

/**
 * Phase 3: Per-student file view history (`file_views`) for "تابع من حيث توقفت" and "جديد" indicators.
 */
export const fileViews = mysqlTable("file_views", {
  id: int("id").autoincrement().primaryKey(),
  collegeId: int("collegeId").default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  userId: int("userId").notNull().references(() => students.id, { onDelete: "cascade" }),
  fileId: int("fileId").notNull().references(() => academicFiles.id, { onDelete: "cascade" }),
  firstOpenedAt: timestamp("firstOpenedAt").defaultNow().notNull(),
  lastOpenedAt: timestamp("lastOpenedAt").defaultNow().notNull(),
  openCount: int("openCount").default(1).notNull(),
}, (table) => ({
  userFileUq: uniqueIndex("file_views_user_file_uq").on(table.userId, table.fileId),
  userLastIdx: index("file_views_user_last_idx").on(table.userId, table.lastOpenedAt),
}));

export type FileViewRow = typeof fileViews.$inferSelect;
export type InsertFileViewRow = typeof fileViews.$inferInsert;

/**
 * Phase 3: Per-student study review checklist (`file_reviews`) for "راجعتها" and book cover progress bars.
 */
export const fileReviews = mysqlTable("file_reviews", {
  id: int("id").autoincrement().primaryKey(),
  collegeId: int("collegeId").default(DEFAULT_COLLEGE_ID).notNull().references(() => colleges.id, { onDelete: "restrict" }),
  userId: int("userId").notNull().references(() => students.id, { onDelete: "cascade" }),
  fileId: int("fileId").notNull().references(() => academicFiles.id, { onDelete: "cascade" }),
  reviewedAt: timestamp("reviewedAt").defaultNow().notNull(),
}, (table) => ({
  userFileUq: uniqueIndex("file_reviews_user_file_uq").on(table.userId, table.fileId),
  userIdx: index("file_reviews_user_idx").on(table.userId),
}));

export type FileReviewRow = typeof fileReviews.$inferSelect;
export type InsertFileReviewRow = typeof fileReviews.$inferInsert;
