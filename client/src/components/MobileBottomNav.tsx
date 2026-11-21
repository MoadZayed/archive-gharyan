import { useLocation } from "wouter";
import { Folder, User, Star, FileText } from "lucide-react";
import { motion } from "framer-motion";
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
    <div className="md:hidden fixed bottom-0 left-0 right-0 w-full flex justify-around items-center backdrop-blur-xl bg-[#0d0d0f]/80 z-[100] px-4 pt-2 border-t border-white/10" style={{ height: 'calc(64px + max(16px, env(safe-area-inset-bottom)))', paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }} dir="rtl">
      {navItems.map((item) => {
        const isActive = location === item.path;
        const Icon = item.icon;

        if ('center' in item && item.center) {
          return (
            <div key={item.path} className="relative -mt-[40px]">
              <motion.button
                whileTap={{ scale: 0.9 }}
                animate={{ y: [0, -5, 0] }}
                transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
                onClick={() => navigate(item.path)}
                onTouchStart={(e) => e.stopPropagation()}
                className="w-14 h-14 rounded-full flex items-center justify-center shadow-[0_0_20px_rgba(236,72,153,0.3)] relative"
                style={{ background: 'var(--button-gradient)', color: 'white' }}
              >
                <div className="absolute inset-0 rounded-full border border-white/20"></div>
                <Icon className="w-8 h-8" strokeWidth={2.5} />
              </motion.button>
            </div>
          );
        }

        return (
          <button
            key={item.path}
            onClick={() => navigate(item.path)}
            className="flex flex-col items-center justify-center gap-1 p-2 relative w-[60px] min-touch-target"
          >
            <Icon 
              size={26} 
              className="transition-all duration-300"
              style={{ color: isActive ? 'var(--accent-primary)' : 'var(--text-muted)' }} 
            />
            <span className="text-xs font-bold tracking-tight mt-1" style={{ color: isActive ? 'var(--accent-primary)' : '#9ca3af' }}>
              {item.label}
            </span>
            {isActive && (
              <motion.div 
                layoutId="activeTabMobile"
                className="absolute -top-1 w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
