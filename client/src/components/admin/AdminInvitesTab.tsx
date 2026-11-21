import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2, Plus, Copy, Trash2, CheckCircle, AlertTriangle, Clock } from "lucide-react";
import { motion } from "framer-motion";

export default function AdminInvitesTab() {
  const [inviteCount, setInviteCount] = useState<number>(10);
  const [expiresInDays, setExpiresInDays] = useState<number>(30);
  const [newlyGeneratedCodes, setNewlyGeneratedCodes] = useState<string[]>([]);
  const [newlyGeneratedExpiry, setNewlyGeneratedExpiry] = useState<string | null>(null);

  const invitesQuery = trpc.admin.listAllInvites.useQuery();

  const generateMutation = trpc.admin.generateInvites.useMutation({
    onSuccess: (data) => {
      setNewlyGeneratedCodes(data.codes);
      setNewlyGeneratedExpiry(data.expiresAt);
      toast.success(`تم إنشاء ${data.codes.length} كود دعوة جديد بنجاح — انسخها الآن لأنها لن تُعرض مرة أخرى`);
      invitesQuery.refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const revokeMutation = trpc.admin.revokeInvite.useMutation({
    onSuccess: () => {
      toast.success("تم إبطال الكود بنجاح");
      invitesQuery.refetch();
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
              <div className="flex items-center gap-2 text-amber-400 font-black text-sm">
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
        <h2 className="text-2xl font-black mb-6 text-primary">سجل الأكواد المُصدَرة (تجزئة آمنة)</h2>

        {invitesQuery.isLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="animate-spin text-primary w-8 h-8" />
          </div>
        ) : invitesQuery.data?.length === 0 ? (
          <div className="text-center py-20 text-muted-foreground font-bold">لا توجد أكواد دعوة حالياً</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {invitesQuery.data?.map((invite) => (
              <motion.div key={invite.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                <Card className="p-6 rounded-2xl border flex flex-col gap-3 bg-background/30 hover:bg-background/50 transition-colors">
                  <div className="flex justify-between items-start">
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
                          <span className="text-xs font-bold text-blue-500 bg-blue-500/10 px-2 py-1 rounded-md">
                            مُستخدم
                          </span>
                        ) : invite.isExpired ? (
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
                    {invite.status === "active" && !invite.isExpired && (
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={revokeMutation.isPending}
                        onClick={() => revokeMutation.mutate({ id: invite.id })}
                        className="h-8 w-8 rounded-lg hover:bg-red-500/10 hover:text-red-500 text-red-400"
                        title="إبطال الكود"
                      >
                        <Trash2 size={16} />
                      </Button>
                    )}
                  </div>

                  {invite.expiresAt && (
                    <div className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
                      <Clock size={13} />
                      ينتهي في: {new Date(invite.expiresAt).toLocaleDateString("ar-LY")}
                    </div>
                  )}

                  {invite.status === "used" && invite.studentName && (
                    <div className="text-xs font-bold text-muted-foreground bg-white/5 p-3 rounded-xl flex items-center gap-2">
                      <CheckCircle size={15} className="text-blue-500 shrink-0" />
                      <span>
                        استُخدم بواسطة: <span className="text-foreground">{invite.studentName}</span>
                        {invite.teacherUsername ? ` (@${invite.teacherUsername})` : ""}
                      </span>
                    </div>
                  )}
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
