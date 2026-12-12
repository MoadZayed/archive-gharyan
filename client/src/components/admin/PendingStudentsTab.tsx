import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export default function PendingStudentsTab({ focusedStudentId, allowBulk = false }: { focusedStudentId?: number; allowBulk?: boolean }) {
  const utils = trpc.useUtils();
  const query = trpc.admin.getPendingStudents.useQuery();
  const [search, setSearch] = useState("");
  const [age, setAge] = useState("all");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [decision, setDecision] = useState<{ ids: number[]; action: "approve" | "reject" } | null>(null);
  const [reason, setReason] = useState("");
  const [summary, setSummary] = useState("");
  const bulk = trpc.launch.reviewStudents.useMutation({ retry: false });
  const approve = trpc.admin.approveStudent.useMutation();
  const reject = trpc.admin.rejectStudent.useMutation();
  const busy = bulk.isPending || approve.isPending || reject.isPending;
  const students = query.data ?? [];
  const needle = search.trim().toLocaleLowerCase();
  const filtered = students.filter(student =>
    (!needle || student.fullName.toLocaleLowerCase().includes(needle) || student.studentID?.includes(needle)) &&
    (age === "all" || Date.now() - new Date(student.createdAt).getTime() <= Number(age) * 86400000));
  const lastPage = Math.max(0, Math.ceil(filtered.length / 50) - 1);
  const currentPage = Math.min(page, lastPage);
  const visible = filtered.slice(currentPage * 50, currentPage * 50 + 50);
  const choose = (id: number, checked: boolean) => setSelected(previous =>
    checked ? [...new Set([...previous, id])].slice(0, 600) : previous.filter(value => value !== id));
  const confirm = async () => {
    if (!decision || busy) return;
    if (decision.action === "reject" && reason.trim().length < 3) { toast.error("اكتب سبب الرفض، ثلاثة أحرف على الأقل"); return; }
    try {
      if (allowBulk) {
        const result = await bulk.mutateAsync({ ...decision, reason: decision.action === "reject" ? reason.trim() : undefined });
        setSummary(`تمت معالجة ${result.changedIds.length} طلب. ${result.skipped} طلب سبق معالجته أو لم يعد متاحاً.`);
      } else {
        if (decision.action === "approve") await approve.mutateAsync({ userId: decision.ids[0] });
        else await reject.mutateAsync({ userId: decision.ids[0], reason: reason.trim() });
        setSummary("تمت معالجة الطلب.");
      }
      setSelected(previous => previous.filter(id => !decision.ids.includes(id)));
      setDecision(null); setReason("");
      await utils.admin.invalidate();
    } catch (error) { toast.error(error instanceof Error ? error.message : "تعذّرت المعالجة. أعد المحاولة."); }
  };
  if (query.isLoading) return <p role="status" className="p-6">جاري تحميل طلبات التسجيل…</p>;
  if (query.isError) return <div role="alert"><p>تعذّر تحميل طلبات التسجيل.</p><Button onClick={() => query.refetch()}>إعادة المحاولة</Button></div>;
  return <section className="space-y-4" dir="rtl" aria-label="طلبات تسجيل الطلاب">
    <h2 className="text-xl font-bold">طلبات التسجيل المعلّقة ({students.length})</h2>
    <div className="flex flex-col sm:flex-row gap-3">
      <Input aria-label="البحث باسم الطالب أو رقم القيد" placeholder="ابحث بالاسم أو رقم القيد" value={search} onChange={e => { setSearch(e.target.value); setPage(0); setSelected([]); }} className="min-h-12" />
      <select aria-label="تصفية حسب تاريخ التسجيل" value={age} onChange={e => { setAge(e.target.value); setPage(0); setSelected([]); }} className="min-h-12 rounded-xl border bg-background text-foreground px-3">
        <option value="all">كل التواريخ</option><option value="1">آخر 24 ساعة</option><option value="7">آخر أسبوع</option>
      </select>
    </div>
    {allowBulk && <div className="flex flex-wrap items-center gap-3 rounded-xl border p-3 bg-card">
      <label className="min-h-12 flex items-center gap-2"><input type="checkbox" disabled={busy || !visible.length}
        checked={visible.length > 0 && visible.every(s => selected.includes(s.id))}
        onChange={e => setSelected(previous => e.target.checked ? [...new Set([...previous, ...visible.map(s => s.id)])].slice(0, 600) : previous.filter(id => !visible.some(s => s.id === id)))} /> تحديد الصفحة</label>
      <Button variant="outline" className="min-h-12" disabled={busy || !filtered.length} onClick={() => setSelected(filtered.slice(0, 600).map(s => s.id))}>تحديد النتائج (حتى 600)</Button>
      <Button variant="outline" className="min-h-12" disabled={busy || !selected.length} onClick={() => setSelected([])}>إلغاء التحديد</Button>
      <span aria-live="polite">المحدد {selected.length}</span>
      <Button className="min-h-12" disabled={busy || !selected.length} onClick={() => setDecision({ ids: selected, action: "approve" })}>اعتماد المحدد</Button>
      <Button variant="destructive" className="min-h-12" disabled={busy || !selected.length} onClick={() => { setReason(""); setDecision({ ids: selected, action: "reject" }); }}>رفض المحدد</Button>
    </div>}
    {summary && <p role="status" className="rounded-xl border p-3">{summary}</p>}
    {!visible.length && <p className="p-6 text-muted-foreground">لا توجد طلبات مطابقة.</p>}
    {visible.map(student => <Card key={student.id} className={`p-4 flex flex-col sm:flex-row gap-4 sm:items-center ${focusedStudentId === student.id ? "ring-2 ring-primary" : ""}`}>
      {allowBulk && <label className="flex min-h-12 items-center gap-2 shrink-0"><input type="checkbox" checked={selected.includes(student.id)}
        disabled={busy || (!selected.includes(student.id) && selected.length >= 600)}
        onChange={e => choose(student.id, e.target.checked)} aria-label={`تحديد ${student.fullName}`} /><span className="sm:sr-only">تحديد الطالب</span></label>}
      <div className="flex-1 min-w-0"><h3 className="font-bold break-words">{student.fullName}</h3>
        <p className="text-sm text-muted-foreground">{student.studentID && `رقم القيد: ${student.studentID} · `}{new Date(student.createdAt).toLocaleDateString("ar-LY")}</p></div>
      <div className="flex gap-2"><Button className="min-h-12 flex-1" disabled={busy} onClick={() => setDecision({ ids: [student.id], action: "approve" })}>قبول</Button>
        <Button variant="destructive" className="min-h-12 flex-1" disabled={busy} onClick={() => { setReason(""); setDecision({ ids: [student.id], action: "reject" }); }}>رفض</Button></div>
    </Card>)}
    {filtered.length > 50 && <nav aria-label="صفحات الطلبات" className="flex items-center justify-between gap-2">
      <Button variant="outline" className="min-h-12" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>السابق</Button>
      <span>{currentPage + 1} / {lastPage + 1}</span>
      <Button variant="outline" className="min-h-12" disabled={currentPage >= lastPage} onClick={() => setPage(currentPage + 1)}>التالي</Button>
    </nav>}
    <Dialog open={Boolean(decision)} onOpenChange={open => { if (!open && !busy) setDecision(null); }}>
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader><DialogTitle>{decision?.action === "reject" ? "رفض" : "اعتماد"} {decision?.ids.length} طلب تسجيل</DialogTitle></DialogHeader>
        <p className="text-sm">{decision?.action === "reject" ? "سيُرفض تسجيل الطلاب المحددين ويُحرّر رقم القيد والبريد لإعادة التسجيل." : "سيتمكن الطلاب المحددون من الرفع والتفاعل بعد الاعتماد."}</p>
        {decision?.action === "reject" && <div><label htmlFor="rejection-reason">سبب الرفض</label><Textarea id="rejection-reason" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} disabled={busy} /></div>}
        <DialogFooter className="gap-2"><Button variant="outline" className="min-h-12" disabled={busy} onClick={() => setDecision(null)}>إلغاء</Button>
          <Button variant={decision?.action === "reject" ? "destructive" : "default"} className="min-h-12" disabled={busy || (decision?.action === "reject" && reason.trim().length < 3)} onClick={confirm}>{busy ? "جاري المعالجة…" : "تأكيد"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}
