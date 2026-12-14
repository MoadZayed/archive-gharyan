import { useLocation } from "wouter";
import {
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import {
  POMODORO_PRESETS,
  type PomodoroMode,
  usePomodoro,
} from "@/contexts/PomodoroContext";
import { AnimatePresence, m, scaleVariants, useReducedMotion } from "@/lib/motion";

const DOCK_HIDDEN_PREFIXES = ["/admin", "/moderator", "/professor"];
const DOCK_HIDDEN_EXACT = new Set([
  "/",
  "/study-now",
  "/login",
  "/register",
  "/choose-role",
  "/admin-login",
  "/forgot-password",
  "/reset-password",
  "/change-password",
  "/terms",
  "/privacy",
  "/contact",
  "/takedown",
  "/onboarding",
]);

function MiniCatAvatar({ mood }: { mood: "idle" | "focus" | "break" }) {
  return (
    <div
      aria-hidden="true"
      className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border"
      style={{
        backgroundColor: "var(--bg-secondary)",
        borderColor: "var(--border-color)",
      }}
    >
      <svg viewBox="0 0 48 48" className="h-8 w-8">
        {/* Cat ears */}
        <path
          d="M11 20 L13 9 L21 16 Z M37 20 L35 9 L27 16 Z"
          fill="#f29f4b"
          stroke="#c97428"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M13.5 18 L14.5 12 L19 16 Z M34.5 18 L33.5 12 L29 16 Z" fill="#f7c5c8" />
        {/* Head */}
        <ellipse cx="24" cy="26" rx="14" ry="12" fill="#f6b265" stroke="#c97428" strokeWidth="1.5" />
        {/* Forehead stripes */}
        <path d="M21 16v3.5M24 15.2v4.2M27 16v3.5" stroke="#cf782c" strokeWidth="1.5" strokeLinecap="round" />
        {/* Eyes */}
        {mood === "break" ? (
          <path
            d="M16.5 25.5q2.5 2.5 5 0M26.5 25.5q2.5 2.5 5 0"
            fill="none"
            stroke="#4b342f"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : (
          <>
            <circle cx="19" cy="25.2" r="2.1" fill="#3a2723" />
            <circle cx="29" cy="25.2" r="2.1" fill="#3a2723" />
            <circle cx="18.3" cy="24.5" r="0.7" fill="#ffffff" />
            <circle cx="28.3" cy="24.5" r="0.7" fill="#ffffff" />
          </>
        )}
        {/* Study glasses when focusing */}
        {mood === "focus" && (
          <g fill="none" stroke="#15539e" strokeWidth="1.4">
            <circle cx="19" cy="25.3" r="4.2" />
            <circle cx="29" cy="25.3" r="4.2" />
            <path d="M23.2 25.3h1.6" />
          </g>
        )}
        {/* Nose & mouth */}
        <path d="M22.7 28.8 L24 30.3 L25.3 28.8 Z" fill="#d96b68" />
        <path
          d="M24 30.3q-2.2 2.4-4.2 0.4M24 30.3q2.2 2.4 4.2 0.4"
          fill="none"
          stroke="#5c3e37"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
      <span
        className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-white ${
          mood === "focus"
            ? "bg-emerald-500"
            : mood === "break"
              ? "bg-amber-400"
              : "bg-sky-400"
        }`}
      />
    </div>
  );
}

/**
 * Embedded quick-focus strip placed inside student study pages (`Library`, `SubjectPage`)
 * so students can launch or control Pomodoro directly inside the platform without leaving their files.
 */
export function InlineStudyFocusBar({
  defaultGoal,
  compact = false,
}: {
  defaultGoal?: string;
  compact?: boolean;
}) {
  const [, navigate] = useLocation();
  const {
    mode,
    running,
    mm,
    ss,
    sessionGoal,
    catMood,
    completedSessions,
    toggleTimer,
    startFocusForGoal,
    setDockOpen,
  } = usePomodoro();

  const activeGoal = sessionGoal.trim() || defaultGoal || "مراجعة مركّزة";

  const handlePrimaryAction = () => {
    if (!running && defaultGoal && sessionGoal.trim() !== defaultGoal) {
      startFocusForGoal(defaultGoal);
      return;
    }
    toggleTimer();
    setDockOpen(true);
  };

  return (
    <section
      aria-label="مؤقت بومودورو المدمج للمذاكرة"
      className={`rounded-2xl border shadow-sm transition-colors ${
        compact ? "p-3.5" : "p-4 md:p-5"
      }`}
      style={{
        backgroundColor: "var(--bg-cards)",
        borderColor: running ? "var(--accent-primary)" : "var(--border-color)",
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <MiniCatAvatar mood={catMood} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-xs font-black"
                style={{ color: "var(--accent-primary)" }}
              >
                {POMODORO_PRESETS[mode].label}
              </span>
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-bold border"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-secondary)",
                }}
              >
                {completedSessions} جلسات مكتملة
              </span>
            </div>
            <p
              className="text-xs sm:text-sm font-bold truncate mt-0.5"
              style={{ color: "var(--text-muted)" }}
            >
              {running
                ? `مشمش يذاكر معك الآن: ${activeGoal}`
                : defaultGoal
                  ? `ابدأ جلسة ٢٥ دقيقة على «${defaultGoal}» أثناء تصفح الملفات`
                  : "شغّل مؤقت بومودورو ٢٥/٥ وواصل تصفّح محاضراتك وملخصاتك دون انقطاع"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            dir="ltr"
            className="flex h-11 items-center justify-center rounded-xl border px-3.5 text-lg font-black tabular-nums"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--border-color)",
              color: "var(--text-primary)",
            }}
          >
            {mm}:{ss}
          </div>

          <button
            type="button"
            onClick={handlePrimaryAction}
            className="inline-flex h-11 min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-xs sm:text-sm font-black text-white shadow-sm transition-transform active:scale-[0.98]"
            style={{ background: "var(--button-gradient)" }}
          >
            {running ? (
              <>
                <Pause className="h-4 w-4" />
                <span>إيقاف مؤقت</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                <span>ابدأ ٢٥د</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate("/study-now")}
            className="inline-flex h-11 min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--border-color)",
              color: "var(--text-primary)",
            }}
            title="فتح فضاء المذاكرة الكامل مع القط مشمش وخلفية يوتيوب"
          >
            <Sparkles className="h-3.5 w-3.5" style={{ color: "var(--accent-primary)" }} />
            <span>فضاء المذاكرة</span>
          </button>
        </div>
      </div>
    </section>
  );
}

/**
 * Global floating Pomodoro dock that keeps the timer visible & controllable
 * across any inside-platform page whenever a session is running or docked open.
 */
export default function InPlatformPomodoroDock() {
  const [location, navigate] = useLocation();
  const prefersReduced = Boolean(useReducedMotion());
  const {
    mode,
    running,
    mm,
    ss,
    progressRatio,
    sessionGoal,
    dockOpen,
    catMood,
    setDockOpen,
    toggleTimer,
    resetTimer,
    switchMode,
  } = usePomodoro();

  const isHiddenRoute =
    DOCK_HIDDEN_EXACT.has(location) ||
    DOCK_HIDDEN_PREFIXES.some((prefix) => location.startsWith(prefix));

  const visible = !isHiddenRoute && (running || dockOpen);

  return (
    <AnimatePresence>
      {visible && (
        <m.aside
          key="in-platform-pomodoro-dock"
          aria-label="مؤقت بومودورو العائم"
          initial={prefersReduced ? false : "hidden"}
          animate="visible"
          exit="exit"
          variants={scaleVariants}
          dir="rtl"
          className="fixed left-4 z-[85] w-[min(22.5rem,calc(100vw-2rem))] bottom-[calc(var(--mobile-nav-height)+0.75rem)] md:bottom-6 rounded-2xl border p-3.5 shadow-xl backdrop-blur-xl"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: running ? "var(--accent-primary)" : "var(--border-color)",
            color: "var(--text-primary)",
          }}
        >
          {/* Thin top progress bar */}
          <div
            className="mb-2.5 h-1.5 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: "var(--bg-secondary)" }}
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full transition-transform duration-500 origin-right"
              style={{
                background: "var(--button-gradient)",
                transform: `scaleX(${Math.max(0.03, Math.min(1, progressRatio))})`,
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <MiniCatAvatar mood={catMood} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Timer
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: "var(--accent-primary)" }}
                  />
                  <span
                    className="text-xs font-black truncate"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    {POMODORO_PRESETS[mode].shortLabel}
                  </span>
                </div>
                <p
                  className="text-xs font-bold truncate"
                  style={{ color: "var(--text-muted)" }}
                >
                  {sessionGoal.trim() || "جلسة مذاكرة داخل المنصة"}
                </p>
              </div>
            </div>

            <span
              dir="ltr"
              className="text-2xl font-black tabular-nums tracking-tight shrink-0"
              style={{ color: "var(--text-primary)" }}
            >
              {mm}:{ss}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              {(["focus", "short"] as PomodoroMode[]).map((mKey) => {
                const active = mode === mKey;
                return (
                  <button
                    key={mKey}
                    type="button"
                    onClick={() => switchMode(mKey)}
                    aria-pressed={active}
                    className="rounded-lg px-2.5 py-1.5 text-[11px] font-black border transition-colors"
                    style={
                      active
                        ? {
                            background: "var(--button-gradient)",
                            borderColor: "transparent",
                            color: "#ffffff",
                          }
                        : {
                            backgroundColor: "var(--bg-secondary)",
                            borderColor: "var(--border-color)",
                            color: "var(--text-secondary)",
                          }
                    }
                  >
                    {mKey === "focus" ? "٢٥د" : "٥د"}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleTimer}
                aria-label={running ? "إيقاف المؤقت مؤقتاً" : "تشغيل المؤقت"}
                className="inline-flex h-9 items-center gap-1 rounded-xl px-3 text-xs font-black text-white shadow-sm"
                style={{ background: "var(--button-gradient)" }}
              >
                {running ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    <span>إيقاف</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>بدء</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={resetTimer}
                aria-label="إعادة ضبط المؤقت"
                title="إعادة ضبط"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-secondary)",
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => navigate("/study-now")}
                aria-label="فتح فضاء المذاكرة الكامل"
                title="فتح فضاء المذاكرة الكامل"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-color)",
                  color: "var(--accent-primary)",
                }}
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>

              {!running && (
                <button
                  type="button"
                  onClick={() => setDockOpen(false)}
                  aria-label="إخفاء مؤقت البومودورو العائم"
                  title="إخفاء"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    borderColor: "var(--border-color)",
                    color: "var(--text-muted)",
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </m.aside>
      )}
    </AnimatePresence>
  );
}
