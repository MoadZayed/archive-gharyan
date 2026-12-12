import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { students, auditLog } from "../drizzle/schema";
import type { getDb } from "./db";

export async function reviewPendingStudents(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, input: { ids: number[]; action: "approve" | "reject"; reason?: string }, actorId: number) {
      return db.transaction(async tx => {
        const ids = [...new Set(input.ids)].sort((a, b) => a - b);
        const targets = await tx.select({ id: students.id, collegeId: students.collegeId }).from(students)
          .where(and(inArray(students.id, ids), eq(students.role, "student"), eq(students.isModerator, false),
            eq(students.registrationStatus, "pending"), isNull(students.deletedAt)))
          .orderBy(students.id).for("update");
        if (!targets.length) return { changedIds: [], skipped: ids.length };
        const changedIds = targets.map(row => row.id);
        // MySQL evaluates SET assignments left-to-right; archive before clearing identifiers.
        if (input.action === "reject") {
          await tx.update(students).set({
          archivedStudentID: sql`COALESCE(${students.archivedStudentID}, ${students.studentID})`,
          archivedEmail: sql`COALESCE(${students.archivedEmail}, ${students.email})`,
          archivedGoogleId: sql`COALESCE(${students.archivedGoogleId}, ${students.googleId})`,
          archivedTeacherUsername: sql`COALESCE(${students.archivedTeacherUsername}, ${students.teacherUsername})`,
          }).where(inArray(students.id, changedIds));
        }
        const updates = input.action === "approve" ? {
          registrationStatus: "approved" as const, verificationStatus: "VERIFIED" as const,
          isApproved: true, approvedAt: new Date(), approvedBy: actorId > 0 ? actorId : null,
        } : {
          registrationStatus: "rejected" as const, verificationStatus: "REJECTED" as const, isApproved: false,
          rejectionReason: input.reason!,
          studentID: null, email: null, googleId: null, teacherUsername: null, resetToken: null, resetTokenExpiry: null,
        };
        await tx.update(students).set(updates).where(inArray(students.id, changedIds));
        await tx.insert(auditLog).values(targets.map(row => ({
          collegeId: row.collegeId, actorId: actorId > 0 ? actorId : null,
          action: `student.${input.action}`, entityType: "student", entityId: String(row.id),
          meta: JSON.stringify({ bulk: true, actorRole: "admin", reason: input.action === "reject" ? input.reason : undefined }),
        })));
        return { changedIds, skipped: ids.length - changedIds.length };
      });
}
