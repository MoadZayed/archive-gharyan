import { router, publicProcedure } from "./_core/trpc";
import { getPublicPlatformStats, getTopStudents } from "./db";
import { studentProcedure } from "./_core/procedures";

export const statsRouter = router({
  getLeaderboard: studentProcedure.query(async ({ ctx }) => {
    return await getTopStudents(10, ctx.student.collegeId);
  }),
  getPlatformStats: publicProcedure.query(async () => {
    return await getPublicPlatformStats();
  }),
});
