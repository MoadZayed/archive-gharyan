import { BRAND } from "@shared/brand";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import Logo from "@/components/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Button } from "@/components/ui/button";
import { BookOpen, LogIn, Sparkles, Timer } from "lucide-react";

interface PublicHeaderProps {
  onCatalogClick?: () => void;
}

export default function PublicHeader({ onCatalogClick }: PublicHeaderProps) {
  const [location, navigate] = useLocation();
  const { user } = useAuth();

  const handleCatalogNav = () => {
    if (onCatalogClick) {
      onCatalogClick();
      return;
    }
    if (location === "/") {
      document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    navigate("/");
    setTimeout(() => {
      document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
    }, 150);
  };

  const navItems = [
    { label: "الرئيسية", path: "/", action: () => navigate("/") },
    { label: "المقررات والفصول", path: "/#catalog", action: handleCatalogNav },
    { label: "فضاء المذاكرة", path: "/study-now", badge: "جديد", action: () => navigate("/study-now") },
    { label: "سياسة الخصوصية", path: "/privacy", action: () => navigate("/privacy") },
    { label: "تواصل معنا", path: "/contact", action: () => navigate("/contact") },
  ];

  const userHome = user
    ? user.isAdmin
      ? "/admin"
      : user.role === "professor"
      ? "/professor/dashboard"
      : "/library"
    : null;

  return (
    <header
      dir="rtl"
      className="sticky top-0 z-50 w-full border-b backdrop-blur-xl transition-colors"
      style={{
        backgroundColor: "var(--navbar-bg)",
        borderColor: "var(--border-color)",
      }}
    >
      <div className="max-w-7xl mx-auto px-4 md:px-8 h-[70px] flex items-center justify-between gap-3">
        {/* Right: Brand Logo */}
        <div className="flex items-center gap-3 min-w-0">
          <Logo className="scale-95 sm:scale-100 origin-right" />
          <span
            className="hidden 2xl:inline-flex items-center whitespace-nowrap shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold border"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--border-color)",
              color: "var(--accent-secondary)",
            }}
          >
            كلية تقنية المعلومات • غريان
          </span>
        </div>

        {/* Center: Desktop Navigation Links (taleb.tn inspired active cyan underline) */}
        <nav aria-label="التنقل الرئيسي" className="hidden lg:flex items-center gap-1.5">
          {navItems.map((item) => {
            const isActive = location === item.path;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.action}
                className="relative px-3.5 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 transition-colors hover:bg-primary/5"
                style={{
                  color: isActive ? "var(--accent-primary)" : "var(--text-secondary)",
                }}
              >
                <span>{item.label}</span>
                {item.badge && (
                  <span
                    className="px-1.5 py-0.5 rounded-full text-[10px] font-bold text-white leading-none"
                    style={{ background: "var(--button-gradient)" }}
                  >
                    {item.badge}
                  </span>
                )}
                {isActive && (
                  <span
                    className="absolute bottom-0.5 right-3 left-3 h-[2.5px] rounded-full"
                    style={{ backgroundColor: "var(--accent-tertiary)" }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Left: Theme Toggle + Auth / Study Workspace CTAs */}
        <div className="flex items-center gap-2 shrink-0">
          {location !== "/study-now" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate("/study-now")}
              className="lg:hidden rounded-xl font-bold text-xs gap-1.5 px-2.5 h-10"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-color)",
                color: "var(--accent-primary)",
              }}
              aria-label="فضاء المذاكرة"
            >
              <Timer className="w-4 h-4 shrink-0" />
              <span className="hidden xs:inline">المذاكرة</span>
            </Button>
          )}

          <ThemeToggle />

          {userHome ? (
            <Button
              type="button"
              onClick={() => navigate(userHome)}
              className="rounded-xl font-bold text-xs sm:text-sm text-white gap-1.5 px-4 h-10 sm:h-11 border-none shadow-sm"
              style={{ background: "var(--button-gradient)" }}
            >
              <BookOpen className="w-4 h-4" />
              <span>مكتبتي</span>
            </Button>
          ) : (
            <>
              {location !== "/login" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate("/login")}
                  className="rounded-xl font-bold text-xs sm:text-sm gap-1.5 px-3 sm:px-4 h-10 sm:h-11"
                  style={{
                    backgroundColor: "var(--bg-cards)",
                    borderColor: "var(--border-color)",
                    color: "var(--text-primary)",
                  }}
                >
                  <LogIn className="w-4 h-4 hidden sm:inline" />
                  <span>دخول</span>
                </Button>
              )}

              {location !== "/register" && location !== "/choose-role" && (
                <Button
                  type="button"
                  onClick={() => navigate("/choose-role")}
                  className="hidden sm:inline-flex rounded-xl font-bold text-sm text-white gap-1.5 px-4 h-11 border-none shadow-sm"
                  style={{ background: "var(--button-gradient)" }}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>ابدأ الآن</span>
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
