import { MessageCircle, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { AnimatePresence, m, scaleVariants, getButtonTapProps, useReducedMotion } from "@/lib/motion";

export default function WhatsAppButton() {
  const [showTooltip, setShowTooltip] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const prefersReduced = useReducedMotion();
  const phoneNumber = "218930959763";
  const message = encodeURIComponent("السلام عليكم، أحتاج إلى دعم فني بخصوص منصة GITA");
  const whatsappUrl = `https://wa.me/${phoneNumber}?text=${message}`;

  return (
    <div
      className="fixed right-4 md:right-8 z-[60] flex flex-col items-end gap-2 group"
      style={{ bottom: "calc(var(--mobile-nav-height) + 12px)" }}
    >
      <button
        type="button"
        onClick={() => setIsMinimized(!isMinimized)}
        className="size-12 min-h-12 min-w-12 inline-flex items-center justify-center bg-white/90 dark:bg-slate-800/90 backdrop-blur-sm text-slate-600 dark:text-slate-300 rounded-full shadow-lg border border-primary/20 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-[transform,opacity] duration-150 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
        title={isMinimized ? "إظهار زر الدعم" : "إخفاء زر الدعم"}
        aria-label={isMinimized ? "إظهار زر الدعم" : "إخفاء زر الدعم"}
      >
        {isMinimized ? <Eye size={18} className="text-emerald-500" /> : <EyeOff size={18} />}
      </button>

      <AnimatePresence>
        {showTooltip && !isMinimized && (
          <m.div
            initial="hidden"
            animate="visible"
            exit="exit"
            variants={scaleVariants}
            className="bg-[var(--glass-white)] backdrop-blur-xl border border-[var(--border-pink)] p-3 rounded-2xl shadow-2xl text-[var(--text-primary)] text-xs font-bold mb-1 max-w-[190px] text-center leading-relaxed"
          >
            للدعم الفني تواصل عبر واتساب
          </m.div>
        )}
      </AnimatePresence>

      {!isMinimized && (
        <m.a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          onMouseEnter={() => setShowTooltip(true)}
          onMouseLeave={() => setShowTooltip(false)}
          {...getButtonTapProps(Boolean(prefersReduced))}
          className="relative flex items-center justify-center size-12 min-h-12 min-w-12 bg-emerald-500 text-white rounded-full shadow-lg hover:bg-emerald-600 border-2 border-white/20"
          aria-label="التواصل مع الدعم الفني عبر واتساب"
        >
          <MessageCircle className="relative z-10 h-6 w-6" />
        </m.a>
      )}
    </div>
  );
}
