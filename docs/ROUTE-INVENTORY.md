# جرد مسارات GITA

يُولّد بالأمر node scripts/inventory-routes.mjs. يتطلب تفسير الحماية مراجعة شروط المعالج أيضاً.

عام: publicProcedure. هوية اختيارية: optionalStudentProcedure. حساب مسجل: studentProcedure. حساب معتمد: verifiedProcedure. مدير: adminProcedure. مدير أو مشرف: moderatorProcedure. أستاذ: professorProcedure. حساب أو مدير: studentOrAdminProcedure. nonProfStudentProcedure يمنع الأستاذ.

## tRPC (158)

| الإجراء | النوع | وسيط الحماية | المصدر |
| --- | --- | --- | --- |
| launch.getSupport | query | optionalStudentProcedure | server/routers/launchRouter.ts:12 |
| launch.setSupport | mutation | adminProcedure | server/routers/launchRouter.ts:20 |
| launch.reviewStudents | mutation | adminProcedure | server/routers/launchRouter.ts:31 |
| system.health | query | publicProcedure | server/_core/systemRouter.ts:7 |
| system.notifyOwner | mutation | adminProcedure | server/_core/systemRouter.ts:17 |
| auth.version | query | publicProcedure | server/routers.ts:408 |
| auth.completeOnboarding | mutation | studentProcedure | server/routers.ts:410 |
| auth.register | mutation | publicProcedure | server/routers.ts:443 |
| auth.registerStudent | mutation | publicProcedure | server/routers.ts:471 |
| auth.registerProfessor | mutation | publicProcedure | server/routers.ts:498 |
| auth.forgotPassword | mutation | publicProcedure | server/routers.ts:602 |
| auth.resetPassword | mutation | publicProcedure | server/routers.ts:673 |
| auth.login | mutation | publicProcedure | server/routers.ts:723 |
| auth.loginStudent | mutation | publicProcedure | server/routers.ts:733 |
| auth.loginProfessor | mutation | publicProcedure | server/routers.ts:748 |
| auth.changePassword | mutation | studentProcedure | server/routers.ts:809 |
| auth.requestProfessorRecovery | mutation | publicProcedure | server/routers.ts:871 |
| auth.inspectGoogleTicket | query | publicProcedure | server/routers.ts:925 |
| auth.exchangeGoogleCode | mutation | publicProcedure | server/routers.ts:942 |
| auth.linkGoogleAccount | mutation | publicProcedure | server/routers.ts:996 |
| auth.registerStudentWithGoogle | mutation | publicProcedure | server/routers.ts:1072 |
| auth.linkGoogleForCurrentUser | mutation | studentProcedure | server/routers.ts:1168 |
| auth.updateEmail | mutation | studentProcedure | server/routers.ts:1200 |
| auth.adminLogin | mutation | publicProcedure | server/routers.ts:1241 |
| auth.me | query | optionalStudentProcedure | server/routers.ts:1304 |
| auth.switchProfile | mutation | studentProcedure | server/routers.ts:1372 |
| auth.logout | mutation | publicProcedure | server/routers.ts:1397 |
| auth.checkSemesterStatus | mutation | studentProcedure | server/routers.ts:1399 |
| auth.resetMyCourses | mutation | studentProcedure | server/routers.ts:1406 |
| auth.resetSemester | mutation | studentProcedure | server/routers.ts:1413 |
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
| admin.generateInvites | mutation | adminProcedure | server/routers.ts:1447 |
| admin.listAllInvites | query | adminProcedure | server/routers.ts:1494 |
| admin.revokeInvite | mutation | adminProcedure | server/routers.ts:1559 |
| admin.hideUsedInvite | mutation | adminProcedure | server/routers.ts:1610 |
| admin.hardDeleteInvite | mutation | adminProcedure | server/routers.ts:1663 |
| admin.purgeRevokedInvites | mutation | adminProcedure | server/routers.ts:1734 |
| admin.issueProfessorTemporaryPassword | mutation | adminProcedure | server/routers.ts:1795 |
| admin.issueStudentTemporaryPassword | mutation | adminProcedure | server/routers.ts:1849 |
| admin.getDashboardStats | query | adminProcedure | server/routers.ts:1901 |
| admin.getSystemStats | query | adminProcedure | server/routers.ts:1905 |
| admin.getAllFiles | query | adminProcedure | server/routers.ts:1909 |
| admin.getAllStudents | query | adminProcedure | server/routers.ts:1918 |
| admin.exportStudentsXlsx | query | adminProcedure | server/routers.ts:1922 |
| admin.verifyStudent | mutation | adminProcedure | server/routers.ts:1935 |
| admin.deleteFileAdmin | mutation | adminProcedure | server/routers.ts:2030 |
| admin.restoreFile | mutation | adminProcedure | server/routers.ts:2055 |
| admin.restoreDeletedFile | mutation | adminProcedure | server/routers.ts:2074 |
| admin.hardDeleteFile | mutation | adminProcedure | server/routers.ts:2098 |
| admin.resetAllStudentsCourses | mutation | adminProcedure | server/routers.ts:2130 |
| admin.resetSingleStudentCourses | mutation | adminProcedure | server/routers.ts:2135 |
| admin.deleteStudent | mutation | adminProcedure | server/routers.ts:2142 |
| admin.getPersonDeletionSummary | query | adminProcedure | server/routers.ts:2150 |
| admin.setPersonDisabled | mutation | adminProcedure | server/routers.ts:2158 |
| admin.hardDeletePerson | mutation | adminProcedure | server/routers.ts:2178 |
| admin.updateModeratorStatus | mutation | adminProcedure | server/routers.ts:2208 |
| admin.bulkUploadFiles | mutation | adminProcedure | server/routers.ts:2255 |
| admin.getPendingStudents | query | moderatorProcedure | server/routers.ts:2347 |
| admin.approveStudent | mutation | moderatorProcedure | server/routers.ts:2393 |
| admin.rejectStudent | mutation | moderatorProcedure | server/routers.ts:2452 |
| admin.getPendingFiles | query | moderatorProcedure | server/routers.ts:2514 |
| admin.approveFile | mutation | moderatorProcedure | server/routers.ts:2536 |
| admin.rejectFile | mutation | moderatorProcedure | server/routers.ts:2629 |
| admin.getAllModerators | query | adminProcedure | server/routers.ts:2713 |
| admin.createModerator | mutation | adminProcedure | server/routers.ts:2737 |
| admin.getModeratorFiles | query | moderatorProcedure | server/routers.ts:2813 |
| admin.moderatorDeleteFile | mutation | moderatorProcedure | server/routers.ts:2853 |
| admin.moderatorRestoreFile | mutation | moderatorProcedure | server/routers.ts:2894 |
| admin.moderatorHardDeleteFile | mutation | moderatorProcedure | server/routers.ts:2925 |
| admin.updateModeratorPermissions | mutation | adminProcedure | server/routers.ts:2963 |
| admin.toggleModeratorActive | mutation | adminProcedure | server/routers.ts:2988 |
| admin.deleteModerator | mutation | adminProcedure | server/routers.ts:3009 |
| admin.getNotifications | query | adminProcedure | server/routers.ts:3037 |
| admin.markNotificationAsRead | mutation | adminProcedure | server/routers.ts:3053 |
| admin.markAllNotificationsAsRead | mutation | adminProcedure | server/routers.ts:3066 |
| announcements.createImageUploadIntent | mutation | moderatorProcedure | server/routers.ts:3078 |
| announcements.create | mutation | moderatorProcedure | server/routers.ts:3104 |
| announcements.getAll | query | optionalStudentProcedure | server/routers.ts:3178 |
| announcements.listManage | query | moderatorProcedure | server/routers.ts:3206 |
| announcements.setActive | mutation | moderatorProcedure | server/routers.ts:3232 |
| announcements.hardDelete | mutation | moderatorProcedure | server/routers.ts:3265 |
| colleges.listActive | query | publicProcedure | server/routers.ts:3306 |
| files.getMyPrivateFiles | query | studentProcedure | server/routers.ts:3312 |
| files.makePublic | mutation | studentProcedure | server/routers.ts:3333 |
| files.deleteMyPrivateFile | mutation | studentProcedure | server/routers.ts:3387 |
| files.list | query | studentOrAdminProcedure | server/routers.ts:3411 |
| files.createUploadIntent | mutation | studentOrAdminProcedure | server/routers.ts:3477 |
| files.finalizeUpload | mutation | studentOrAdminProcedure | server/routers.ts:3560 |
| files.edit | mutation | studentProcedure | server/routers.ts:3846 |
| files.acceptAiProposal | mutation | studentProcedure | server/routers.ts:3913 |
| files.approve | mutation | adminProcedure | server/routers.ts:3953 |
| files.analyzeDocument | mutation | studentProcedure | server/routers.ts:4001 |
| files.getExistingLectures | query | verifiedProcedure | server/routers.ts:4035 |
| files.incrementViews | mutation | studentProcedure | server/routers.ts:4058 |
| files.shareDetails | query | publicProcedure | server/routers.ts:4069 |
| files.preview | query | publicProcedure | server/routers.ts:4100 |
| files.download | mutation | publicProcedure | server/routers.ts:4147 |
| files.openVideo | mutation | studentProcedure | server/routers.ts:4202 |
| files.markProfessorNoteSeen | mutation | studentProcedure | server/routers.ts:4245 |
| files.myFiles | query | studentProcedure | server/routers.ts:4270 |
| files.getFavorites | query | studentProcedure | server/routers.ts:4279 |
| files.toggleFavorite | mutation | studentProcedure | server/routers.ts:4294 |
| files.report | mutation | verifiedProcedure | server/routers.ts:4314 |
| files.delete | mutation | studentProcedure | server/routers.ts:4366 |
| stats.getLeaderboard | query | studentProcedure | server/statsRouter.ts:6 |
| stats.getPlatformStats | query | publicProcedure | server/statsRouter.ts:10 |
| students.getMyCourses | query | studentProcedure | server/routers.ts:4414 |
| students.addCourse | mutation | studentProcedure | server/routers.ts:4425 |
| students.removeCourse | mutation | studentProcedure | server/routers.ts:4449 |
| students.getEnrolledCourses | query | studentProcedure | server/routers.ts:4466 |
| students.completeOnboarding | mutation | studentProcedure | server/routers.ts:4478 |
| students.saveEnrolledCourses | mutation | studentProcedure | server/routers.ts:4503 |
| students.resetSemester | mutation | studentProcedure | server/routers.ts:4518 |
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
