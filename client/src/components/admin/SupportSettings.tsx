import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { supportContactSchema } from "@shared/launchPolicy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function SupportSettings() {
  const query = trpc.launch.getSupport.useQuery();
  const utils = trpc.useUtils();
  const [contact, setContact] = useState("");
  useEffect(() => { if (query.data) setContact(query.data.contact); }, [query.data]);
  const save = trpc.launch.setSupport.useMutation({
    onSuccess: async () => { await utils.launch.getSupport.invalidate(); toast.success("تم حفظ وسيلة التواصل"); },
    onError: err => toast.error(err.message),
  });
  return <form dir="rtl" className="max-w-3xl mx-auto mt-6 p-6 rounded-2xl bg-card border space-y-4" onSubmit={event => {
    event.preventDefault(); const parsed = supportContactSchema.safeParse(contact);
    if (!parsed.success) { toast.error(parsed.error.issues[0].message); return; }
    save.mutate({ contact: parsed.data });
  }}>
    <h2 className="text-xl font-bold">تواصل الطلاب مع الإدارة</h2>
    <label htmlFor="support-contact" className="block">رابط واتساب أو تلغرام أو بريد</label>
    <Input id="support-contact" dir="ltr" className="min-h-12" value={contact} onChange={e => setContact(e.target.value)} placeholder="https://wa.me/218…" maxLength={500} disabled={query.isLoading || query.isError || save.isPending} />
    <p className="text-sm text-muted-foreground break-words">استخدم wa.me مع الرقم الدولي، أو t.me مع اسم المستخدم، أو mailto: مع البريد. اترك الحقل فارغاً لإلغاء الوسيلة.</p>
    {query.isError && <button type="button" onClick={() => query.refetch()} className="min-h-12 underline">تعذّر تحميل الإعداد. إعادة المحاولة</button>}
    <Button className="min-h-12" disabled={save.isPending || query.isLoading || query.isError}>{save.isPending ? "جاري الحفظ…" : "حفظ وسيلة التواصل"}</Button>
  </form>;
}
