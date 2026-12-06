import React, { useEffect } from "react";
import { AnimatePresence, m, notificationVariants } from "@/lib/motion";
import { Star, X } from "lucide-react";

interface StarNotificationProps {
  isVisible: boolean;
  onClose: () => void;
  stars: number;
}

export default function StarNotification({
  isVisible,
  onClose,
  stars,
}: StarNotificationProps) {
  useEffect(() => {
    if (isVisible) {
      const timer = setTimeout(onClose, 5000);
      return () => clearTimeout(timer);
    }
  }, [isVisible, onClose]);

  return (
    <AnimatePresence>
      {isVisible && (
        <m.div
          role="status"
          aria-live="polite"
          variants={notificationVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed left-1/2 -translate-x-1/2 z-[100]"
          style={{ bottom: "calc(var(--mobile-nav-height) + 16px)" }}
        >
          <div
            className="relative p-6 rounded-[2rem] backdrop-blur-2xl border-2 flex flex-col items-center gap-3 text-center min-w-[300px]"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-pink)",
              boxShadow: "0 20px 50px rgba(66,109,114,0.28)",
            }}
          >
            <button
              type="button"
              aria-label="إغلاق الإشعار"
              onClick={onClose}
              className="absolute top-2 left-2 size-12 min-h-12 min-w-12 rounded-xl flex items-center justify-center opacity-75 hover:opacity-100 transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
              style={{ color: "var(--text-primary)" }}
            >
              <X className="size-5" />
            </button>

            <div
              className="w-20 h-20 rounded-3xl flex items-center justify-center shadow-xl"
              style={{ background: "var(--button-gradient)" }}
            >
              <Star className="text-white fill-white" size={40} />
            </div>

            <div className="space-y-1.5">
              <h3
                className="text-xl font-black"
                style={{ color: "var(--text-primary)" }}
              >
                تمت إضافة نجمة لك!
              </h3>
              <p
                className="text-base font-bold max-w-[250px] leading-relaxed"
                style={{ color: "var(--text-muted)" }}
              >
                واصل رفع الملفات لمساعدة زملائك.
              </p>
            </div>

            <div
              className="mt-1 px-5 py-2 rounded-full font-black text-sm"
              style={{
                backgroundColor: "rgba(66,109,114,0.12)",
                color: "var(--accent-primary)",
              }}
            >
              رصيدك الحالي: {stars} نجوم
            </div>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
