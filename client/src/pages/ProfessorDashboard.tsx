import { useQuery } from "@tanstack/react-query";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UploadIcon, FileIcon, Loader2, LogOut } from "lucide-react";
import MobileBottomNav from "@/components/MobileBottomNav";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { toast } from "sonner";

export default function ProfessorDashboard() {
  const { user, logout } = useAuth();
  const [, navigate] = useLocation();
  useDocumentTitle("لوحة تحكم الأستاذ");

  const { data: stats, isLoading } = trpc.professor.getStats.useQuery();

  const handleLogout = async () => {
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      toast.error("حدث خطأ أثناء تسجيل الخروج");
    }
  };

  return (
    <div className="min-h-screen pb-24 md:pb-0 relative overflow-hidden" style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }} dir="rtl">
      {/* Background gradients */}
      <div className="fixed top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full blur-[120px] pointer-events-none opacity-20" style={{ backgroundColor: 'var(--accent-primary)' }} />
      <div className="fixed bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full blur-[120px] pointer-events-none opacity-20" style={{ backgroundColor: 'var(--accent-secondary)' }} />
      
      <div className="absolute left-4 md:left-8 top-4 md:top-8 z-50 flex gap-2">
        <ThemeToggle />
        <Button 
          variant="outline" 
          onClick={handleLogout}
          className="bg-[var(--glass-white)] border-[var(--border-pink)] text-red-500 hover:bg-red-500/10 hover:text-red-600 rounded-xl font-bold gap-2"
        >
          <LogOut className="w-4 h-4" />
          خروج
        </Button>
      </div>

      <div className="container max-w-5xl mx-auto px-4 py-12 md:py-20 relative z-10">
        <div className="text-center mb-12">
          <h1 className="text-4xl md:text-5xl font-black mb-4">مرحباً د. {user?.professorName || user?.fullName}</h1>
          <p className="text-[var(--text-muted)] text-lg md:text-xl font-bold">لوحة التحكم الخاصة بك</p>
        </div>

        {isLoading ? (
          <div className="flex justify-center p-12">
            <Loader2 className="animate-spin text-primary w-12 h-12" />
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 mb-12">
            <Card className="bg-[var(--bg-cards)] border-[var(--border-pink)] text-center p-6 rounded-3xl shadow-xl">
              <p className="text-[var(--text-muted)] font-bold mb-2">إجمالي الملفات</p>
              <p className="text-4xl font-black text-primary">{stats?.total || 0}</p>
            </Card>
            <Card className="bg-[var(--bg-cards)] border-[var(--border-pink)] text-center p-6 rounded-3xl shadow-xl">
              <p className="text-[var(--text-muted)] font-bold mb-2">تمت الموافقة</p>
              <p className="text-4xl font-black text-green-500">{stats?.approved || 0}</p>
            </Card>
            <Card className="bg-[var(--bg-cards)] border-[var(--border-pink)] text-center p-6 rounded-3xl shadow-xl">
              <p className="text-[var(--text-muted)] font-bold mb-2">قيد المراجعة</p>
              <p className="text-4xl font-black text-amber-500">{stats?.pending || 0}</p>
            </Card>
            <Card className="bg-[var(--bg-cards)] border-[var(--border-pink)] text-center p-6 rounded-3xl shadow-xl">
              <p className="text-[var(--text-muted)] font-bold mb-2">مرفوضة</p>
              <p className="text-4xl font-black text-red-500">{stats?.rejected || 0}</p>
            </Card>
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-6 md:gap-8">
          <Card 
            className="group cursor-pointer bg-[var(--bg-cards)] border border-[var(--border-pink)] hover:border-primary transition-all p-8 md:p-12 rounded-[2.5rem] text-center flex flex-col items-center shadow-xl hover:shadow-2xl hover:-translate-y-2"
            onClick={() => navigate("/professor/upload")}
          >
            <div className="w-20 h-20 rounded-full flex items-center justify-center shadow-lg mb-6 transition-transform group-hover:scale-110" style={{ background: 'var(--button-gradient)', color: 'white' }}>
              <UploadIcon size={36} />
            </div>
            <h2 className="text-2xl font-black mb-3">رفع ملف جديد</h2>
            <p className="text-[var(--text-muted)] font-bold">ارفع محاضراتك، أسئلة الامتحانات، أو ملخصاتك ليتمكن الطلاب من تحميلها.</p>
          </Card>

          <Card 
            className="group cursor-pointer bg-[var(--bg-cards)] border border-[var(--border-pink)] hover:border-primary transition-all p-8 md:p-12 rounded-[2.5rem] text-center flex flex-col items-center shadow-xl hover:shadow-2xl hover:-translate-y-2"
            onClick={() => navigate("/professor/files")}
          >
            <div className="w-20 h-20 rounded-full flex items-center justify-center shadow-lg mb-6 transition-transform group-hover:scale-110" style={{ background: 'var(--button-gradient)', color: 'white' }}>
              <FileIcon size={36} />
            </div>
            <h2 className="text-2xl font-black mb-3">إدارة ملفاتي</h2>
            <p className="text-[var(--text-muted)] font-bold">تصفح الملفات التي قمت برفعها، تحقق من حالة الموافقة، وقم بحذفها إن لزم الأمر.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
