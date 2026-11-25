import { useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import Logo from "@/components/Logo";
import {
  Trophy,
  User as UserIcon,
  ShieldCheck,
  LogOut,
  Upload,
  BookOpen,
  Star,
  Menu,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { trpc } from "@/lib/trpc";
import { formatArabicError } from "@/lib/utils";

export default function Navbar() {
  const { user, logout, login } = useAuth();
  const [location, navigate] = useLocation();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const switchProfileMutation = trpc.auth.switchProfile.useMutation({
    onSuccess: async (data) => {
      await login(data.token);
      toast.success(`تم التبديل إلى حساب ${data.role === "moderator" ? "المشرف" : "الطالب"} بنجاح`);
      window.location.reload();
    },
    onError: (err) => {
      toast.error(formatArabicError(err, "تعذّر تبديل الدور حالياً"));
    },
  });

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      toast.error(formatArabicError(error, "تعذّر تسجيل الخروج، حاول مرة أخرى"));
    } finally {
      setIsLoggingOut(false);
    }
  };

  if (!user) return null;

  const isVerified = user.verificationStatus === "VERIFIED" || user.isAdmin;

  return (
    <header
      className="gita-nav fixed top-0 left-0 right-0 z-50 flex flex-col w-full"
      style={{
        backgroundColor: "rgba(26,10,15,0.88)",
        backdropFilter: "blur(20px)",
        paddingTop: "var(--safe-top)",
      }}
      dir="rtl"
    >
      <div className="h-[68px] flex items-center justify-between px-4 lg:px-8 w-full">
        <div className="flex items-center">
          <Logo className="scale-90 lg:scale-100 origin-right" />
        </div>

        <nav className="hidden lg:flex items-center gap-6">
          {[
            { path: "/files", label: "الأرشيف الرئيسي" },
            { path: "/leaderboard", label: "لوحة الصدارة" },
            { path: "/my-subjects", label: "موادي" },
          ].map((link) => (
            <button
              key={link.path}
              type="button"
              onClick={() => navigate(link.path)}
              className="min-h-12 min-w-12 px-3 inline-flex items-center text-base font-bold transition-opacity duration-150 relative group"
              style={{ color: location === link.path ? "var(--accent-primary)" : "var(--text-secondary)" }}
            >
              {link.label}
              <span
                className={`absolute bottom-1 left-2 right-2 h-[2px] transition-opacity duration-150 ${
                  location === link.path ? "bg-[var(--accent-primary)] opacity-100" : "opacity-0 group-hover:opacity-40 bg-[var(--text-muted)]"
                }`}
              />
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2.5 lg:gap-4">
          <ThemeToggle />

          {isVerified ? (
            <Button
              onClick={() => navigate("/upload")}
              className="hidden md:inline-flex h-12 px-6 rounded-full font-bold text-base items-center gap-2 border-none shadow-md"
              style={{ background: "var(--button-gradient)", color: "white" }}
            >
              <Upload size={18} />
              رفع ملف
            </Button>
          ) : (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="hidden md:inline-block">
                    <Button
                      disabled
                      className="h-12 px-6 rounded-full font-bold text-base items-center gap-2 opacity-50 bg-[#3d1530] text-white"
                    >
                      <Upload size={18} />
                      رفع ملف
                    </Button>
                  </div>
                </TooltipTrigger>
                <TooltipContent className="bg-yellow-500 text-white font-bold text-xs border-none">
                  في انتظار الاعتماد
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}

          <div
            className="hidden sm:flex items-center gap-1.5 h-12 px-4 rounded-full border shadow-sm"
            style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)" }}
          >
            <Star size={16} className="text-yellow-500 fill-yellow-500" />
            <span className="text-base font-bold" style={{ color: "var(--text-primary)" }}>
              {user.petals || 0}
            </span>
          </div>

          <Sheet>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label="فتح القائمة الجانبية"
                className="size-12 min-h-12 min-w-12 rounded-full flex items-center justify-center transition-[transform,opacity] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 border shadow-sm"
                style={{
                  backgroundColor: "var(--glass-white)",
                  color: "var(--text-primary)",
                  borderColor: "var(--border-pink)",
                }}
              >
                <Menu className="lg:hidden" size={20} />
                <UserIcon className="hidden lg:block" size={20} />
              </button>
            </SheetTrigger>
            <SheetContent
              side="left"
              className="w-[310px] sm:w-[380px] border-r shadow-2xl z-[100] p-6"
              style={{
                backgroundColor: "rgba(26,10,15,0.96)",
                backdropFilter: "blur(24px)",
                borderColor: "var(--border-pink)",
              }}
              dir="rtl"
            >
              <SheetHeader className="mb-4 text-right p-0 pt-2">
                <SheetTitle className="text-2xl font-black" style={{ color: "var(--text-primary)" }}>
                  القائمة الجانبية
                </SheetTitle>
              </SheetHeader>

              <div className="flex flex-col gap-3 h-full">
                <div
                  className="p-4 rounded-3xl border mb-2"
                  style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--glass-white)" }}
                >
                  <div className="flex items-center gap-4 mb-3">
                    <div
                      className="size-12 rounded-2xl flex items-center justify-center shadow-lg shrink-0"
                      style={{ background: "var(--button-gradient)", color: "white" }}
                    >
                      <UserIcon size={22} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-black text-lg truncate" style={{ color: "var(--text-primary)" }}>
                        {user.fullName}
                      </p>
                      <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                        {user.studentID}
                      </p>
                    </div>
                  </div>
                  <div
                    className="flex items-center justify-between px-4 py-2.5 rounded-2xl border"
                    style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)" }}
                  >
                    <div className="flex items-center gap-2">
                      <Star size={14} className="text-yellow-500 fill-yellow-500" />
                      <span className="text-xs font-black" style={{ color: "var(--text-secondary)" }}>
                        رصيدك الحالي:
                      </span>
                    </div>
                    <span className="text-sm font-black" style={{ color: "var(--text-primary)" }}>
                      {user.petals || 0} نجمة
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Button
                    onClick={() => navigate("/files")}
                    variant="ghost"
                    className="w-full h-12 justify-start rounded-2xl font-bold text-base gap-3 px-4 hover:bg-white/10 lg:hidden"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <BookOpen size={20} className="text-emerald-500" />
                    الأرشيف الرئيسي
                  </Button>
                  <Button
                    onClick={() => navigate("/leaderboard")}
                    variant="ghost"
                    className="w-full h-12 justify-start rounded-2xl font-bold text-base gap-3 px-4 hover:bg-white/10"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <Trophy size={20} className="text-yellow-500" />
                    لوحة الصدارة
                  </Button>
                  <Button
                    onClick={() => navigate("/my-subjects")}
                    variant="ghost"
                    className="w-full h-12 justify-start rounded-2xl font-bold text-base gap-3 px-4 hover:bg-white/10"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <BookOpen size={20} className="text-blue-500" />
                    موادي الدراسية
                  </Button>
                  <Button
                    onClick={() => navigate("/profile")}
                    variant="ghost"
                    className="w-full h-12 justify-start rounded-2xl font-bold text-base gap-3 px-4 hover:bg-white/10"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <UserIcon size={20} className="text-indigo-500" />
                    ملفي الشخصي
                  </Button>

                  {user.isAdmin && (
                    <Button
                      onClick={() => navigate("/admin")}
                      className="w-full h-12 justify-start rounded-2xl font-bold text-base gap-3 px-4 bg-violet-600/20 text-violet-400 hover:bg-violet-600/30"
                    >
                      <ShieldCheck size={20} />
                      لوحة الإدارة
                    </Button>
                  )}

                  {user.role === "moderator" && (
                    <Button
                      onClick={() => navigate("/moderator/panel")}
                      className="w-full h-12 justify-start rounded-2xl font-bold text-base gap-3 px-4 bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30"
                    >
                      <ShieldCheck size={20} />
                      لوحة الإشراف
                    </Button>
                  )}

                  {(user.isModerator || user.isAdmin) && (
                    <Button
                      onClick={() =>
                        switchProfileMutation.mutate({
                          targetProfile: user.role === "moderator" ? "student" : "moderator",
                        })
                      }
                      disabled={switchProfileMutation.isPending}
                      className="w-full h-12 justify-start rounded-2xl font-bold text-base gap-3 px-4 bg-pink-600/20 text-pink-400 hover:bg-pink-600/30"
                    >
                      {switchProfileMutation.isPending ? <Loader2 className="animate-spin" size={20} /> : <UserIcon size={20} />}
                      {user.role === "moderator" ? "العودة لحساب الطالب" : "التبديل لحساب المشرف"}
                    </Button>
                  )}
                </div>

                <div className="mt-auto pb-4">
                  <Button
                    onClick={handleLogout}
                    disabled={isLoggingOut}
                    variant="destructive"
                    className="w-full h-12 rounded-2xl font-bold text-base gap-3 shadow-lg shadow-red-500/20"
                  >
                    {isLoggingOut ? <Loader2 className="animate-spin" size={20} /> : <LogOut size={20} />}
                    تسجيل الخروج
                  </Button>
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
