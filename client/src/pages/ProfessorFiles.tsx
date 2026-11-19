import { useState } from "react";
import { cn } from "@/lib/utils";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowRight, Loader2, Trash2, ExternalLink, Calendar, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function ProfessorFiles() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  useDocumentTitle("إدارة ملفاتي");

  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const { data: files, isLoading, refetch } = trpc.professor.myFiles.useQuery();

  const deleteMutation = trpc.professor.deleteMyFile.useMutation({
    onSuccess: () => {
      toast.success("تم حذف الملف بنجاح");
      setDeleteId(null);
      refetch();
    },
    onError: (err) => toast.error(err.message || "حدث خطأ أثناء الحذف")
  });

  const handleDelete = () => {
    if (deleteId) {
      deleteMutation.mutate({ fileId: deleteId });
    }
  };

  const filteredFiles = files?.filter(f => 
    f.fileName.toLowerCase().includes(search.toLowerCase()) || 
    f.subject.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen p-4 md:p-8 relative" style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }} dir="rtl">
      <div className="fixed top-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full blur-[120px] pointer-events-none opacity-20" style={{ backgroundColor: 'var(--accent-primary)' }} />
      
      <div className="absolute left-4 md:left-8 top-4 md:top-8 z-50 flex gap-2">
        <ThemeToggle />
        <Button 
          variant="outline" 
          size="icon"
          onClick={() => navigate("/professor/dashboard")} 
          className="rounded-2xl w-12 h-12 bg-[var(--glass-white)] border-[var(--border-pink)]"
        >
          <ArrowRight size={20} />
        </Button>
      </div>

      <div className="container max-w-5xl mx-auto pt-16 relative z-10">
        <div className="text-center mb-8">
          <h1 className="text-3xl md:text-4xl font-black mb-2">إدارة ملفاتي 📂</h1>
          <p className="text-[var(--text-muted)] font-bold">تصفح الملفات التي قمت برفعها وتأكد من حالتها</p>
        </div>

        <div className="mb-6 relative max-w-md mx-auto">
          <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] w-5 h-5" />
          <Input 
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="ابحث باسم الملف أو المادة..."
            className="pl-4 pr-12 h-14 rounded-2xl bg-[var(--glass-white)] border-[var(--border-pink)] text-lg font-bold shadow-lg"
          />
        </div>

        {isLoading ? (
          <div className="flex justify-center p-12">
            <Loader2 className="animate-spin text-primary w-12 h-12" />
          </div>
        ) : filteredFiles?.length === 0 ? (
          <Card className="p-12 text-center rounded-3xl bg-[var(--bg-cards)] border-[var(--border-pink)]">
            <p className="text-xl font-bold text-[var(--text-muted)]">لا توجد ملفات لعرضها</p>
            {search && <p className="text-sm mt-2 text-[var(--text-muted)]">حاول تغيير كلمات البحث</p>}
          </Card>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {filteredFiles?.map(f => (
              <Card key={f.id} className="p-6 rounded-[2rem] bg-[var(--bg-cards)] border-[var(--border-pink)] hover:border-primary transition-all shadow-md group">
                <div className="flex justify-between items-start mb-4">
                  <div className="overflow-hidden">
                    <h3 className="font-black text-xl truncate mb-1" dir="ltr" title={f.fileName}>{f.fileName}</h3>
                    <p className="font-bold text-[var(--text-muted)] text-sm">{f.subject}</p>
                  </div>
                  <Badge variant="outline" className={cn(
                    "font-bold shrink-0 ml-2 rounded-full px-3 py-1 border",
                    f.status === 'approved' ? "bg-green-500/10 text-green-500 border-green-500/20" :
                    f.status === 'pending' ? "bg-amber-500/10 text-amber-500 border-amber-500/20" :
                    "bg-red-500/10 text-red-500 border-red-500/20"
                  )}>
                    {f.status === 'approved' ? 'مقبول' : f.status === 'pending' ? 'قيد المراجعة' : 'مرفوض'}
                  </Badge>
                </div>
                
                <div className="flex flex-wrap gap-2 mb-6 text-[var(--text-muted)] text-xs font-bold">
                  <span className="flex items-center gap-1 bg-[var(--glass-white)] px-2 py-1 rounded-md border border-[var(--border-pink)]">
                    <Calendar size={14} />
                    {new Date(f.createdAt).toLocaleDateString('en-GB')}
                  </span>
                  {f.lectureNumber && (
                    <span className="bg-[var(--glass-white)] px-2 py-1 rounded-md border border-[var(--border-pink)]">
                      محاضرة {f.lectureNumber}
                    </span>
                  )}
                </div>

                <div className="flex gap-3">
                  <Button 
                    className="flex-1 bg-primary/10 hover:bg-primary/20 text-primary border-none rounded-xl font-bold"
                    onClick={() => window.open(f.fileUrl, '_blank')}
                  >
                    <ExternalLink size={18} className="mr-2" />
                    عرض
                  </Button>
                  <Button 
                    variant="outline" 
                    className="flex-none text-red-500 hover:text-red-600 hover:bg-red-500/10 border-red-500/20 rounded-xl"
                    onClick={() => setDeleteId(f.id)}
                  >
                    <Trash2 size={18} />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}

        <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
          <DialogContent className="rounded-[2.5rem] bg-[var(--bg-cards)] border-[var(--border-pink)] p-8">
            <DialogHeader>
              <DialogTitle className="text-2xl font-black text-red-500 mb-2">تأكيد الحذف</DialogTitle>
              <DialogDescription className="text-lg font-bold text-[var(--text-primary)]">
                هل أنت متأكد أنك تريد حذف هذا الملف؟ لا يمكن التراجع عن هذا الإجراء وسيتم حذفه من المنصة نهائياً.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="mt-8 flex gap-4 sm:justify-start">
              <Button 
                variant="destructive" 
                className="rounded-xl font-black min-h-[50px] flex-1"
                onClick={handleDelete}
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? <Loader2 className="animate-spin" /> : "نعم، احذف الملف"}
              </Button>
              <Button 
                variant="outline" 
                onClick={() => setDeleteId(null)}
                className="rounded-xl font-bold min-h-[50px] flex-1 border-[var(--border-pink)]"
              >
                إلغاء
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
