import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import {
  Loader2,
  Plus,
  Copy,
  Trash2,
  CheckCircle,
  AlertTriangle,
  Clock,
  Ban,
  EyeOff,
  Eye,
  Sparkles,
} from "lucide-react";
import { motion } from "framer-motion";

type ConfirmState =
  | { kind: "single"; id: number; codePrefix: string }
  | { kind: "purge"; count: number }
  | null;

export default function AdminInvitesTab() {
  const [inviteCount, setInviteCount] = useState<number>(10);
  const [expiresInDays, setExpiresInDays] = useState<number>(30);
  const [newlyGeneratedCodes, setNewlyGeneratedCodes] = useState<string[]>([]);
  const [newlyGeneratedExpiry, setNewlyGeneratedExpiry] = useState<string | null>(null);

  const [activeSubTab, setActiveSubTab] = useState<"default" | "revoked">("default");
  const [includeHiddenUsed, setIncludeHiddenUsed] = useState<boolean>(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmState>(null);

  const defaultInvitesQuery = trpc.admin.listAllInvites.useQuery({
    view: "default",
    includeHiddenUsed,
  });
  const allInvitesForCountsQuery = trpc.admin.listAllInvites.useQuery({
    view: "all",
    includeHiddenUsed: true,
  });
  const revokedInvitesQuery = trpc.admin.listAllInvites.useQuery({
    view: "revoked",
  });

  const refetchAll = () => {
    defaultInvitesQuery.refetch();
    revokedInvitesQuery.refetch();
    allInvitesForCountsQuery.refetch();
  };

  const generateMutation = trpc.admin.generateInvites.useMutation({
    onSuccess: (data) => {
      setNewlyGeneratedCodes(data.codes);
      setNewlyGeneratedExpiry(data.expiresAt);
      toast.success(`تم إنشاء ${data.codes.length} كود دعوة جديد بنجاح — انسخها الآن لأنها لن تُعرض مرة أخرى`);
      refetchAll();
    },
    onError: (err) => toast.error(err.message),
  });

  const revokeMutation = trpc.admin.revokeInvite.useMutation({
    onSuccess: () => {
      toast.success("تم إلغاء الكود ونقله إلى تبويب الملغاة");
      refetchAll();
    },
    onError: (err) => toast.error(err.message),
  });

  const hideUsedMutation = trpc.admin.hideUsedInvite.useMutation({
    onSuccess: (_res, vars) => {
      toast.success(vars.hidden === false ? "تم إظهار الكود المستخدم" : "تم إخفاء الكود المستخدم من القائمة الافتراضية");
      refetchAll();
    },
    onError: (err) => toast.error(err.message),
  });

  const hardDeleteMutation = trpc.admin.hardDeleteInvite.useMutation({
    onSuccess: () => {
      toast.success("تم حذف الكود الملغى نهائياً وتسجيل العملية في سجل التدقيق");
      setConfirmAction(null);
      refetchAll();
    },
    onError: (err) => toast.error(err.message),
  });

  const purgeRevokedMutation = trpc.admin.purgeRevokedInvites.useMutation({
    onSuccess: (res) => {
      toast.success(`تم تنظيف ${res.deletedCount} كود ملغى نهائياً وتسجيل العملية في سجل التدقيق`);
      setConfirmAction(null);
      refetchAll();
    },
    onError: (err) => toast.error(err.message),
  });

  const handleGenerate = () => {
    generateMutation.mutate({ count: inviteCount, expiresInDays });
  };

  const copyToClipboard = (text: string, label = "تم نسخ الكود") => {
    navigator.clipboard.writeText(text);
    toast.success(label);
  };

  const allItems = allInvitesForCountsQuery.data ?? [];
  const hiddenUsedCount = allItems.filter((i) => i.status === "used" && i.isHidden).length;
  const revokedItems = revokedInvitesQuery.data ?? [];
  const cleanableRevokedCount = revokedItems.filter((i) => i.canHardDelete).length;

  const displayedItems =
    activeSubTab === "default" ? defaultInvitesQuery.data ?? [] : revokedItems;
  const isListLoading =
    activeSubTab === "default" ? defaultInvitesQuery.isLoading : revokedInvitesQuery.isLoading;

  const handleConfirmProceed = () => {
    if (!confirmAction) return;
    if (confirmAction.kind === "single") {
      hardDeleteMutation.mutate({ id: confirmAction.id });
    } else {
      purgeRevokedMutation.mutate();
    }
  };

  return (
    <div className="space-y-6">
      <Card
        className="p-8 backdrop-blur-3xl rounded-[3rem] border"
        style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-pink)" }}
      >
        <h2 className="text-2xl font-black mb-2 text-primary">إنشاء أكواد دعوة مشفّرة للأساتذة</h2>
        <p className="text-xs font-bold text-muted-foreground mb-6">
          تُخزَّن تجزئة الكود (SHA-256) فقط في قاعدة البيانات. يُعرض النص الأصلي مرة واحدة فقط عند الإنشاء لتسليمه للأستاذ.
        </p>

        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-muted-foreground">عدد الأكواد</label>
            <input
              type="number"
              min="1"
              max="100"
              value={inviteCount}
              onChange={(e) => setInviteCount(Number(e.target.value))}
              className="w-28 px-4 py-3 bg-background/50 border border-border rounded-xl font-bold block"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-muted-foreground">مدة الصلاحية (بالأيام)</label>
            <input
              type="number"
              min="1"
              max="365"
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(Number(e.target.value))}
              className="w-32 px-4 py-3 bg-background/50 border border-border rounded-xl font-bold block"
            />
          </div>
          <Button
            onClick={handleGenerate}
            disabled={generateMutation.isPending}
            className="rounded-xl h-[50px] px-6 font-bold gap-2 btn-rgb text-white"
          >
            {generateMutation.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            إنشاء {inviteCount} أكواد دعوة
          </Button>
        </div>

        {/* One-time display of newly issued plaintext codes */}
        {newlyGeneratedCodes.length > 0 && (
          <div className="mt-6 p-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-500 font-black text-sm">
                <AlertTriangle size={18} />
                <span>احفظ هذه الأكواد الآن — لن يمكن استرجاعها بعد إغلاق أو تحديث الصفحة!</span>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => copyToClipboard(newlyGeneratedCodes.join("\n"), "تم نسخ جميع الأكواد")}
                className="gap-2 rounded-xl font-bold"
              >
                <Copy size={14} /> نسخ الكل ({newlyGeneratedCodes.length})
              </Button>
            </div>
            {newlyGeneratedExpiry && (
              <p className="text-xs font-bold text-muted-foreground">
                تنتهي صلاحية هذه الدفعة في: {new Date(newlyGeneratedExpiry).toLocaleDateString("ar-LY")}
              </p>
            )}
            <div className="grid gap-2 md:grid-cols-2">
              {newlyGeneratedCodes.map((code, idx) => (
                <div
                  key={code}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-background/80 border border-border"
                >
                  <code dir="ltr" className="text-xs font-mono font-black text-primary">
                    {idx + 1}. {code}
                  </code>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => copyToClipboard(code)}
                    className="h-7 w-7 rounded-lg"
                  >
                    <Copy size={14} />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      <Card
        className="p-8 backdrop-blur-3xl rounded-[3rem] border"
        style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-pink)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl font-black text-primary">سجل الأكواد المُصدَرة (تجزئة آمنة)</h2>
            <p className="text-xs font-bold text-muted-foreground mt-1">
              الأكواد المستخدمة مرتبطة بحسابات الأساتذة فلا تُحذف نهائياً بل يمكن إخفاؤها فقط.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sub-tabs: Default (Active & Used) vs Revoked */}
            <div
              className="inline-flex rounded-2xl p-1 border"
              style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-pink)" }}
              role="tablist"
              aria-label="تصنيف أكواد الدعوة"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeSubTab === "default"}
                onClick={() => setActiveSubTab("default")}
                className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${
                  activeSubTab === "default"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                النشطة والمستخدمة ({defaultInvitesQuery.data?.length ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSubTab === "revoked"}
                onClick={() => setActiveSubTab("revoked")}
                className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${
                  activeSubTab === "revoked"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                الملغاة ({revokedItems.length})
              </button>
            </div>

            {activeSubTab === "default" && hiddenUsedCount > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIncludeHiddenUsed((prev) => !prev)}
                className="rounded-xl font-bold gap-1.5 text-xs"
              >
                {includeHiddenUsed ? <EyeOff size={14} /> : <Eye size={14} />}
                {includeHiddenUsed
                  ? "إخفاء المستخدمة المخفية"
                  : `عرض المخفية (${hiddenUsedCount})`}
              </Button>
            )}

            {activeSubTab === "revoked" && cleanableRevokedCount > 0 && (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={purgeRevokedMutation.isPending}
                onClick={() =>
                  setConfirmAction({ kind: "purge", count: cleanableRevokedCount })
                }
                className="rounded-xl font-bold gap-1.5 text-xs"
              >
                <Sparkles size={14} />
                تنظيف الملغاة ({cleanableRevokedCount})
              </Button>
            )}
          </div>
        </div>

        {isListLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="animate-spin text-primary w-8 h-8" />
          </div>
        ) : displayedItems.length === 0 ? (
          <div className="text-center py-20 text-muted-foreground font-bold">
            {activeSubTab === "revoked"
              ? "لا توجد أكواد ملغاة حالياً"
              : "لا توجد أكواد نشطة أو مستخدمة حالياً"}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {displayedItems.map((invite) => (
              <motion.div key={invite.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                <Card className="p-6 rounded-2xl border flex flex-col gap-3 bg-background/30 hover:bg-background/50 transition-colors">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <code dir="ltr" className="text-sm font-mono font-black text-primary bg-primary/10 px-3 py-1 rounded-lg">
                        {invite.codePrefix}
                      </code>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {invite.status === "active" && !invite.isExpired ? (
                          <span className="text-xs font-bold text-emerald-500 bg-emerald-500/10 px-2 py-1 rounded-md">
                            متاح للاستخدام
                          </span>
                        ) : invite.status === "used" ? (
                          <>
                            <span className="text-xs font-bold text-blue-500 bg-blue-500/10 px-2 py-1 rounded-md">
                              مُستخدم
                            </span>
                            {invite.isHidden && (
                              <span className="text-xs font-bold text-muted-foreground bg-muted px-2 py-1 rounded-md">
                                مخفي
                              </span>
                            )}
                          </>
                        ) : invite.status === "active" && invite.isExpired ? (
                          <span className="text-xs font-bold text-amber-500 bg-amber-500/10 px-2 py-1 rounded-md">
                            منتهي الصلاحية
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-red-500 bg-red-500/10 px-2 py-1 rounded-md">
                            مُلغى
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Active invite -> Revoke (moves to "الملغاة" tab) */}
                    {invite.status === "active" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={revokeMutation.isPending}
                        onClick={() => revokeMutation.mutate({ id: invite.id })}
                        className="h-8 px-2.5 rounded-lg hover:bg-amber-500/10 hover:text-amber-500 text-amber-500 font-bold text-xs gap-1"
                        title="إلغاء الكود ونقله لتبويب الملغاة"
                      >
                        <Ban size={14} />
                        إلغاء
                      </Button>
                    )}

                    {/* Used invite -> Hide/Unhide ONLY (never hard-deleted) */}
                    {invite.status === "used" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={hideUsedMutation.isPending}
                        onClick={() =>
                          hideUsedMutation.mutate({
                            id: invite.id,
                            hidden: !invite.isHidden,
                          })
                        }
                        className="h-8 px-2.5 rounded-lg text-muted-foreground hover:text-foreground font-bold text-xs gap-1"
                        title={
                          invite.isHidden
                            ? "إظهار الكود المستخدم في القائمة"
                            : "إخفاء الكود المستخدم (يبقى محفوظاً في السجل)"
                        }
                      >
                        {invite.isHidden ? <Eye size={14} /> : <EyeOff size={14} />}
                        {invite.isHidden ? "إظهار" : "إخفاء"}
                      </Button>
                    )}

                    {/* Revoked & unlinked invite -> Hard Delete (with confirmation dialog) */}
                    {invite.status === "revoked" && invite.canHardDelete && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={hardDeleteMutation.isPending}
                        onClick={() =>
                          setConfirmAction({
                            kind: "single",
                            id: invite.id,
                            codePrefix: invite.codePrefix,
                          })
                        }
                        className="h-8 px-2.5 rounded-lg hover:bg-red-500/10 hover:text-red-500 text-red-500 font-bold text-xs gap-1"
                        title="حذف نهائي من قاعدة البيانات"
                      >
                        <Trash2 size={14} />
                        حذف نهائي
                      </Button>
                    )}
                  </div>

                  {invite.expiresAt && (
                    <div className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
                      <Clock size={13} />
                      ينتهي في: {new Date(invite.expiresAt).toLocaleDateString("ar-LY")}
                    </div>
                  )}

                  {invite.status === "used" && (
                    <div className="text-xs font-bold text-muted-foreground bg-muted/40 p-3 rounded-xl flex items-center gap-2">
                      <CheckCircle size={15} className="text-blue-500 shrink-0" />
                      <span>
                        {invite.studentName ? (
                          <>
                            استُخدم بواسطة: <span className="text-foreground">{invite.studentName}</span>
                            {invite.teacherUsername ? ` (@${invite.teacherUsername})` : ""}
                          </>
                        ) : (
                          "كود مستخدم — محمي من الحذف النهائي"
                        )}
                      </span>
                    </div>
                  )}

                  {invite.status === "revoked" && invite.isLinkedToAccount && (
                    <div className="text-xs font-bold text-muted-foreground bg-muted/40 p-3 rounded-xl">
                      مرتبط بحساب أستاذ — لا يُحذف نهائياً
                    </div>
                  )}
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </Card>

      {/* Confirmation Dialog for Single Hard Delete & Bulk Purge of Revoked Invites */}
      <AlertDialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null);
        }}
      >
        <AlertDialogContent dir="rtl" className="rounded-2xl border">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle className="font-black text-lg">
              {confirmAction?.kind === "purge"
                ? "تأكيد تنظيف جميع الأكواد الملغاة"
                : "تأكيد الحذف النهائي لكود الدعوة"}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-relaxed text-right">
              {confirmAction?.kind === "purge" ? (
                <>
                  سيتم حذف <strong>{confirmAction.count}</strong> كود ملغى غير مرتبط بأي حساب نهائياً من قاعدة البيانات مع تسجيل العملية في سجل التدقيق. لن تتأثر الأكواد النشطة أو المستخدمة.
                </>
              ) : (
                <>
                  هل أنت متأكد من الحذف النهائي للكود الملغى{" "}
                  <code dir="ltr" className="font-mono font-bold text-foreground">
                    {confirmAction?.codePrefix}
                  </code>
                  ؟ لا يمكن التراجع عن هذا الإجراء وسيُسجَّل في سجل التدقيق.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse sm:justify-start gap-2">
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleConfirmProceed();
              }}
              disabled={hardDeleteMutation.isPending || purgeRevokedMutation.isPending}
              className="bg-destructive text-white hover:bg-destructive/90 rounded-xl font-bold"
            >
              {hardDeleteMutation.isPending || purgeRevokedMutation.isPending ? (
                <Loader2 className="animate-spin w-4 h-4" />
              ) : confirmAction?.kind === "purge" ? (
                "نعم، تنظيف الملغاة"
              ) : (
                "نعم، حذف نهائي"
              )}
            </AlertDialogAction>
            <AlertDialogCancel className="rounded-xl font-bold">تراجع</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
