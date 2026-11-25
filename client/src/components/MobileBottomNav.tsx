import { useLocation } from "wouter";
import { Folder, User, Star, FileText } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";

export default function MobileBottomNav() {
  const [location, navigate] = useLocation();
  const { user } = useAuth();

  if (!user || ["/", "/login", "/register", "/onboarding"].includes(location)) return null;

  const navItems = [
    { icon: Folder, label: "الأرشيف", path: "/files" },
    { icon: User, label: "مساهماتي", path: "/profile" },
    { icon: Star, label: "المفضلة", path: "/files?tab=favorites" },
    { icon: FileText, label: "موادي", path: "/courses" },
  ];

  return (
    <nav
      aria-label="التنقل السفلي"
      className="md:hidden fixed bottom-0 left-0 right-0 w-full flex justify-around items-center backdrop-blur-xl bg-[#0d0d0f]/90 z-[90] px-2 pt-1.5 border-t border-white/10"
      style={{
        height: "var(--mobile-nav-height)",
        paddingBottom: "var(--safe-bottom)",
      }}
      dir="rtl"
    >
      {navItems.map((item) => {
        const isActive = location === item.path;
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
              style={{ color: isActive ? "var(--accent-primary)" : "#9ca3af" }}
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
