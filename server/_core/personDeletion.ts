import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  academicFiles,
  announcements,
  apiKeys,
  collections,
  comments,
  DEFAULT_COLLEGE_ID,
  favorites,
  fileReports,
  fileVotes,
  loginAttempts,
  notifications,
  professorInviteCodes,
  reviews,
  semesterVotes,
  studentCourses,
  students,
  userCourses,
} from "../../drizzle/schema";
import { serverCache } from "../cache";
import { deletePhysicalFileAsset, type PhysicalDeleteDeps } from "./fileStorageCleanup";
import type { StudentSessionContext } from "./procedures";

export interface PersonDeletionSummary {
  person: {
    id: number;
    collegeId: number;
    fullName: string;
    role: string;
    isModerator: boolean;
    studentID: string | null;
    teacherUsername: string | null;
    email: string | null;
    registrationStatus: string;
    isAccountLocked: boolean;
  };
  counts: {
    publicFilesCount: number;
    privateFilesCount: number;
    otherFilesCount: number;
    totalFilesCount: number;
    commentsCount: number;
    collectionsCount: number;
    reviewsCount: number;
    favoritesCount: number;
    votesCount: number;
    coursesCount: number;
    notificationsCount: number;
    apiKeysCount: number;
    announcementsCount: number;
  };
  canDelete: boolean;
  blockReason: string | null;
}

export async function assertCanManagePersonAccount(
  db: any,
  actor: StudentSessionContext,
  target: { id: number; role: string; collegeId?: number | null },
  action: "disable" | "hard_delete"
): Promise<{ allowed: true } | { allowed: false; reason: string }> {
  const targetCollegeId = target.collegeId ?? DEFAULT_COLLEGE_ID;

  // College isolation for non-super-admin actors
  if (!actor.isAdmin && actor.collegeId !== targetCollegeId) {
    return { allowed: false, reason: "غير مصرح بإدارة حسابات كلية أخرى" };
  }

  // Never allow disabling/deleting your own currently active account
  if (actor.studentDbId > 0 && actor.studentDbId === target.id) {
    return {
      allowed: false,
      reason:
        action === "hard_delete"
          ? "لا يمكنك حذف حسابك الإداري الحالي لمنع إقفال لوحة التحكم"
          : "لا يمكنك تعطيل حسابك الإداري الحالي",
    };
  }

  // Prevent disabling/deleting the last active DB admin account
  if (target.role === "admin") {
    const activeAdmins = await db
      .select({ count: sql<number>`count(*)` })
      .from(students)
      .where(
        and(
          eq(students.role, "admin"),
          eq(students.isAccountLocked, false),
          isNull(students.deletedAt),
          ne(students.id, target.id)
        )
      );
    const remainingAdmins = Number(activeAdmins[0]?.count ?? 0);
    if (remainingAdmins < 1) {
      return {
        allowed: false,
        reason: "لا يمكن حذف أو تعطيل آخر مدير نشط للنظام",
      };
    }
  }

  return { allowed: true };
}

