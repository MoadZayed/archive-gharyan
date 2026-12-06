import { useSyncExternalStore } from "react";
import { Loader2, Server } from "lucide-react";
import { AnimatePresence, m, notificationVariants } from "@/lib/motion";
import {
  getServerWakeupSnapshot,
  SERVER_WAKEUP_MESSAGE,
  subscribeServerWakeup,
} from "@/lib/serverWakeup";

export function useServerWakeup() {
  return useSyncExternalStore(
    subscribeServerWakeup,
    getServerWakeupSnapshot,
    getServerWakeupSnapshot
  );
}

export default function ServerWakeupBanner() {
  const { isWakingUp, attempt } = useServerWakeup();

  return (
    <AnimatePresence>
      {isWakingUp && (
        <m.div
          key="server-wakeup-banner"
          initial="hidden"
          animate="visible"
          exit="exit"
          variants={notificationVariants}
          role="status"
          aria-live="polite"
          dir="rtl"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[9998] w-[92vw] max-w-md rounded-2xl border px-5 py-4 backdrop-blur-2xl shadow-2xl"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-pink)",
            color: "var(--text-primary)",
          }}
        >
          <div className="flex items-center gap-3.5">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 text-white shadow-md"
              style={{ background: "var(--button-gradient)" }}
            >
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="font-black text-sm md:text-base truncate">
                  {SERVER_WAKEUP_MESSAGE}
                </p>
                {attempt > 1 && (
                  <span
                    className="text-[11px] font-black px-2 py-0.5 rounded-full shrink-0 border"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-pink)",
                      color: "var(--accent-primary)",
                    }}
                  >
                    محاولة {attempt}
                  </span>
                )}
              </div>
              <p
                className="text-xs font-bold mt-1 flex items-center gap-1.5"
                style={{ color: "var(--text-muted)" }}
              >
                <Server className="w-3.5 h-3.5 shrink-0" />
                <span>يتم إيقاظ الخادم وإعادة المحاولة تلقائياً دون الحاجة لتحديث الصفحة</span>
              </p>
            </div>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
