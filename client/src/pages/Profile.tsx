import SupportLink from "@/components/SupportLink";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CheckCircle2,
  Cloud,
  FileText,
  Loader2,
  Lock,
  MessageSquare,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Logo from "@/components/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import ReputationBadge from "@/components/ReputationBadge";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { m, slideVariants, useReducedMotion } from "@/lib/motion";

export default function Profile() {
  const { user: authUser } = useAuth({ redirectOnUnauthenticated: true });
  const user = authUser as any;
  const prefersReduced = Boolean(useReducedMotion());

  useDocumentTitle("الملف الشخصي");

  const myFilesQuery = trpc.files.myFiles.useQuery(undefined, {
    enabled: !!user,
  });
  const myPrivateFilesQuery = trpc.files.getMyPrivateFiles.useQuery(undefined, {
    enabled: !!user,
  });
  const myCommentsQuery = trpc.comments.myComments.useQuery(undefined, {
    enabled: !!user,
  });
  const trpcContext = trpc.useContext();

  const makePublicMutation = trpc.files.makePublic.useMutation({
    onSuccess: () => {
      toast.success("تم تقديم طلب نشر ملفك للمنصة العامة. سيتم مراجعته.");
      myPrivateFilesQuery.refetch();
      myFilesQuery.refetch();
    },
    onError: (err) => {
      toast.error(err.message || "حدث خطأ أثناء تقديم الطلب");
    },
  });

  const deletePrivateFileMutation = trpc.files.deleteMyPrivateFile.useMutation({
    onSuccess: () => {
      toast.success("تم حذف الملف الخاص بنجاح");
      myPrivateFilesQuery.refetch();
    },
    onError: (err) => {
      toast.error(err.message || "حدث خطأ أثناء الحذف");
    },
  });

  const deleteFileMutation = trpc.files.delete.useMutation({
    onMutate: async ({ fileId }) => {
      await trpcContext.files.myFiles.cancel();
      const previousFiles = trpcContext.files.myFiles.getData();

      trpcContext.files.myFiles.setData(undefined, (old) => {
        if (!old) return [];
        return old.filter((f) => f.id !== fileId);
      });

      return { previousFiles };
    },
    onError: (err, _newFile, context: any) => {
      toast.error(err.message || "فشل الحذف، يرجى المحاولة مرة أخرى");
      if (context?.previousFiles) {
        trpcContext.files.myFiles.setData(undefined, context.previousFiles);
      }
    },
    onSuccess: () => {
      toast.success("تم حذف الملف بنجاح");
    },
    onSettled: () => {
      myFilesQuery.refetch();
    },
  });

  if (!user) return null;

  return (
    <div
      className="min-h-screen flex flex-col overflow-x-hidden"
      style={{
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
      }}
      dir="rtl"
    >
      <div className="hidden md:block">
        <Navbar />
      </div>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-10 pt-4 md:pt-28 pb-24 md:pb-16 space-y-6">
        {/* Mobile Header */}
        <div className="md:hidden flex items-center justify-between gap-3">
          <h1 className="text-xl font-bold mb-0">ملفي الشخصي</h1>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Logo className="scale-75 origin-left" />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* User Info Sidebar */}
          <Card
            className="lg:col-span-4 p-6 md:p-7 rounded-3xl border text-center flex flex-col items-center shadow-sm space-y-4"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-color)",
            }}
          >
            <div
              className="w-20 h-20 rounded-3xl flex items-center justify-center border"
              style={{
                backgroundColor: "var(--bg-secondary)",
                color: "var(--accent-primary)",
                borderColor: "var(--border-color)",
              }}
            >
              <User size={40} />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-center gap-1.5">
                <h2
                  className="text-xl font-bold mb-0"
                  style={{ color: "var(--text-primary)" }}
                >
                  {user.fullName}
                </h2>
                {user.verificationStatus === "VERIFIED" && (
                  <CheckCircle2
                    className="w-5 h-5 shrink-0"
                    style={{ color: "var(--accent-primary)" }}
                    aria-label="حساب موثق"
                  />
                )}
              </div>

              <p
                className="font-bold text-xs mb-0"
                style={{ color: "var(--text-muted)" }}
              >
                {(user as any).isOAuth
                  ? "حساب Google مرتبط"
                  : user.role === "professor" && user.teacherUsername
                    ? `معرّف الأستاذ: @${user.teacherUsername}`
                    : `رقم القيد: ${user.studentID}`}
              </p>
            </div>

            <ReputationBadge points={user.petals} />

            {user.verificationStatus === "PENDING" && (
              <div className="px-3.5 py-1.5 rounded-full text-xs font-bold border bg-amber-500/10 text-amber-600 dark:text-amber-300 border-amber-500/25">
                حسابك قيد المراجعة
              </div>
            )}
            {user.verificationStatus === "REJECTED" && (
              <div className="px-3.5 py-1.5 rounded-full text-xs font-bold border bg-red-500/10 text-red-600 dark:text-red-300 border-red-500/25">
                تم رفض الحساب — تواصل مع الإدارة
              </div>
            )}

            <div
              className="w-full h-[1px]"
              style={{ backgroundColor: "var(--border-color)" }}
            />

            <div className="flex flex-col gap-2.5 w-full">
              <div
                className="flex justify-between items-center px-4 py-3 rounded-2xl border"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-color)",
                }}
              >
                <span
                  className="text-xs font-bold"
                  style={{ color: "var(--text-muted)" }}
                >
                  الملفات المرفوعة
                </span>
                <span
                  className="font-bold tabular-nums"
                  style={{ color: "var(--accent-primary)" }}
                >
                  {myFilesQuery.data?.length || 0}
                </span>
              </div>
              <div
                className="flex justify-between items-center px-4 py-3 rounded-2xl border"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-color)",
                }}
              >
                <span
                  className="text-xs font-bold"
                  style={{ color: "var(--text-muted)" }}
                >
                  التعليقات
                </span>
                <span
                  className="font-bold tabular-nums"
                  style={{ color: "var(--accent-primary)" }}
                >
                  {myCommentsQuery.data?.length || 0}
                </span>
              </div>
            </div>

            <div className="pt-1">
              <SupportLink />
            </div>
          </Card>

          {/* Activity Tabs */}
          <div className="lg:col-span-8">
            <Tabs defaultValue="files" className="space-y-6">
              <TabsList
                className="border p-1.5 rounded-2xl h-14 w-full flex"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-color)",
                }}
              >
                <TabsTrigger
                  value="files"
                  className="flex-1 rounded-xl h-full data-[state=active]:bg-[var(--bg-secondary)] data-[state=active]:shadow-sm font-bold text-sm flex gap-2"
                  style={{ color: "var(--text-primary)" }}
                >
                  <FileText size={17} />
                  ملفاتي
                </TabsTrigger>
                <TabsTrigger
                  value="comments"
                  className="flex-1 rounded-xl h-full data-[state=active]:bg-[var(--bg-secondary)] data-[state=active]:shadow-sm font-bold text-sm flex gap-2"
                  style={{ color: "var(--text-primary)" }}
                >
                  <MessageSquare size={17} />
                  تعليقاتي
                </TabsTrigger>
              </TabsList>

              <TabsContent value="files" className="space-y-6">
                {/* Private Files Section */}
                {user?.role === "student" && (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-bold flex items-center gap-2 mb-0">
                        <Lock
                          className="w-4 h-4"
                          style={{ color: "var(--accent-primary)" }}
                        />
                        <span>ملفاتي الخاصة</span>
                      </h2>
                      <span
                        className="text-xs font-bold px-3 py-1 rounded-full border"
                        style={{
                          backgroundColor: "var(--bg-secondary)",
                          borderColor: "var(--border-color)",
                          color: "var(--accent-primary)",
                        }}
                      >
                        {myPrivateFilesQuery.data?.length || 0}/3 مستخدمة
                      </span>
                    </div>
                    {myPrivateFilesQuery.isLoading ? (
                      <div className="flex justify-center py-8">
                        <Loader2
                          className="animate-spin"
                          style={{ color: "var(--accent-primary)" }}
                        />
                      </div>
                    ) : myPrivateFilesQuery.data?.length === 0 ? (
                      <Card
                        className="p-8 text-center border-dashed rounded-2xl"
                        style={{
                          backgroundColor: "var(--bg-cards)",
                          borderColor: "var(--border-color)",
                        }}
                      >
                        <p
                          className="font-bold text-sm mb-0"
                          style={{ color: "var(--text-muted)" }}
                        >
                          ليس لديك أي ملفات خاصة حالياً
                        </p>
                      </Card>
                    ) : (
                      <div className="grid gap-3">
                        {myPrivateFilesQuery.data?.map((file) => (
                          <m.div
                            key={file.id}
                            initial={prefersReduced ? false : "hidden"}
                            animate="visible"
                            variants={slideVariants}
                          >
                            <Card
                              className="p-5 rounded-2xl border flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 shadow-sm"
                              style={{
                                backgroundColor: "var(--bg-cards)",
                                borderColor: "var(--border-color)",
                              }}
                            >
                              <div className="min-w-0">
                                <h3 className="font-bold text-base truncate mb-1">
                                  {file.fileName}
                                </h3>
                                <p
                                  className="text-xs font-medium mb-0"
                                  style={{ color: "var(--text-muted)" }}
                                >
                                  {file.subject} • {file.year} •{" "}
                                  {(file.fileSize / 1024 / 1024).toFixed(2)} MB
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <Button
                                  variant="outline"
                                  onClick={() =>
                                    makePublicMutation.mutate({
                                      fileId: file.id,
                                    })
                                  }
                                  disabled={makePublicMutation.isPending}
                                  className="rounded-xl font-bold text-xs"
                                  style={{
                                    borderColor: "var(--accent-primary)",
                                    color: "var(--accent-primary)",
                                  }}
                                >
                                  طلب نشر للعامة
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  disabled={
                                    deletePrivateFileMutation.isPending
                                  }
                                  onClick={() =>
                                    deletePrivateFileMutation.mutate({
                                      fileId: file.id,
                                    })
                                  }
                                  aria-label="حذف الملف الخاص"
                                  className="rounded-xl hover:bg-red-500/10 text-red-500"
                                >
                                  <Trash2 size={18} />
                                </Button>
                              </div>
                            </Card>
                          </m.div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Public Files Section */}
                <div className="space-y-3.5">
                  <h2 className="text-lg font-bold flex items-center gap-2 mb-0">
                    <Cloud
                      className="w-4 h-4"
                      style={{ color: "var(--accent-primary)" }}
                    />
                    <span>ملفاتي المنشورة</span>
                  </h2>
                  {myFilesQuery.isLoading ? (
                    <div className="flex justify-center py-12">
                      <Loader2
                        className="animate-spin"
                        style={{ color: "var(--accent-primary)" }}
                      />
                    </div>
                  ) : myFilesQuery.data?.length === 0 ? (
                    <Card
                      className="p-12 text-center border-dashed rounded-2xl"
                      style={{
                        backgroundColor: "var(--bg-cards)",
                        borderColor: "var(--border-color)",
                      }}
                    >
                      <p
                        className="font-bold text-sm mb-0"
                        style={{ color: "var(--text-muted)" }}
                      >
                        لم تقم برفع أي ملفات عامة بعد
                      </p>
                    </Card>
                  ) : (
                    <div className="grid gap-3">
                      {myFilesQuery.data?.map((file) => (
                        <m.div
                          key={file.id}
                          initial={prefersReduced ? false : "hidden"}
                          animate="visible"
                          variants={slideVariants}
                        >
                          <Card
                            className="p-5 rounded-2xl border flex justify-between items-center gap-4 shadow-sm"
                            style={{
                              backgroundColor: "var(--bg-cards)",
                              borderColor: "var(--border-color)",
                            }}
                          >
                            <div className="min-w-0">
                              <h3 className="font-bold text-base truncate mb-1">
                                {file.fileName}
                              </h3>
                              <p
                                className="text-xs font-medium mb-0"
                                style={{ color: "var(--text-muted)" }}
                              >
                                {file.subject} • {file.year}
                              </p>
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() =>
                                deleteFileMutation.mutate({ fileId: file.id })
                              }
                              aria-label="حذف الملف"
                              className="rounded-xl hover:bg-red-500/10 text-red-500 shrink-0"
                            >
                              <Trash2 size={18} />
                            </Button>
                          </Card>
                        </m.div>
                      ))}
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="comments" className="space-y-3">
                {myCommentsQuery.isLoading ? (
                  <div className="flex justify-center py-12">
                    <Loader2
                      className="animate-spin"
                      style={{ color: "var(--accent-primary)" }}
                    />
                  </div>
                ) : myCommentsQuery.data?.length === 0 ? (
                  <Card
                    className="p-12 text-center border-dashed rounded-2xl"
                    style={{
                      backgroundColor: "var(--bg-cards)",
                      borderColor: "var(--border-color)",
                    }}
                  >
                    <p
                      className="font-bold text-sm mb-0"
                      style={{ color: "var(--text-muted)" }}
                    >
                      لم تكتب أي تعليقات بعد
                    </p>
                  </Card>
                ) : (
                  myCommentsQuery.data?.map((comment: any) => (
                    <m.div
                      key={comment.id}
                      initial={prefersReduced ? false : "hidden"}
                      animate="visible"
                      variants={slideVariants}
                    >
                      <Card
                        className="p-5 rounded-2xl border shadow-sm space-y-2"
                        style={{
                          backgroundColor: "var(--bg-cards)",
                          borderColor: "var(--border-color)",
                        }}
                      >
                        <p className="font-medium text-sm mb-0">
                          {comment.content}
                        </p>
                        <div
                          className="flex flex-wrap items-center gap-2 text-xs font-bold"
                          style={{ color: "var(--text-muted)" }}
                        >
                          <span style={{ color: "var(--accent-primary)" }}>
                            على ملف:
                          </span>
                          <span style={{ color: "var(--text-primary)" }}>
                            {comment.fileName}
                          </span>
                          <span>•</span>
                          <span>
                            {new Date(comment.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      </Card>
                    </m.div>
                  ))
                )}
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
