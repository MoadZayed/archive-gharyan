import type React from "react";
import { BRAND } from "@shared/brand";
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
      <img src={BRAND.logo} alt="" className="w-10 h-10 shrink-0" />

      <div className="flex flex-col leading-none text-right">
        <span className="text-xl font-black" style={{ color: "var(--text-primary)" }}>
          {BRAND.nameAr}
        </span>
        <span className="text-[9px] font-black uppercase tracking-[0.25em]" style={{ color: "var(--accent-secondary)" }}>
          {BRAND.nameLatin}
        </span>
      </div>
    </button>
  );
}
