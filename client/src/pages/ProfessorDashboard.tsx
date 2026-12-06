import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "wouter";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  UploadIcon,
  FileIcon,
  Loader2,
  LogOut,
  Eye,
  Download,
  Users,
  BookOpen,
} from "lucide-react";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { toast } from "sonner";

export default function ProfessorDashboard() {
  const { user, logout } = useAuth();
  const [, navigate] = useLocation();
  useDocumentTitle("لوحة تحكم الأستاذ");

  const { data: stats, isLoading } = trpc.professor.getStats.useQuery();
  const { data: profMe } = trpc.professor.me.useQuery();

  const assignedSubjects =
    profMe?.professorSubjects ?? user?.professorSubjects ?? [];
  const displayDoctorName =
    profMe?.professorName || user?.professorName || user?.fullName || "";

  const handleLogout = async () => {
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch {
      toast.error("حدث خطأ أثناء تسجيل الخروج");
    }
  };

  return (
    <div
      className="min-h-screen pb-24 md:pb-12 relative overflow-hidden"
      style={{
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
      }}
      dir="rtl"
    >
      <div
        className="fixed top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full blur-[120px] pointer-events-none opacity-20"
        style={{ backgroundColor: "var(--accent-primary)" }}
      />
      <div
        className="fixed bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full blur-[120px] pointer-events-none opacity-20"
        style={{ backgroundColor: "var(--accent-secondary)" }}
      />

      <div className="absolute left-4 md:left-8 top-4 md:top-8 z-50 flex gap-2">
        <ThemeToggle />
        <Button
          variant="outline"
          onClick={handleLogout}
          className="border text-red-500 hover:bg-red-500/10 hover:text-red-600 rounded-xl font-bold gap-2"
          style={{
            backgroundColor: "var(--glass-white)",
            borderColor: "var(--border-pink)",
          }}
        >
          <LogOut className="w-4 h-4" />
          خروج
        </Button>
      </div>

      <div className="container max-w-5xl mx-auto px-4 py-12 md:py-20 relative z-10">
        <div className="text-center mb-10">
          <h1 className="text-3xl md:text-5xl font-black mb-3">
            مرحباً د. {displayDoctorName}
          </h1>
          <p
            className="text-base md:text-lg font-bold"
            style={{ color: "var(--text-muted)" }}
          >
            بوابة النشر الأكاديمي وإحصاءات الوصول المجمَّعة
          </p>

          {assignedSubjects.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 mt-5">
              {assignedSubjects.map((sub: string) => (
                <span
                  key={sub}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black border"
                  style={{
                    backgroundColor: "var(--bg-cards)",
                    borderColor: "var(--border-pink)",
                    color: "var(--accent-primary)",
                  }}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  {sub}
                </span>
              ))}
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="flex justify-center p-12">
            <Loader2
              className="animate-spin w-12 h-12"
              style={{ color: "var(--accent-primary)" }}
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 mb-12">
            <Card
              className="border text-center p-6 rounded-3xl shadow-xl"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-pink)",
              }}
            >
              <div className="flex items-center justify-center gap-1.5 mb-2">
                <FileIcon
                  className="w-4 h-4"
                  style={{ color: "var(--accent-primary)" }}
                />
                <p
                  className="font-bold text-sm"
                  style={{ color: "var(--text-muted)" }}
                >
                  المنشورات النشطة
                </p>
              </div>
              <p
                className="text-3xl md:text-4xl font-black"
                style={{ color: "var(--accent-primary)" }}
              >
                {stats?.total ?? 0}
              </p>
            </Card>

            <Card
              className="border text-center p-6 rounded-3xl shadow-xl"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-pink)",
              }}
            >
              <div className="flex items-center justify-center gap-1.5 mb-2">
                <Eye
                  className="w-4 h-4"
                  style={{ color: "var(--accent-primary)" }}
                />
                <p
                  className="font-bold text-sm"
                  style={{ color: "var(--text-muted)" }}
                >
                  إجمالي المشاهدات
                </p>
              </div>
              <p className="text-3xl md:text-4xl font-black">
                {stats?.totalViews ?? 0}
              </p>
            </Card>

            <Card
              className="border text-center p-6 rounded-3xl shadow-xl"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-pink)",
              }}
            >
              <div className="flex items-center justify-center gap-1.5 mb-2">
                <Download
                  className="w-4 h-4"
                  style={{ color: "var(--accent-primary)" }}
                />
                <p
                  className="font-bold text-sm"
                  style={{ color: "var(--text-muted)" }}
                >
                  إجمالي التحميلات
                </p>
              </div>
              <p className="text-3xl md:text-4xl font-black">
                {stats?.totalDownloads ?? 0}
              </p>
            </Card>

            <Card
              className="border text-center p-6 rounded-3xl shadow-xl"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-pink)",
              }}
            >
              <div className="flex items-center justify-center gap-1.5 mb-2">
                <Users
                  className="w-4 h-4"
                  style={{ color: "var(--accent-primary)" }}
                />
                <p
                  className="font-bold text-sm"
                  style={{ color: "var(--text-muted)" }}
                >
                  الطلاب المستفيدون
                </p>
              </div>
              <p className="text-3xl md:text-4xl font-black">
                {stats?.totalUniqueStudents ?? 0}
              </p>
            </Card>
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-6 md:gap-8">
          <Card
            className="group cursor-pointer border hover:border-primary transition-all p-8 md:p-12 rounded-[2.5rem] text-center flex flex-col items-center shadow-xl hover:shadow-2xl hover:-translate-y-1"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-pink)",
            }}
            onClick={() => navigate("/professor/upload")}
          >
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center shadow-lg mb-6 transition-transform group-hover:scale-110 text-white"
              style={{ background: "var(--button-gradient)" }}
            >
              <UploadIcon size={36} />
            </div>
            <h2 className="text-2xl font-black mb-3">
              نشر ملف أو محاضرة مرئية
            </h2>
            <p
              className="font-bold leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              ارفع شيتات المادة، المنهج، الامتحانات السابقة، أو انشر محاضرات
              يوتيوب مباشرة لطلابك مع رسالة توجيهية مرفقة.
            </p>
          </Card>

          <Card
            className="group cursor-pointer border hover:border-primary transition-all p-8 md:p-12 rounded-[2.5rem] text-center flex flex-col items-center shadow-xl hover:shadow-2xl hover:-translate-y-1"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-pink)",
            }}
            onClick={() => navigate("/professor/files")}
          >
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center shadow-lg mb-6 transition-transform group-hover:scale-110 text-white"
              style={{ background: "var(--button-gradient)" }}
            >
              <FileIcon size={36} />
            </div>
            <h2 className="text-2xl font-black mb-3">
              إدارة منشوراتي وإحصاءاتها
            </h2>
            <p
              className="font-bold leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              راجع أعداد المشاهدات والتحميلات والطلاب المستفيدين لكل منشور، وعدّل
              رسائلك التوجيهية أو أخفِ الملفات عند الحاجة.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
