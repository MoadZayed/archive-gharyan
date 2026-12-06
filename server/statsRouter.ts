import { router, publicProcedure } from "./_core/trpc";
import { getPublicPlatformStats, getTopStudents } from "./db";
import { studentProcedure, assertNotProfessorRole } from "./_core/procedures";

export const statsRouter = router({
  getLeaderboard: studentProcedure.query(async ({ ctx }) => {
    assertNotProfessorRole(ctx.student);
    return await getTopStudents(10, ctx.student.collegeId);
  }),
  getPlatformStats: publicProcedure.query(async () => {
    return await getPublicPlatformStats();
  }),
});
