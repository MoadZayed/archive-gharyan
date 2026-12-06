import React from "react";
import { useTheme } from "@/contexts/ThemeContext";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const { mode, toggleMode } = useTheme();

  return (
    <div className={className}>
      <button
        type="button"
        onClick={toggleMode}
        className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={mode === "dark" ? "تفعيل الوضع الفاتح" : "تفعيل الوضع الداكن"}
        aria-pressed={mode === "dark"}
        title={mode === "dark" ? "الوضع الداكن مفعّل" : "الوضع الفاتح مفعّل"}
      >
        {mode === "dark" ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
      </button>
    </div>
  );
}
