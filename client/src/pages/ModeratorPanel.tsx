import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "wouter";
import { useEffect, useMemo, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { trpc } from "@/lib/trpc";
import { buildApiUrl } from "@/lib/apiBase";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import {
  Users,
  FileText,
  Files as FilesIcon,
  Megaphone,
  LogOut,
  ShieldCheck,
  LayoutDashboard,
  Trash2,
  Download,
  EyeOff,
  RotateCcw,
} from "lucide-react";
import PendingStudentsTab from "@/components/admin/PendingStudentsTab";
import PendingFilesTab from "@/components/admin/PendingFilesTab";
import AnnouncementsManager from "@/components/admin/AnnouncementsManager";
import PermanentDeleteDialog from "@/components/admin/PermanentDeleteDialog";

export default function ModeratorPanel() {
  const { user, logout } = useAuth();
  const [, navigate] = useLocation();
  const [activeTab, setActiveTab] = useState<string>("dashboard");
  const [fileViewFilter, setFileViewFilter] = useState<"active" | "hidden">("active");
  const [hardDeleteTarget, setHardDeleteTarget] = useState<{ id: number; fileName: string } | null>(null);
  const [hardDeleteError, setHardDeleteError] = useState<string | null>(null);

  const perms = useMemo(() => {
    try {
      return JSON.parse((user as any)?.moderatorPermissions || "{}");
    } catch {
      return {};
    }
  }, [user]);

  const isValidModerator = Boolean(user && !user.isAdmin && ((user as any).isModerator || user.role === "moderator"));

  const { data: pendingStudentsCount } = trpc.admin.getPendingStudents.useQuery(undefined, {
    enabled: isValidModerator && Boolean(perms.can_approve_students),
  });
  const { data: pendingFilesCount } = trpc.admin.getPendingFiles.useQuery(undefined, {
    enabled: isValidModerator && Boolean(perms.can_approve_files || perms.can_view_files),
  });
  const { data: collegeFiles, refetch: refetchCollegeFiles } = trpc.admin.getModeratorFiles.useQuery(undefined, {
    enabled: isValidModerator && Boolean(perms.can_view_files || perms.can_delete_files),
  });

  const softDeleteFileMutation = trpc.admin.moderatorDeleteFile.useMutation({
    onSuccess: () => {
      toast.success("تم إخفاء الملف مؤقتاً ويمكن استعادته لاحقاً");
      refetchCollegeFiles();
    },
    onError: (err) => toast.error(err.message || "تعذّر إخفاء الملف مؤقتاً"),
  });

  const restoreFileMutation = trpc.admin.moderatorRestoreFile.useMutation({
    onSuccess: () => {
      toast.success("تمت استعادة الملف بنجاح");
      refetchCollegeFiles();
    },
    onError: (err) => toast.error(err.message || "تعذّرت استعادة الملف"),
  });

  const hardDeleteFileMutation = trpc.admin.moderatorHardDeleteFile.useMutation({
    onSuccess: () => {
      setHardDeleteError(null);
      setHardDeleteTarget(null);
      toast.success("تم حذف الملف ونسخته المخزّنة نهائياً");
      refetchCollegeFiles();
    },
    onError: (err) => {
      setHardDeleteError(err.message || "تعذّر حذف الملف نهائياً من التخزين، يمكنك المحاولة مرة أخرى.");
    },
  });

  useEffect(() => {
    if (!user) {
      navigate("/login");
      return;
    }
    if (user.isAdmin) {
      navigate("/admin");
      return;
    }
    if (!isValidModerator) {
      navigate("/");
    }
  }, [user, isValidModerator, navigate]);

  if (!user || !isValidModerator) return null;

  const handleLogout = async () => {
    try {
      await logout();
      window.location.href = "/login";
    } catch {
      toast.error("فشل تسجيل الخروج");
    }
  };

  const hasNoPerms =
    !perms.can_approve_students &&
    !perms.can_approve_files &&
    !perms.can_view_files &&
    !perms.can_send_announcements &&
    !perms.can_delete_files;

  if (hasNoPerms) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center" dir="rtl">
          <ShieldCheck className="mb-6 h-20 w-20 text-muted-foreground opacity-50" aria-hidden="true" />
          <h1 className="mb-2 text-2xl font-semibold">لا توجد صلاحيات مخصصة لحسابك</h1>
          <p className="mb-8 text-muted-foreground">يرجى التواصل مع مسؤول النظام لتفعيل صلاحياتك</p>
          <Button onClick={handleLogout} variant="outline" className="gap-2 rounded-xl border-destructive text-destructive">
            <LogOut size={16} aria-hidden="true" /> تسجيل الخروج
          </Button>
        </div>
      </DashboardLayout>
    );
  }

  const activeCollegeFiles = (collegeFiles || []).filter((f) => !f.deletedAt);
  const hiddenCollegeFiles = (collegeFiles || []).filter((f) => Boolean(f.deletedAt));
  const displayedFiles = fileViewFilter === "active" ? activeCollegeFiles : hiddenCollegeFiles;

  return (
    <DashboardLayout>
      <div className="min-h-screen pb-20" dir="rtl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-card/80 px-6 py-4 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary/10 p-2 text-primary">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-semibold">لوحة المشرفين</h1>
              <p className="text-xs text-muted-foreground">مرحباً، {user.fullName}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            onClick={handleLogout}
            className="gap-2 rounded-xl px-4 font-semibold text-destructive hover:bg-destructive/10"
          >
            <LogOut size={16} aria-hidden="true" />
            خروج
          </Button>
        </div>

        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-6 py-8 md:flex-row">
          {/* Sidebar */}
          <nav aria-label="أقسام لوحة المشرف" className="flex w-full flex-shrink-0 flex-col gap-2 md:w-64">
            <Button
              variant={activeTab === "dashboard" ? "default" : "ghost"}
              className={`h-12 justify-start gap-3 rounded-xl font-semibold ${activeTab === "dashboard" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
              onClick={() => setActiveTab("dashboard")}
            >
              <LayoutDashboard size={18} aria-hidden="true" /> نظرة عامة
            </Button>

            {perms.can_approve_students && (
              <Button
                variant={activeTab === "students" ? "default" : "ghost"}
                className={`h-12 justify-start gap-3 rounded-xl font-semibold ${activeTab === "students" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
                onClick={() => setActiveTab("students")}
              >
                <Users size={18} aria-hidden="true" /> طلبات التسجيل
                {pendingStudentsCount?.length ? (
                  <span className="mr-auto rounded-full bg-primary-foreground px-2 text-[10px] text-primary">
                    {pendingStudentsCount.length}
                  </span>
                ) : null}
              </Button>
            )}

            {perms.can_approve_files && (
              <Button
                variant={activeTab === "files" ? "default" : "ghost"}
                className={`h-12 justify-start gap-3 rounded-xl font-semibold ${activeTab === "files" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
                onClick={() => setActiveTab("files")}
              >
                <FileText size={18} aria-hidden="true" /> مراجعة الملفات
                {pendingFilesCount?.length ? (
                  <span className="mr-auto rounded-full bg-primary-foreground px-2 text-[10px] text-primary">
                    {pendingFilesCount.length}
                  </span>
                ) : null}
              </Button>
            )}

            {(perms.can_view_files || perms.can_delete_files) && (
              <Button
                variant={activeTab === "allFiles" ? "default" : "ghost"}
                className={`h-12 justify-start gap-3 rounded-xl font-semibold ${activeTab === "allFiles" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
                onClick={() => setActiveTab("allFiles")}
              >
                <FilesIcon size={18} aria-hidden="true" /> إدارة ملفات الكلية
                {activeCollegeFiles.length > 0 ? (
                  <span className="mr-auto rounded-full bg-muted px-2 text-[10px] text-foreground">
                    {activeCollegeFiles.length}
                  </span>
                ) : null}
              </Button>
            )}

            {perms.can_send_announcements && (
              <Button
                variant={activeTab === "announcements" ? "default" : "ghost"}
                className={`h-12 justify-start gap-3 rounded-xl font-semibold ${activeTab === "announcements" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
                onClick={() => setActiveTab("announcements")}
              >
                <Megaphone size={18} aria-hidden="true" /> الإعلانات
              </Button>
            )}
          </nav>

          {/* Main Content */}
          <div className="min-w-0 flex-1">
            {activeTab === "dashboard" && (
              <div className="space-y-6">
                <h2 className="mb-4 text-2xl font-semibold">نظرة عامة</h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {perms.can_approve_students && (
                    <Card className="flex items-center justify-between rounded-2xl border bg-card p-6">
                      <div>
                        <p className="mb-1 text-sm font-medium text-muted-foreground">طلبات التسجيل المعلقة</p>
                        <h3 className="text-3xl font-semibold">{pendingStudentsCount?.length || 0}</h3>
                      </div>
                      <div className="rounded-2xl bg-primary/10 p-4 text-primary">
                        <Users size={22} aria-hidden="true" />
                      </div>
                    </Card>
                  )}
                  {perms.can_approve_files && (
                    <Card className="flex items-center justify-between rounded-2xl border bg-card p-6">
                      <div>
                        <p className="mb-1 text-sm font-medium text-muted-foreground">الملفات المعلقة</p>
                        <h3 className="text-3xl font-semibold">{pendingFilesCount?.length || 0}</h3>
                      </div>
                      <div className="rounded-2xl bg-amber-500/10 p-4 text-amber-600 dark:text-amber-300">
                        <FileText size={22} aria-hidden="true" />
                      </div>
                    </Card>
                  )}
                  {(perms.can_view_files || perms.can_delete_files) && (
                    <Card className="flex items-center justify-between rounded-2xl border bg-card p-6">
                      <div>
                        <p className="mb-1 text-sm font-medium text-muted-foreground">ملفات الكلية النشطة</p>
                        <h3 className="text-3xl font-semibold">{activeCollegeFiles.length}</h3>
                      </div>
                      <div className="rounded-2xl bg-primary/10 p-4 text-primary">
                        <FilesIcon size={22} aria-hidden="true" />
                      </div>
                    </Card>
                  )}
                </div>
              </div>
            )}

            {activeTab === "students" && perms.can_approve_students && (
              <div className="space-y-6">
                <h2 className="mb-4 text-2xl font-semibold">طلبات التسجيل</h2>
                <PendingStudentsTab />
              </div>
            )}

            {activeTab === "files" && perms.can_approve_files && (
              <div className="space-y-6">
                <h2 className="mb-4 text-2xl font-semibold">مراجعة الملفات</h2>
                <PendingFilesTab />
              </div>
            )}

            {activeTab === "allFiles" && (perms.can_view_files || perms.can_delete_files) && (
              <div className="space-y-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <h2 className="text-2xl font-semibold">إدارة ملفات الكلية</h2>
                  <div className="flex w-fit items-center gap-1 rounded-xl border border-border bg-background p-1">
                    <button
                      type="button"
                      aria-pressed={fileViewFilter === "active"}
                      onClick={() => setFileViewFilter("active")}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                        fileViewFilter === "active"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      النشطة ({activeCollegeFiles.length})
                    </button>
                    <button
                      type="button"
                      aria-pressed={fileViewFilter === "hidden"}
                      onClick={() => setFileViewFilter("hidden")}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                        fileViewFilter === "hidden"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      المخفية مؤقتاً ({hiddenCollegeFiles.length})
                    </button>
                  </div>
                </div>

                {displayedFiles.length === 0 ? (
                  <Card className="rounded-2xl border-2 border-dashed p-10 text-center text-sm text-muted-foreground">
                    {fileViewFilter === "active" ? "لا توجد ملفات نشطة حالياً في الكلية" : "لا توجد ملفات مخفية مؤقتاً"}
                  </Card>
                ) : (
                  <div className="space-y-3">
                    {displayedFiles.map((file) => (
                      <Card
                        key={file.id}
                        className="flex flex-col items-start justify-between gap-4 rounded-2xl border bg-card p-4 md:flex-row md:items-center"
                      >
                        <div className="min-w-0 text-right">
                          <h3 className="truncate text-base font-semibold">{file.fileName}</h3>
                          <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
                            <span>المادة: {file.subject}</span>
                            <span>الحالة: {file.deletedAt ? "مخفي مؤقتاً" : file.status}</span>
                            <span>البلاغات: {file.reportsCount}</span>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {!file.deletedAt && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => window.open(buildApiUrl(`/api/files/download/${file.id}`), "_blank")}
                              className="gap-1.5 rounded-xl"
                              aria-label={`تنزيل الملف ${file.fileName}`}
                            >
                              <Download size={14} aria-hidden="true" /> تنزيل
                            </Button>
                          )}

                          {perms.can_delete_files && !file.deletedAt && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={softDeleteFileMutation.isPending}
                              onClick={() => softDeleteFileMutation.mutate({ fileId: file.id })}
                              className="gap-1.5 rounded-xl"
                              aria-label={`إخفاء مؤقتاً للملف ${file.fileName}`}
                            >
                              <EyeOff size={14} aria-hidden="true" /> إخفاء مؤقتاً
                            </Button>
                          )}

                          {perms.can_delete_files && Boolean(file.deletedAt) && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={restoreFileMutation.isPending}
                              onClick={() => restoreFileMutation.mutate({ fileId: file.id })}
                              className="gap-1.5 rounded-xl text-emerald-700 dark:text-emerald-300"
                              aria-label={`استعادة الملف ${file.fileName}`}
                            >
                              <RotateCcw size={14} aria-hidden="true" /> استعادة
                            </Button>
                          )}

                          {perms.can_delete_files && (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => {
                                setHardDeleteError(null);
                                setHardDeleteTarget({ id: file.id, fileName: file.fileName });
                              }}
                              className="gap-1.5 rounded-xl"
                              aria-label={`حذف نهائي للملف ${file.fileName}`}
                            >
                              <Trash2 size={14} aria-hidden="true" /> حذف نهائي
                            </Button>
                          )}
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "announcements" && perms.can_send_announcements && <AnnouncementsManager />}
          </div>
        </div>
      </div>

      <PermanentDeleteDialog
        open={Boolean(hardDeleteTarget)}
        onOpenChange={(o) => {
          if (!o) {
            setHardDeleteTarget(null);
            setHardDeleteError(null);
          }
        }}
        title="تأكيد الحذف النهائي للملف"
        itemName={hardDeleteTarget?.fileName || ""}
        impactItems={[
          "سيُحذف سجل الملف نهائياً مع جميع التعليقات والتقييمات والتصويتات والمفضلات المرتبطة به.",
          "ستُحذف النسخة الفعلية من التخزين (Backblaze B2 أو التخزين المحلي).",
          "لن يُعلن نجاح الحذف إذا تعذّر حذف النسخة الفعلية من التخزين.",
        ]}
        isSubmitting={hardDeleteFileMutation.isPending}
        errorMessage={hardDeleteError}
        onConfirm={() => {
          if (!hardDeleteTarget) return;
          setHardDeleteError(null);
          hardDeleteFileMutation.mutate({ fileId: hardDeleteTarget.id });
        }}
      />
    </DashboardLayout>
  );
}
