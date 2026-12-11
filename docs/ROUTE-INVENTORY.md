# جرد مسارات GITA

يُولّد بالأمر node scripts/inventory-routes.mjs. يتطلب تفسير الحماية مراجعة شروط المعالج أيضاً.

عام: publicProcedure. هوية اختيارية: optionalStudentProcedure. حساب مسجل: studentProcedure. حساب معتمد: verifiedProcedure. مدير: adminProcedure. مدير أو مشرف: moderatorProcedure. أستاذ: professorProcedure. حساب أو مدير: studentOrAdminProcedure. nonProfStudentProcedure يمنع الأستاذ.

## tRPC (155)

| الإجراء | النوع | وسيط الحماية | المصدر |
| --- | --- | --- | --- |
| system.health | query | publicProcedure | server/_core/systemRouter.ts:7 |
| system.notifyOwner | mutation | adminProcedure | server/_core/systemRouter.ts:17 |
| auth.version | query | publicProcedure | server/routers.ts:405 |
| auth.completeOnboarding | mutation | studentProcedure | server/routers.ts:407 |
| auth.register | mutation | publicProcedure | server/routers.ts:440 |
| auth.registerStudent | mutation | publicProcedure | server/routers.ts:467 |
| auth.registerProfessor | mutation | publicProcedure | server/routers.ts:493 |
| auth.forgotPassword | mutation | publicProcedure | server/routers.ts:595 |
| auth.resetPassword | mutation | publicProcedure | server/routers.ts:666 |
| auth.login | mutation | publicProcedure | server/routers.ts:716 |
| auth.loginStudent | mutation | publicProcedure | server/routers.ts:726 |
| auth.loginProfessor | mutation | publicProcedure | server/routers.ts:741 |
| auth.changePassword | mutation | studentProcedure | server/routers.ts:802 |
| auth.requestProfessorRecovery | mutation | publicProcedure | server/routers.ts:864 |
| auth.inspectGoogleTicket | query | publicProcedure | server/routers.ts:918 |
| auth.exchangeGoogleCode | mutation | publicProcedure | server/routers.ts:935 |
| auth.linkGoogleAccount | mutation | publicProcedure | server/routers.ts:989 |
| auth.registerStudentWithGoogle | mutation | publicProcedure | server/routers.ts:1065 |
| auth.linkGoogleForCurrentUser | mutation | studentProcedure | server/routers.ts:1159 |
| auth.updateEmail | mutation | studentProcedure | server/routers.ts:1191 |
| auth.adminLogin | mutation | publicProcedure | server/routers.ts:1232 |
| auth.me | query | optionalStudentProcedure | server/routers.ts:1295 |
| auth.switchProfile | mutation | studentProcedure | server/routers.ts:1363 |
| auth.logout | mutation | publicProcedure | server/routers.ts:1388 |
| auth.checkSemesterStatus | mutation | studentProcedure | server/routers.ts:1390 |
| auth.resetMyCourses | mutation | studentProcedure | server/routers.ts:1397 |
| auth.resetSemester | mutation | studentProcedure | server/routers.ts:1404 |
| settings.getExamPolicy | query | optionalStudentProcedure | server/routers/phase0Router.ts:56 |
| settings.updateExamPolicy | mutation | adminProcedure | server/routers/phase0Router.ts:84 |
| takedown.submit | mutation | publicProcedure | server/routers/phase0Router.ts:143 |
| takedown.list | query | adminProcedure | server/routers/phase0Router.ts:188 |
| takedown.updateStatus | mutation | adminProcedure | server/routers/phase0Router.ts:228 |
| audit.list | query | adminProcedure | server/routers/phase1Router.ts:27 |
| moderation.listReportedFiles | query | moderatorProcedure | server/routers/phase1Router.ts:91 |
| moderation.resolveFileReports | mutation | moderatorProcedure | server/routers/phase1Router.ts:133 |
| moderation.assignProfessorSubjects | mutation | adminProcedure | server/routers/phase1Router.ts:234 |
| library.getOverview | query | libraryStudentProcedure | server/routers/libraryRouter.ts:34 |
| library.getSubjectContent | query | libraryStudentProcedure | server/routers/libraryRouter.ts:49 |
| library.recordFileView | mutation | libraryStudentProcedure | server/routers/libraryRouter.ts:73 |
| library.toggleFileReviewed | mutation | libraryStudentProcedure | server/routers/libraryRouter.ts:101 |
| library.updateMySubjects | mutation | libraryStudentProcedure | server/routers/libraryRouter.ts:135 |
| library.setDataSaver | mutation | libraryStudentProcedure | server/routers/libraryRouter.ts:178 |
| admin.generateInvites | mutation | adminProcedure | server/routers.ts:1437 |
| admin.listAllInvites | query | adminProcedure | server/routers.ts:1484 |
| admin.revokeInvite | mutation | adminProcedure | server/routers.ts:1549 |
| admin.hideUsedInvite | mutation | adminProcedure | server/routers.ts:1600 |
| admin.hardDeleteInvite | mutation | adminProcedure | server/routers.ts:1653 |
| admin.purgeRevokedInvites | mutation | adminProcedure | server/routers.ts:1724 |
| admin.issueProfessorTemporaryPassword | mutation | adminProcedure | server/routers.ts:1785 |
| admin.issueStudentTemporaryPassword | mutation | adminProcedure | server/routers.ts:1839 |
| admin.getDashboardStats | query | adminProcedure | server/routers.ts:1891 |
| admin.getSystemStats | query | adminProcedure | server/routers.ts:1895 |
| admin.getAllFiles | query | adminProcedure | server/routers.ts:1899 |
| admin.getAllStudents | query | adminProcedure | server/routers.ts:1908 |
| admin.exportStudentsXlsx | query | adminProcedure | server/routers.ts:1912 |
| admin.verifyStudent | mutation | adminProcedure | server/routers.ts:1925 |
| admin.deleteFileAdmin | mutation | adminProcedure | server/routers.ts:2020 |
| admin.restoreFile | mutation | adminProcedure | server/routers.ts:2045 |
| admin.restoreDeletedFile | mutation | adminProcedure | server/routers.ts:2064 |
| admin.hardDeleteFile | mutation | adminProcedure | server/routers.ts:2088 |
| admin.resetAllStudentsCourses | mutation | adminProcedure | server/routers.ts:2120 |
| admin.resetSingleStudentCourses | mutation | adminProcedure | server/routers.ts:2125 |
| admin.deleteStudent | mutation | adminProcedure | server/routers.ts:2132 |
| admin.getPersonDeletionSummary | query | adminProcedure | server/routers.ts:2140 |
| admin.setPersonDisabled | mutation | adminProcedure | server/routers.ts:2148 |
| admin.hardDeletePerson | mutation | adminProcedure | server/routers.ts:2168 |
| admin.updateModeratorStatus | mutation | adminProcedure | server/routers.ts:2198 |
| admin.bulkUploadFiles | mutation | adminProcedure | server/routers.ts:2245 |
| admin.getPendingStudents | query | moderatorProcedure | server/routers.ts:2337 |
| admin.approveStudent | mutation | moderatorProcedure | server/routers.ts:2383 |
| admin.rejectStudent | mutation | moderatorProcedure | server/routers.ts:2442 |
| admin.getPendingFiles | query | moderatorProcedure | server/routers.ts:2504 |
| admin.approveFile | mutation | moderatorProcedure | server/routers.ts:2526 |
| admin.rejectFile | mutation | moderatorProcedure | server/routers.ts:2619 |
| admin.getAllModerators | query | adminProcedure | server/routers.ts:2703 |
| admin.createModerator | mutation | adminProcedure | server/routers.ts:2727 |
| admin.getModeratorFiles | query | moderatorProcedure | server/routers.ts:2803 |
| admin.moderatorDeleteFile | mutation | moderatorProcedure | server/routers.ts:2843 |
| admin.moderatorRestoreFile | mutation | moderatorProcedure | server/routers.ts:2884 |
| admin.moderatorHardDeleteFile | mutation | moderatorProcedure | server/routers.ts:2915 |
| admin.updateModeratorPermissions | mutation | adminProcedure | server/routers.ts:2953 |
| admin.toggleModeratorActive | mutation | adminProcedure | server/routers.ts:2978 |
| admin.deleteModerator | mutation | adminProcedure | server/routers.ts:2999 |
| admin.getNotifications | query | adminProcedure | server/routers.ts:3027 |
| admin.markNotificationAsRead | mutation | adminProcedure | server/routers.ts:3043 |
| admin.markAllNotificationsAsRead | mutation | adminProcedure | server/routers.ts:3056 |
| announcements.createImageUploadIntent | mutation | moderatorProcedure | server/routers.ts:3068 |
| announcements.create | mutation | moderatorProcedure | server/routers.ts:3094 |
| announcements.getAll | query | optionalStudentProcedure | server/routers.ts:3168 |
| announcements.listManage | query | moderatorProcedure | server/routers.ts:3196 |
| announcements.setActive | mutation | moderatorProcedure | server/routers.ts:3222 |
| announcements.hardDelete | mutation | moderatorProcedure | server/routers.ts:3255 |
| colleges.listActive | query | publicProcedure | server/routers.ts:3296 |
| files.getMyPrivateFiles | query | studentProcedure | server/routers.ts:3302 |
| files.makePublic | mutation | studentProcedure | server/routers.ts:3323 |
| files.deleteMyPrivateFile | mutation | studentProcedure | server/routers.ts:3377 |
| files.list | query | studentOrAdminProcedure | server/routers.ts:3401 |
| files.createUploadIntent | mutation | studentOrAdminProcedure | server/routers.ts:3467 |
| files.finalizeUpload | mutation | studentOrAdminProcedure | server/routers.ts:3550 |
| files.edit | mutation | studentProcedure | server/routers.ts:3836 |
| files.acceptAiProposal | mutation | studentProcedure | server/routers.ts:3903 |
| files.approve | mutation | adminProcedure | server/routers.ts:3943 |
| files.analyzeDocument | mutation | studentProcedure | server/routers.ts:3991 |
| files.getExistingLectures | query | verifiedProcedure | server/routers.ts:4025 |
| files.incrementViews | mutation | studentProcedure | server/routers.ts:4048 |
| files.shareDetails | query | publicProcedure | server/routers.ts:4059 |
| files.preview | query | publicProcedure | server/routers.ts:4090 |
| files.download | mutation | publicProcedure | server/routers.ts:4137 |
| files.openVideo | mutation | studentProcedure | server/routers.ts:4192 |
| files.markProfessorNoteSeen | mutation | studentProcedure | server/routers.ts:4235 |
| files.myFiles | query | studentProcedure | server/routers.ts:4260 |
| files.getFavorites | query | studentProcedure | server/routers.ts:4269 |
| files.toggleFavorite | mutation | studentProcedure | server/routers.ts:4284 |
| files.report | mutation | verifiedProcedure | server/routers.ts:4304 |
| files.delete | mutation | studentProcedure | server/routers.ts:4356 |
| stats.getLeaderboard | query | studentProcedure | server/statsRouter.ts:6 |
| stats.getPlatformStats | query | publicProcedure | server/statsRouter.ts:10 |
| students.getMyCourses | query | studentProcedure | server/routers.ts:4404 |
| students.addCourse | mutation | studentProcedure | server/routers.ts:4415 |
| students.removeCourse | mutation | studentProcedure | server/routers.ts:4439 |
| students.getEnrolledCourses | query | studentProcedure | server/routers.ts:4456 |
| students.completeOnboarding | mutation | studentProcedure | server/routers.ts:4468 |
| students.saveEnrolledCourses | mutation | studentProcedure | server/routers.ts:4493 |
| students.resetSemester | mutation | studentProcedure | server/routers.ts:4508 |
| notifications.getUnreadNotifications | query | studentProcedure | server/routers/notificationsRouter.ts:10 |
| notifications.markAsRead | mutation | studentProcedure | server/routers/notificationsRouter.ts:35 |
| notifications.markAllAsRead | mutation | studentProcedure | server/routers/notificationsRouter.ts:49 |
| collections.create | mutation | nonProfStudentProcedure | server/routers/collectionsRouter.ts:15 |
| collections.update | mutation | nonProfStudentProcedure | server/routers/collectionsRouter.ts:29 |
| collections.delete | mutation | nonProfStudentProcedure | server/routers/collectionsRouter.ts:50 |
| collections.addFile | mutation | nonProfStudentProcedure | server/routers/collectionsRouter.ts:64 |
| collections.removeFile | mutation | nonProfStudentProcedure | server/routers/collectionsRouter.ts:92 |
| collections.list | query | nonProfStudentProcedure | server/routers/collectionsRouter.ts:108 |
| collections.getById | query | nonProfStudentProcedure | server/routers/collectionsRouter.ts:117 |
| comments.list | query | studentProcedure | server/routers/comments.ts:22 |
| comments.create | mutation | studentProcedure | server/routers/comments.ts:81 |
| comments.reply | mutation | verifiedProcedure | server/routers/comments.ts:128 |
| comments.delete | mutation | studentProcedure | server/routers/comments.ts:168 |
| comments.myComments | query | studentProcedure | server/routers/comments.ts:205 |
| reviews.create | mutation | verifiedProcedure | server/routers/reviewsRouter.ts:15 |
| reviews.delete | mutation | nonProfStudentProcedure | server/routers/reviewsRouter.ts:45 |
| reviews.listByFile | query | nonProfStudentProcedure | server/routers/reviewsRouter.ts:62 |
| citations.add | mutation | nonProfVerifiedProcedure | server/routers/citationsRouter.ts:42 |
| citations.listByFile | query | nonProfVerifiedProcedure | server/routers/citationsRouter.ts:97 |
| analytics.getFileStats | query | studentProcedure | server/routers/analyticsRouter.ts:10 |
| analytics.getUserStats | query | studentProcedure | server/routers/analyticsRouter.ts:53 |
| professor.completeOnboarding | mutation | professorProcedure | server/routers/professor.ts:44 |
| professor.me | query | professorProcedure | server/routers/professor.ts:90 |
| professor.myFiles | query | professorProcedure | server/routers/professor.ts:116 |
| professor.getStats | query | professorProcedure | server/routers/professor.ts:132 |
| professor.publishVideo | mutation | professorProcedure | server/routers/professor.ts:162 |
| professor.updateNote | mutation | professorProcedure | server/routers/professor.ts:290 |
| professor.deleteMyFile | mutation | professorProcedure | server/routers/professor.ts:374 |
| professor.restoreMyFile | mutation | professorProcedure | server/routers/professor.ts:413 |
| professor.hardDeleteMyFile | mutation | professorProcedure | server/routers/professor.ts:444 |

