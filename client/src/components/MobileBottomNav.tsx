import { useLocation } from "wouter";
import { Folder, User, Star, Search, GraduationCap, Upload, Library as LibraryIcon, Timer } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";

const HIDDEN_ROUTES = new Set([
  "/",
  "/login",
  "/choose-role",
  "/admin-login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/change-password",
  "/onboarding",
  "/professor/onboarding",
  "/privacy",
  "/terms",
  "/contact",
  "/takedown",
]);

export default function MobileBottomNav() {
  const [location, navigate] = useLocation();
  const { user } = useAuth();

  if (
    !user ||
    user.isAdmin ||
    user.role === "moderator" ||
    HIDDEN_ROUTES.has(location) ||
    location.startsWith("/admin") ||
    location.startsWith("/moderator")
  ) {
    return null;
  }

  if (user.role === "professor" && !user.professorOnboardingCompleted) {
    return null;
  }

  const navItems =
    user.role === "professor"
      ? [
          { icon: GraduationCap, label: "الرئيسية", path: "/professor/dashboard" },
          { icon: Upload, label: "نشر محتوى", path: "/professor/upload" },
          { icon: Folder, label: "منشوراتي", path: "/professor/files" },
        ]
      : [
          { icon: LibraryIcon, label: "مكتبتي", path: "/library" },
          { icon: Search, label: "البحث", path: "/files" },
          { icon: Timer, label: "مذاكرة", path: "/study-now" },
          { icon: Star, label: "المفضلة", path: "/files?tab=favorites" },
          { icon: User, label: "ملفي", path: "/profile" },
        ];

  return (
    <nav
      aria-label="التنقل السفلي"
      className="md:hidden fixed bottom-0 left-0 right-0 w-full flex justify-around items-center backdrop-blur-xl z-[90] px-2 pt-1.5 border-t"
      style={{
        height: "var(--mobile-nav-height)",
        paddingBottom: "var(--safe-bottom)",
        backgroundColor: "var(--bg-cards)",
        borderColor: "var(--border-pink)",
      }}
      dir="rtl"
    >
      {navItems.map((item) => {
        const isActive =
          location === item.path ||
          (item.path === "/library" && location.startsWith("/subject/"));
        const Icon = item.icon;

        return (
          <button
            key={item.path}
            type="button"
            onClick={() => navigate(item.path)}
            className="flex flex-col items-center justify-center gap-1 px-2 relative min-h-12 min-w-12 w-16 rounded-xl transition-[transform,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
          >
            <Icon
              size={24}
              style={{ color: isActive ? "var(--accent-primary)" : "var(--text-muted)" }}
            />
            <span
              className="text-xs font-bold tracking-tight"
              style={{ color: isActive ? "var(--accent-primary)" : "var(--text-muted)" }}
            >
              {item.label}
            </span>
            {isActive && (
              <span
                className="absolute top-0.5 w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--accent-primary)" }}
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}
