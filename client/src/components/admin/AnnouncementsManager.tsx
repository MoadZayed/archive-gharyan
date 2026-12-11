import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import PermanentDeleteDialog from "@/components/admin/PermanentDeleteDialog";
import { EyeOff, ImagePlus, Loader2, Megaphone, RotateCcw, Send, Trash2, X } from "lucide-react";

const AUDIENCE_LABELS: Record<string, string> = {
  all: "الكل",
  students: "الطلاب فقط",
  moderators: "المشرفين فقط",
};

const TONE_OPTIONS = [
  { id: "neutral", label: "هادئ" },
  { id: "sage", label: "أخضر هادئ" },
  { id: "sky", label: "أزرق هادئ" },
  { id: "amber", label: "تنبيه دافئ" },
  { id: "rose", label: "رمادي هادئ" },
] as const;

const STICKER_OPTIONS = [null, "📢", "📌", "⭐", "📅", "⚠️", "🎓", "✅"] as const;

type ToneId = (typeof TONE_OPTIONS)[number]["id"];
type StickerOption = (typeof STICKER_OPTIONS)[number];

export default function AnnouncementsManager() {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [audience, setAudience] = useState<"all" | "students" | "moderators">("all");
  const [tone, setTone] = useState<ToneId>("neutral");
  const [sticker, setSticker] = useState<StickerOption>("📢");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "hidden">("all");

  const [deleteTarget, setDeleteTarget] = useState<{ id: number; label: string } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { data: announcements, isLoading, refetch } = trpc.announcements.listManage.useQuery();

  const imageUploadIntentMutation = trpc.announcements.createImageUploadIntent.useMutation();

  const createMutation = trpc.announcements.create.useMutation({
    onSuccess: () => {
      toast.success("تم إرسال الإعلان بنجاح");
      setTitle("");
      setContent("");
      setTone("neutral");
      setSticker("📢");
      setImageFile(null);
      setImagePreview(null);
      refetch();
    },
    onError: (err) => toast.error(err.message || "حدث خطأ أثناء إرسال الإعلان"),
  });

  const setActiveMutation = trpc.announcements.setActive.useMutation({
    onSuccess: (res) => {
      toast.success(res.isActive ? "تمت استعادة الإعلان وعرضه للطلاب" : "تم إخفاء الإعلان مؤقتاً");
      refetch();
    },
    onError: (err) => toast.error(err.message || "تعذّر تحديث حالة الإعلان"),
  });

  const hardDeleteMutation = trpc.announcements.hardDelete.useMutation({
    onSuccess: () => {
      toast.success("تم حذف الإعلان نهائياً");
      setDeleteError(null);
      setDeleteTarget(null);
      refetch();
    },
    onError: (err) => {
      setDeleteError(err.message || "تعذّر حذف الإعلان نهائياً، حاول مرة أخرى");
    },
  });

  const handleSend = async () => {
    if (title.trim().length < 4) {
      toast.error("اكتب عنواناً واضحاً يشد انتباه الطلاب (4 أحرف على الأقل)");
      return;
    }
    if (content.trim().length < 5) {
      toast.error("نص الإعلان قصير جداً (5 أحرف على الأقل)");
      return;
    }
    let imageKey: string | undefined;
    setUploadingImage(true);
    try {
      if (imageFile) {
        const imageHashBuffer = await crypto.subtle.digest(
          "SHA-256",
          await imageFile.arrayBuffer()
        );
        const fileHash = Array.from(new Uint8Array(imageHashBuffer))
          .map((byte) => byte.toString(16).padStart(2, "0"))
          .join("");
        const intent = await imageUploadIntentMutation.mutateAsync({
          fileName: imageFile.name,
          mimeType: imageFile.type as "image/jpeg" | "image/png" | "image/webp",
          fileSize: imageFile.size,
          fileHash,
        });
        const upload = await fetch(intent.uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": imageFile.type,
            "x-amz-checksum-sha256": intent.checksumSha256,
          },
          body: imageFile,
        });
        if (!upload.ok) throw new Error("تعذّر رفع صورة الإعلان إلى التخزين");
        imageKey = intent.imageKey;
      }
    } catch (err: any) {
      toast.error(err?.message || "تعذّر تجهيز صورة الإعلان");
      setUploadingImage(false);
      return;
    }
    setUploadingImage(false);
    createMutation.mutate({
      title: title.trim(),
      content: content.trim(),
      targetAudience: audience,
      tone,
      sticker,
      imageKey,
    });
  };

  const filtered = (announcements || []).filter((ann) => {
    if (statusFilter === "active") return ann.isActive;
    if (statusFilter === "hidden") return !ann.isActive;
    return true;
  });

  return (
    <div className="space-y-8" dir="rtl">
      <div>
        <h2 className="mb-4 flex items-center gap-2 text-2xl font-semibold text-foreground">
          <Megaphone className="h-5 w-5 text-primary" aria-hidden="true" />
          <span>إرسال إعلان جديد</span>
        </h2>

        <Card className="space-y-4 rounded-2xl border border-border bg-card/80 p-6 shadow-sm">
          <div>
            <label htmlFor="ann-title" className="mb-1.5 block text-xs font-medium text-muted-foreground">
              عنوان الإعلان (عبارة تشد الانتباه)
            </label>
            <Input
              id="ann-title"
              placeholder="مثال: موعد مهم يخصّ تسجيل موادك هذا الفصل"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded-xl bg-background"
            />
          </div>

          <div>
            <label htmlFor="ann-image" className="mb-1.5 block text-xs font-medium text-muted-foreground">
              صورة الإعلان أو الفعالية (اختيارية، حتى 5 ميجابايت)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="ann-image" className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-background px-4 text-sm font-medium hover:bg-muted">
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                اختيار صورة
                <input
                  id="ann-image"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (!file) return;
                    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
                      toast.error("اختر صورة JPG أو PNG أو WebP لا تتجاوز 5 ميجابايت");
                      event.currentTarget.value = "";
                      return;
                    }
                    setImageFile(file);
                    const reader = new FileReader();
                    reader.onload = () => setImagePreview(typeof reader.result === "string" ? reader.result : null);
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
              {imageFile && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="max-w-52 truncate">{imageFile.name}</span>
                  <button type="button" aria-label="إزالة صورة الإعلان" onClick={() => { setImageFile(null); setImagePreview(null); }} className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
            {imagePreview && <img src={imagePreview} alt="معاينة صورة الإعلان" className="mt-3 max-h-56 w-full rounded-xl border border-border object-cover" />}
          </div>

          <div>
            <label htmlFor="ann-content" className="mb-1.5 block text-xs font-medium text-muted-foreground">
              نص الإعلان
            </label>
            <Textarea
              id="ann-content"
              placeholder="اكتب نص الإعلان هنا..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="min-h-[110px] rounded-xl bg-background"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">لون البطاقة</p>
              <div className="flex flex-wrap gap-2">
                {TONE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={tone === opt.id}
                    onClick={() => setTone(opt.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      tone === opt.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">الملصق (اختياري)</p>
              <div className="flex flex-wrap gap-2">
                {STICKER_OPTIONS.map((st, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-pressed={sticker === st}
                    aria-label={st ? `اختيار الملصق ${st}` : "بدون ملصق"}
                    onClick={() => setSticker(st)}
                    className={`rounded-lg border px-3 py-1.5 text-sm transition-colors ${
                      sticker === st
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {st || "بدون"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background/70 p-4" aria-live="polite">
            <p className="mb-2 text-xs font-medium text-muted-foreground">معاينة الإعلان</p>
            <div data-tone={tone} className="announcement-card flex flex-col gap-3 rounded-xl border p-4">
              {imagePreview && <img src={imagePreview} alt="" className="max-h-52 w-full rounded-lg object-cover" />}
              <div className="flex items-start gap-3">
              {sticker && (
                <span className="text-xl" aria-hidden="true">
                  {sticker}
                </span>
              )}
              <div className="min-w-0">
                <p className="text-lg font-semibold">{title.trim() || "عنوان يشد انتباه الطلاب"}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-6">
                  {content.trim() || "سيظهر نص الإعلان هنا."}
                </p>
              </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="flex w-fit items-center gap-1.5 rounded-xl border border-border bg-background p-1">
              {(["all", "students", "moderators"] as const).map((aud) => (
                <button
                  key={aud}
                  type="button"
                  aria-pressed={audience === aud}
                  onClick={() => setAudience(aud)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    audience === aud
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {AUDIENCE_LABELS[aud]}
                </button>
              ))}
            </div>

            <Button
              type="button"
              onClick={handleSend}
              disabled={createMutation.isPending || uploadingImage}
              className="h-11 gap-2 rounded-xl px-6 font-semibold"
            >
              {createMutation.isPending || uploadingImage ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              <span>إرسال الإعلان</span>
            </Button>
          </div>
        </Card>
      </div>

      <div className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h3 className="text-xl font-semibold text-foreground">إدارة الإعلانات</h3>
          <div className="flex w-fit items-center gap-1 rounded-xl border border-border bg-background p-1">
            {(
              [
                { id: "all", label: "الكل" },
                { id: "active", label: "النشطة" },
                { id: "hidden", label: "المخفية مؤقتاً" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={statusFilter === tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>جارٍ تحميل الإعلانات...</span>
          </div>
        ) : filtered.length === 0 ? (
          <Card className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            لا توجد إعلانات في هذا القسم حالياً
          </Card>
        ) : (
          <div className="space-y-3">
            {filtered.map((ann) => (
              <Card
                key={ann.id}
                data-tone={ann.tone || "neutral"}
                className={`announcement-card rounded-2xl border p-4 transition-opacity ${
                  !ann.isActive ? "opacity-75" : ""
                }`}
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="flex min-w-0 items-start gap-3">
                    {ann.imageUrl && (
                      <img src={ann.imageUrl} alt="" loading="lazy" className="h-20 w-28 shrink-0 rounded-lg object-cover" />
                    )}
                    {ann.sticker && (
                      <span className="shrink-0 text-xl" aria-hidden="true">
                        {ann.sticker}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {ann.title && <h4 className="font-semibold">{ann.title}</h4>}
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            ann.isActive
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                          }`}
                        >
                          {ann.isActive ? "نشط" : "مخفي مؤقتاً"}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{ann.content}</p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs opacity-80">
                        <span>{new Date(ann.createdAt).toLocaleDateString("ar-LY")}</span>
                        <span>موجه إلى: {AUDIENCE_LABELS[ann.targetAudience] || ann.targetAudience}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {ann.isActive ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={setActiveMutation.isPending}
                        onClick={() => setActiveMutation.mutate({ id: ann.id, isActive: false })}
                        className="gap-1.5 rounded-xl bg-background/80"
                        aria-label={`إخفاء مؤقتاً للإعلان ${ann.title || ann.id}`}
                      >
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                        <span>إخفاء مؤقتاً</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={setActiveMutation.isPending}
                        onClick={() => setActiveMutation.mutate({ id: ann.id, isActive: true })}
                        className="gap-1.5 rounded-xl bg-background/80 text-emerald-700 dark:text-emerald-300"
                        aria-label={`استعادة الإعلان ${ann.title || ann.id}`}
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        <span>استعادة</span>
                      </Button>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget({
                          id: ann.id,
                          label: ann.title?.trim() || ann.content.slice(0, 60),
                        });
                      }}
                      className="gap-1.5 rounded-xl"
                      aria-label={`حذف نهائي للإعلان ${ann.title || ann.id}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span>حذف نهائي</span>
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <PermanentDeleteDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => {
          if (!o) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        title="تأكيد الحذف النهائي للإعلان"
        itemName={deleteTarget?.label || ""}
        impactItems={[
          "سيُحذف الإعلان نهائياً من قاعدة البيانات.",
          "لن يظهر للطلاب أو المشرفين مرة أخرى ولا يمكن استعادته.",
        ]}
        isSubmitting={hardDeleteMutation.isPending}
        errorMessage={deleteError}
        onConfirm={() => {
          if (!deleteTarget) return;
          setDeleteError(null);
          hardDeleteMutation.mutate({ id: deleteTarget.id });
        }}
      />
    </div>
  );
}