export async function getPersonDeletionSummary(
  db: any,
  actor: StudentSessionContext,
  personId: number
): Promise<PersonDeletionSummary> {
  const rows = await db.select().from(students).where(eq(students.id, personId)).limit(1);
  const person = rows[0];
  if (!person) {
    throw new TRPCError({ code: "NOT_FOUND", message: "الحساب غير موجود" });
  }

  const guard = await assertCanManagePersonAccount(db, actor, person, "hard_delete");

  const ownedFiles = await db
    .select({
      id: academicFiles.id,
      visibility: academicFiles.visibility,
      status: academicFiles.status,
      isApproved: academicFiles.isApproved,
      deletedAt: academicFiles.deletedAt,
    })
    .from(academicFiles)
    .where(eq(academicFiles.uploadedByStudentID, personId));

  let publicFilesCount = 0;
  let privateFilesCount = 0;
  let otherFilesCount = 0;
  for (const f of ownedFiles) {
    if (f.visibility === "private") {
      privateFilesCount++;
    } else if (!f.deletedAt && f.isApproved && f.status === "approved") {
      publicFilesCount++;
    } else {
      otherFilesCount++;
    }
  }

  const courseKeys = [String(person.id)];
  if (person.studentID) courseKeys.push(person.studentID);

  const [
    commentsRow,
    collectionsRow,
    reviewsRow,
    favoritesRow,
    votesRow,
    userCoursesRow,
    studentCoursesRow,
    notificationsRow,
    apiKeysRow,
    announcementsRow,
  ] = await Promise.all([
    db.select({ c: sql<number>`count(*)` }).from(comments).where(eq(comments.studentId, personId)),
    db.select({ c: sql<number>`count(*)` }).from(collections).where(eq(collections.studentId, personId)),
    db.select({ c: sql<number>`count(*)` }).from(reviews).where(eq(reviews.studentId, personId)),
    db.select({ c: sql<number>`count(*)` }).from(favorites).where(eq(favorites.studentID, personId)),
    db.select({ c: sql<number>`count(*)` }).from(fileVotes).where(eq(fileVotes.studentID, personId)),
    db.select({ c: sql<number>`count(*)` }).from(userCourses).where(eq(userCourses.studentID, personId)),
    db
      .select({ c: sql<number>`count(*)` })
      .from(studentCourses)
      .where(inArray(studentCourses.studentId, courseKeys)),
    db.select({ c: sql<number>`count(*)` }).from(notifications).where(eq(notifications.studentId, personId)),
    db.select({ c: sql<number>`count(*)` }).from(apiKeys).where(eq(apiKeys.studentId, personId)),
    db.select({ c: sql<number>`count(*)` }).from(announcements).where(eq(announcements.createdBy, personId)),
  ]);

  return {
    person: {
      id: person.id,
      collegeId: person.collegeId ?? DEFAULT_COLLEGE_ID,
      fullName: person.fullName,
      role: person.role,
      isModerator: Boolean(person.isModerator),
      studentID: person.studentID ?? null,
      teacherUsername: person.teacherUsername ?? null,
      email: person.email ?? null,
      registrationStatus: person.registrationStatus,
      isAccountLocked: Boolean(person.isAccountLocked),
    },
    counts: {
      publicFilesCount,
      privateFilesCount,
      otherFilesCount,
      totalFilesCount: ownedFiles.length,
      commentsCount: Number(commentsRow[0]?.c ?? 0),
      collectionsCount: Number(collectionsRow[0]?.c ?? 0),
      reviewsCount: Number(reviewsRow[0]?.c ?? 0),
      favoritesCount: Number(favoritesRow[0]?.c ?? 0),
      votesCount: Number(votesRow[0]?.c ?? 0),
      coursesCount: Number(userCoursesRow[0]?.c ?? 0) + Number(studentCoursesRow[0]?.c ?? 0),
      notificationsCount: Number(notificationsRow[0]?.c ?? 0),
      apiKeysCount: Number(apiKeysRow[0]?.c ?? 0),
      announcementsCount: Number(announcementsRow[0]?.c ?? 0),
    },
    canDelete: guard.allowed,
    blockReason: guard.allowed ? null : guard.reason,
  };
}

/**
 * Temporarily disables (suspends + locks + revokes active sessions) or restores an account.
 */
export async function setPersonTemporarilyDisabled(
  db: any,
  actor: StudentSessionContext,
  personId: number,
  disabled: boolean
): Promise<{ success: true; isDisabled: boolean }> {
  const rows = await db.select().from(students).where(eq(students.id, personId)).limit(1);
  const target = rows[0];
  if (!target) {
    throw new TRPCError({ code: "NOT_FOUND", message: "الحساب غير موجود" });
  }

  if (disabled) {
    const guard = await assertCanManagePersonAccount(db, actor, target, "disable");
    if (!guard.allowed) {
      throw new TRPCError({ code: "FORBIDDEN", message: guard.reason });
    }
    await db
      .update(students)
      .set({
        isAccountLocked: true,
        registrationStatus: "suspended",
        passwordChangedAt: new Date(),
        resetToken: null,
        resetTokenExpiry: null,
      })
      .where(eq(students.id, personId));
  } else {
    if (!actor.isAdmin && actor.collegeId !== (target.collegeId ?? DEFAULT_COLLEGE_ID)) {
      throw new TRPCError({ code: "FORBIDDEN", message: "غير مصرح بإدارة حسابات كلية أخرى" });
    }
    await db
      .update(students)
      .set({
        isAccountLocked: false,
        registrationStatus: "approved",
        verificationStatus: "VERIFIED",
        isApproved: true,
        deletedAt: null,
      })
      .where(eq(students.id, personId));
  }

  serverCache.clear();
  return { success: true, isDisabled: disabled };
}

/**
 * Permanently erases a person's account, sessions, tokens, personal data, and dependent records
 * without leaving orphaned records or orphaned B2/local storage files.
 */
