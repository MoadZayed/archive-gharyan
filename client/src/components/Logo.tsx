import type React from "react";
import { Hexagon, Sparkles } from "lucide-react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";

export default function Logo({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  const { user } = useAuth();
  const [, navigate] = useLocation();

  return (
    <button
      type="button"
      onClick={() => navigate(user ? "/files" : "/")}
      className={`min-h-12 min-w-12 flex items-center gap-3 cursor-pointer select-none transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 ${className}`}
      style={style}
      aria-label="الانتقال إلى الصفحة الرئيسية"
    >
      <div className="relative">
        <Hexagon
          className="w-10 h-10 text-pink-500 fill-pink-500/20 drop-shadow-[0_0_8px_rgba(236,72,153,0.3)]"
          style={{ color: "var(--accent-primary)", fill: "rgba(233,30,99,0.2)" }}
        />
        <span className="absolute -top-1 -right-1" style={{ color: "var(--accent-secondary)" }}>
          <Sparkles size={12} />
        </span>
      </div>

      <div className="flex flex-col leading-none text-right">
        <span className="text-3xl font-black tracking-tighter" style={{ color: "var(--text-primary)" }}>
          GITA
        </span>
        <span className="text-[9px] font-black uppercase tracking-[0.25em]" style={{ color: "var(--accent-secondary)" }}>
          Academic Archive
        </span>
      </div>
    </button>
  );
}