## HTTP والمداخل

| الطريقة | المسار | المصدر |
| --- | --- | --- |
| get | /healthz | server/index.ts:67 |
| get | /health | server/index.ts:68 |
| get | /readyz | server/index.ts:75 |
| use | /api/ | server/index.ts:85 |
| use | /uploads | server/index.ts:120 |
| get | /api/files/download/:fileId | server/index.ts:135 |
| get | /api/rss/public-files | server/index.ts:240 |
| get | /api/health | server/index.ts:246 |
| get | /api/healthz | server/index.ts:247 |
| get | /api/readyz | server/index.ts:248 |
| get | /debug/ip | server/index.ts:251 |
| get | /api/admin/students/export.xlsx | server/index.ts:266 |
| use | /api/trpc | server/index.ts:307 |
| post | /api/upload-binary | server/index.ts:324 |
| use | /api/docs | server/index.ts:352 |
| get | /api/auth/google/start | server/_core/oauth.ts:51 |
| get | /api/auth/google/callback | server/_core/oauth.ts:95 |

WebSocket يتحقق من توقيع الجلسة والأصل ويمنع الأستاذ ويقيد البث بالكلية في server/ws.ts. مسارات الصحة وGoogle عامة. التنزيل يطبق evaluateFileAccessForRequest، وتصدير XLSX يتحقق من Admin JWT. مسارا الرفع القديم وRSS مغلقان. Swagger للتطوير فقط.