export async function permanentlyDeletePerson(
  db: any,
  actor: StudentSessionContext,
  personId: number,
  options: { deleteOwnedFiles: boolean },
  storageDeps: PhysicalDeleteDeps = {}
): Promise<{ success: true; alreadyDeleted?: boolean; deletedFilesCount: number }> {
  const rows = await db.select().from(students).where(eq(students.id, personId)).limit(1);
  const person = rows[0];
  if (!person) {
    return { success: true, alreadyDeleted: true, deletedFilesCount: 0 };
  }

  const guard = await assertCanManagePersonAccount(db, actor, person, "hard_delete");
  if (!guard.allowed) {
    throw new TRPCError({ code: "FORBIDDEN", message: guard.reason });
  }

  const ownedFiles = await db
    .select()
    .from(academicFiles)
    .where(eq(academicFiles.uploadedByStudentID, personId));

  if (ownedFiles.length > 0 && !options.deleteOwnedFiles) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `يمتلك هذا الحساب ${ownedFiles.length} ملف/ملفات في الأرشيف. يجب تأكيد حذف الملفات التابعة صراحةً قبل إتمام الحذف النهائي.`,
    });
  }

  // 1. Delete physical files FIRST; abort cleanly on ANY storage failure before touching DB
  for (const file of ownedFiles) {
    const res = await deletePhysicalFileAsset(file, storageDeps);
    if (!res.deleted) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: `تعذّر حذف الملف "${file.fileName}" من التخزين (${res.error || "خطأ في التخزين"}). لم يُحذف الحساب لتجنب ترك ملفات يتيمة؛ يرجى المحاولة لاحقاً.`,
      });
    }
  }

  const courseKeys = [String(person.id)];
  if (person.studentID) courseKeys.push(person.studentID);
  if (person.archivedStudentID) courseKeys.push(person.archivedStudentID);

  const attemptIdentifiers = [
    person.email,
    person.archivedEmail,
    person.studentID,
    person.archivedStudentID,
    person.teacherUsername,
    person.archivedTeacherUsername,
  ].filter((v): v is string => Boolean(v && v.trim()));

  // 2. Atomic DB erasure (zero orphaned records in FK and non-FK tables alike)
  await db.transaction(async (tx: any) => {
    if (ownedFiles.length > 0) {
      await tx.delete(academicFiles).where(eq(academicFiles.uploadedByStudentID, personId));
    }

    // Non-FK tables that would otherwise leave orphaned rows
    await tx.delete(studentCourses).where(inArray(studentCourses.studentId, courseKeys));
    await tx.delete(announcements).where(eq(announcements.createdBy, personId));
    if (attemptIdentifiers.length > 0) {
      await tx.delete(loginAttempts).where(inArray(loginAttempts.email, attemptIdentifiers));
    }

    // Clear soft-reference columns (defense in depth alongside ON DELETE SET NULL)
    await tx
      .update(professorInviteCodes)
      .set({ usedByStudentId: null })
      .where(eq(professorInviteCodes.usedByStudentId, personId));
    await tx
      .update(academicFiles)
      .set({ approvedBy: null })
      .where(eq(academicFiles.approvedBy, personId));
    await tx
      .update(academicFiles)
      .set({ rejectedBy: null })
      .where(eq(academicFiles.rejectedBy, personId));
    await tx
      .update(academicFiles)
      .set({ deletedBy: null })
      .where(eq(academicFiles.deletedBy, personId));
    await tx
      .update(students)
      .set({ approvedBy: null })
      .where(eq(students.approvedBy, personId));

    // Delete dependent personal records (defense in depth alongside ON DELETE CASCADE)
    await tx.delete(apiKeys).where(eq(apiKeys.studentId, personId));
    await tx.delete(notifications).where(eq(notifications.studentId, personId));
    await tx.delete(favorites).where(eq(favorites.studentID, personId));
    await tx.delete(fileReports).where(eq(fileReports.studentId, personId));
    await tx.delete(fileVotes).where(eq(fileVotes.studentID, personId));
    await tx.delete(comments).where(eq(comments.studentId, personId));
    await tx.delete(reviews).where(eq(reviews.studentId, personId));
    await tx.delete(collections).where(eq(collections.studentId, personId));
    await tx.delete(userCourses).where(eq(userCourses.studentID, personId));
    await tx.delete(semesterVotes).where(eq(semesterVotes.studentID, personId));

    // Finally delete the account record itself
    await tx.delete(students).where(eq(students.id, personId));
  });

  serverCache.clear();
  return { success: true, deletedFilesCount: ownedFiles.length };
}
