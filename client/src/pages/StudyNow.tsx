import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import {
  BookOpen,
  Calculator,
  CheckCircle2,
  ListTodo,
  Pause,
  Play,
  Plus,
  Quote,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Sparkles,
  Target,
  Timer,
  Trash2,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { ALL_CATALOG_COURSES } from "@shared/libraryCatalog";
import { BRAND } from "@shared/brand";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  POMODORO_PRESETS,
  type PomodoroMode,
  usePomodoro,
} from "@/contexts/PomodoroContext";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import Navbar from "@/components/Navbar";
import PublicHeader from "@/components/PublicHeader";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import StudyCat from "@/components/study/StudyCat";
import YoutubeAmbience, {
  YoutubeStageBackdrop,
  useYoutubeAmbienceController,
} from "@/components/study/YoutubeAmbience";

interface StudyTodo {
  id: string;
  text: string;
  done: boolean;
}

interface GpaRow {
  id: string;
  name: string;
  units: number;
  grade: string;
}

const MOTIVATIONAL_QUOTES = [
  "كل صفحة تراجعها اليوم تختصر عليك ساعات من التوتر ليلة الامتحان.",
  "الاستمرارية الهادئة تغلب المذاكرة المتقطعة — 25 دقيقة تركيز تصنع الفارق.",
  "لا تنتظر اللحظة المثالية للبدء؛ افتح أول محاضرة وابدأ بأول فكرة.",
  "فهمك لمسألة واحدة بعمق خيرٌ من قراءة فصل كامل بعجلة.",
  "نجاحك في كلية تقنية المعلومات يُبنى كوداً بعد كود، ومفهوماً بعد مفهوم.",
  "راجع الامتحانات السابقة لتعرف كيف تفكّر المادة، لا لتحفظ الإجابات فقط.",
  "استعن بالله ولا تعجز — خطوة صغيرة اليوم تقرّبك من التخرّج بثقة.",
];

const QUICK_TASK_SUGGESTIONS = [
  "مراجعة محاضرة الأسبوع وتدوين النقاط المهمة",
  "حل أسئلة امتحان سابق مع ضبط الوقت",
  "تلخيص القوانين والمفاهيم الأساسية للمادة",
];

const TODOS_STORAGE_KEY = "talib_study_todos_v1";

export default function StudyNow() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  useDocumentTitle("فضاء المذاكرة");

  // 1) Shared In-Platform Pomodoro State
  const {
    mode,
    running,
    completedSessions,
    sessionGoal,
    mm,
    ss,
    progressRatio,
    cycleProgress,
    catMood,
    setSessionGoal,
    switchMode,
    resetTimer,
    toggleTimer,
    skipSession,
  } = usePomodoro();
  const yt = useYoutubeAmbienceController();

  // Keyboard shortcut: Space toggles Play/Pause when not typing inside a form field
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        tag === "BUTTON" ||
        target?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      toggleTimer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleTimer]);

  // 2) Motivational quote card
  const [quoteIdx, setQuoteIdx] = useState(0);
  const nextQuote = () => {
    setQuoteIdx((prev) => (prev + 1) % MOTIVATIONAL_QUOTES.length);
  };

  // 3) Study To-Do List
  const [todos, setTodos] = useState<StudyTodo[]>(() => {
    try {
      const saved = localStorage.getItem(TODOS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [
      {
        id: "seed-1",
        text: "اختيار مواد الفصل وترتيب خطة المراجعة",
        done: false,
      },
      {
        id: "seed-2",
        text: "إنجاز جلسة تركيز 25 دقيقة بدون هاتف",
        done: false,
      },
    ];
  });
  const [todoInput, setTodoInput] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(TODOS_STORAGE_KEY, JSON.stringify(todos));
    } catch {}
  }, [todos]);

  const addTodo = (textRaw: string) => {
    const trimmed = textRaw.trim();
    if (!trimmed) return;
    setTodos((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: trimmed,
        done: false,
      },
      ...prev,
    ]);
    setTodoInput("");
  };

  const toggleTodo = (id: string) => {
    setTodos((prev) =>
      prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t))
    );
  };

  const removeTodo = (id: string) => {
    setTodos((prev) => prev.filter((t) => t.id !== id));
  };

  const completedTodosCount = todos.filter((t) => t.done).length;

  // 4) Weighted Semester GPA / Average Calculator
  const [gpaRows, setGpaRows] = useState<GpaRow[]>([
    { id: "r1", name: "ITGS222 - تراكيب البيانات", units: 4, grade: "85" },
    { id: "r2", name: "ITGS225 - مقدمة في قواعد البيانات", units: 3, grade: "80" },
    { id: "r3", name: "ITGS213 - مقدمة في الشبكات", units: 3, grade: "78" },
  ]);

  const addGpaRow = () => {
    setGpaRows((prev) => [
      ...prev,
      { id: `r-${Date.now()}`, name: "", units: 3, grade: "" },
    ]);
  };

  const updateGpaRow = (id: string, patch: Partial<GpaRow>) => {
    setGpaRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...patch } : r))
    );
  };

  const removeGpaRow = (id: string) => {
    if (gpaRows.length <= 1) return;
    setGpaRows((prev) => prev.filter((r) => r.id !== id));
  };

  const gpaSummary = useMemo(() => {
    let weightedSum = 0;
    let totalUnits = 0;
    for (const row of gpaRows) {
      const g = Number(row.grade);
      const u = Number(row.units) || 0;
      if (
        !Number.isNaN(g) &&
        row.grade.trim() !== "" &&
        g >= 0 &&
        g <= 100 &&
        u > 0
      ) {
        weightedSum += g * u;
        totalUnits += u;
      }
    }
    const average = totalUnits > 0 ? weightedSum / totalUnits : 0;
    let standing = "أدخل الدرجات للحساب";
    let toneColor = "var(--text-muted)";
    if (totalUnits > 0) {
      if (average >= 85) {
        standing = "ممتاز";
        toneColor = "#10b981";
      } else if (average >= 75) {
        standing = "جيد جداً";
        toneColor = "#0284c7";
      } else if (average >= 65) {
        standing = "جيد";
        toneColor = "#0ea5e9";
      } else if (average >= 50) {
        standing = "مقبول";
        toneColor = "#f59e0b";
      } else {
        standing = "يحتاج مراجعة إضافية";
        toneColor = "#ef4444";
      }
    }
    return {
      totalUnits,
      average: totalUnits > 0 ? average.toFixed(2) : "0.00",
      standing,
      toneColor,
    };
  }, [gpaRows]);

  const isStudentAuthed = Boolean(
    user &&
      !user.isAdmin &&
      user.role !== "professor" &&
      user.role !== "moderator"
  );

  return (
    <div
      dir="rtl"
      className="min-h-screen flex flex-col overflow-x-clip"
      style={{
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
      }}
    >
      {isStudentAuthed ? (
        <>
          <div className="hidden md:block">
            <Navbar />
          </div>
          <div className="md:hidden">
            <PublicHeader />
          </div>
        </>
      ) : (
        <PublicHeader />
      )}

      <datalist id="talib-courses-datalist">
        {ALL_CATALOG_COURSES.map((c) => (
          <option key={c.code} value={c.canonicalLabel} />
        ))}
      </datalist>

      <main
        className={`flex-1 w-full max-w-7xl mx-auto px-4 md:px-8 ${
          isStudentAuthed ? "pt-6 md:pt-24" : "pt-6 md:pt-10"
        } pb-24 md:pb-16 space-y-8`}
      >
        {/* Hero Header */}
        <section
          className="relative overflow-hidden rounded-[2rem] border p-6 shadow-sm md:p-9"
          style={{
            background:
              "linear-gradient(135deg, color-mix(in srgb, var(--accent-primary) 12%, var(--bg-cards)), var(--bg-cards) 62%, var(--taleb-section-tint))",
            borderColor: "var(--border-color)",
          }}
        >
          <div className="relative z-10 flex flex-col justify-between gap-7 lg:flex-row lg:items-center">
            <div className="max-w-2xl space-y-3 text-right">
              <div
                className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold shadow-sm"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-color)",
                  color: "var(--accent-primary)",
                }}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>فضاء المذاكرة المتزامن داخل {BRAND.nameAr}</span>
              </div>
              <h1
                className="mb-0 text-3xl font-bold leading-[1.25] tracking-tight sm:text-4xl md:text-5xl"
                style={{ color: "var(--text-primary)" }}
              >
                خطوة صغيرة،{" "}
                <span style={{ color: "var(--accent-primary)" }}>
                  تركيز أكبر.
                </span>
              </h1>
              <p
                className="max-w-xl text-sm font-medium leading-7 md:text-base mb-0"
                style={{ color: "var(--text-secondary)" }}
              >
                حدّد المادة أو هدفك، شغّل المؤقت مع القط «مشمش»، أو أضف خلفية يوتيوب هادئة. يستمر المؤقت معك تلقائياً حتى لو انتقلت لتصفّح المحاضرات في مكتبتك.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-bold">
                {[
                  "٢٥ دقيقة تركيز",
                  "٥ دقائق استراحة",
                  "متزامن مع المكتبة والمقررات",
                ].map((pill) => (
                  <span
                    key={pill}
                    className="rounded-full border px-3 py-1.5"
                    style={{
                      backgroundColor: "var(--bg-cards)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {pill}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:flex-col">
              <div
                className="rounded-2xl border px-5 py-3.5 shadow-sm"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-color)",
                }}
              >
                <p
                  className="text-xs font-bold mb-1"
                  style={{ color: "var(--text-muted)" }}
                >
                  جلسات تركيز مكتملة
                </p>
                <div className="flex items-end gap-2">
                  <p
                    className="mb-0 text-3xl font-bold leading-none tabular-nums"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {completedSessions}
                  </p>
                  <p className="mb-0 text-xs font-bold text-emerald-600">
                    {running ? "جلسة نشطة الآن" : "خطوة وراء خطوة"}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                onClick={() =>
                  navigate(user ? "/library" : "/login?redirect=%2Flibrary")
                }
                className="h-12 gap-2 rounded-2xl border-none px-5 font-bold text-white shadow-md"
                style={{ background: "var(--button-gradient)" }}
              >
                <BookOpen className="h-4 w-4" />
                <span>
                  {user
                    ? "افتح مكتبتي (يبقى المؤقت يعمل)"
                    : "افتح المكتبة الأكاديمية"}
                </span>
              </Button>
            </div>
          </div>
        </section>

        {/* Workspace Grid: Pomodoro + Sticky Quote + Study To-Do */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Main Column: Pomodoro Timer + StudyCat + YoutubeAmbience (8 cols) */}
          <section
            aria-label="مؤقت التركيز بومودورو"
            className="relative isolate overflow-hidden rounded-[2rem] border p-5 shadow-sm md:p-7 lg:col-span-8 space-y-5"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-color)",
            }}
          >
            {/* Header Bar */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-sm"
                  style={{ background: "var(--button-gradient)" }}
                >
                  <Timer className="h-5 w-5" />
                </div>
                <div>
                  <p
                    className="mb-0 text-xs font-bold"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    {POMODORO_PRESETS[mode].subtitle}
                  </p>
                  <h2
                    className="mb-0 text-lg font-bold md:text-xl"
                    style={{ color: "var(--text-primary)" }}
                  >
                    مؤقّت بومودورو المذاكرة
                  </h2>
                </div>
              </div>
              <div
                className="flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-bold"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-secondary)",
                }}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    running
                      ? "animate-pulse motion-reduce:animate-none bg-emerald-500"
                      : "bg-sky-400"
                  }`}
                />
                <span>
                  {running ? "جلستك جارية الآن" : "جاهز للبدء"}
                </span>
              </div>
            </div>

            {/* Session Goal / Subject Selector */}
            <div
              className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-2.5 rounded-2xl border p-3"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-color)",
              }}
            >
              <label
                htmlFor="pomodoro-session-goal"
                className="inline-flex items-center gap-1.5 text-xs font-bold shrink-0 px-1"
                style={{ color: "var(--accent-primary)" }}
              >
                <Target className="h-4 w-4" />
                <span>هدف الجلسة:</span>
              </label>
              <input
                id="pomodoro-session-goal"
                list="talib-courses-datalist"
                type="text"
                value={sessionGoal}
                onChange={(e) => setSessionGoal(e.target.value)}
                placeholder="اختر مقرراً أو اكتب هدف جلستك (مثال: ITGS222 - الشابتر الثالث)"
                className="h-10 min-w-0 flex-1 rounded-xl border px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                }}
              />
              {sessionGoal && (
                <button
                  type="button"
                  onClick={() => setSessionGoal("")}
                  className="text-xs font-bold px-2.5 py-1.5 rounded-lg border shrink-0"
                  style={{
                    backgroundColor: "var(--bg-cards)",
                    borderColor: "var(--border-color)",
                    color: "var(--text-muted)",
                  }}
                >
                  مسح
                </button>
              )}
            </div>

            {/* Mode Tabs */}
            <div
              className="relative z-10 grid grid-cols-3 gap-2 rounded-2xl border p-1.5"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-color)",
              }}
            >
              {(Object.keys(POMODORO_PRESETS) as PomodoroMode[]).map((key) => {
                const active = mode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => switchMode(key)}
                    aria-pressed={active}
                    className="rounded-xl px-2 py-2.5 text-xs font-bold transition-colors sm:text-sm"
                    style={
                      active
                        ? {
                            background: "var(--button-gradient)",
                            color: "#ffffff",
                          }
                        : {
                            color: "var(--text-secondary)",
                          }
                    }
                  >
                    {POMODORO_PRESETS[key].label}
                  </button>
                );
              })}
            </div>

            {/* 4-Session Cycle Progress Strip */}
            <div
              className="relative z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3"
              style={{
                backgroundColor: "color-mix(in srgb, var(--bg-secondary) 78%, transparent)",
                borderColor: "var(--border-color)",
              }}
            >
              <span
                className="text-xs font-bold"
                style={{ color: "var(--text-secondary)" }}
              >
                تقدّم الدورة الحالية ({cycleProgress}/4)
              </span>
              <div
                className="flex items-center gap-1.5"
                aria-label={`${cycleProgress} من 4 جلسات في الدورة`}
              >
                {[0, 1, 2, 3].map((index) => (
                  <span
                    key={index}
                    className="h-2.5 w-8 rounded-full transition-colors"
                    style={{
                      backgroundColor:
                        index < cycleProgress
                          ? "var(--accent-primary)"
                          : "var(--border-color)",
                    }}
                  />
                ))}
              </div>
              <span
                className="text-[11px] font-bold"
                style={{ color: "var(--text-muted)" }}
              >
                استراحة طويلة كل ٤ جلسات
              </span>
            </div>

            {/* Circular Timer Ring + Animated StudyCat + Live YouTube Video Stage Behind Clock */}
            <div
              className={`relative z-10 isolate overflow-hidden rounded-3xl transition-colors ${
                yt.active
                  ? "min-h-[470px] sm:min-h-[530px] border-2 border-sky-400/45 bg-slate-950 shadow-2xl"
                  : "py-3"
              }`}
            >
              {/* Layer 0: Actual Live Interactive YouTube Player directly behind the Clock */}
              <YoutubeStageBackdrop controller={yt} />

              {/* Top-left floating toggle when YouTube video is active behind the clock */}
              {yt.active && (
                <div className="pointer-events-none relative z-20 flex items-center justify-between gap-2 px-4 pt-3.5">
                  <span className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/65 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-md">
                    <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse motion-reduce:animate-none" />
                    <span>بث يوتيوب يعمل خلف الساعة</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => yt.setClockMinimized(!yt.clockMinimized)}
                    className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-slate-950/70 px-3 py-1.5 text-xs font-bold text-white shadow-md backdrop-blur-md transition hover:bg-slate-900/90"
                  >
                    {yt.clockMinimized ? (
                      <>
                        <Maximize2 className="h-3.5 w-3.5 text-sky-300" />
                        <span>إظهار الساعة الكبيرة</span>
                      </>
                    ) : (
                      <>
                        <Minimize2 className="h-3.5 w-3.5 text-sky-300" />
                        <span>تصغير الساعة لمشاهدة الفيديو</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Layer 1: Foreground Clock + Mishmish (pointer-events-none on wrappers so YouTube player remains 100% clickable!) */}
              {yt.active && yt.clockMinimized ? (
                <div className="pointer-events-none relative z-10 flex justify-end px-4 pt-3">
                  <div className="pointer-events-auto inline-flex items-center gap-3 rounded-2xl border border-white/25 bg-slate-950/75 px-4 py-2.5 text-white shadow-xl backdrop-blur-md">
                    <span
                      dir="ltr"
                      className="text-2xl font-black tabular-nums tracking-tight"
                    >
                      {mm}:{ss}
                    </span>
                    <button
                      type="button"
                      onClick={toggleTimer}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-500 px-3 text-xs font-black text-white hover:bg-sky-400"
                    >
                      {running ? (
                        <>
                          <Pause className="h-3.5 w-3.5" />
                          <span>إيقاف</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 fill-current" />
                          <span>تركيز</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className={`${
                    yt.active
                      ? "pointer-events-none relative z-10 px-4 pt-3 pb-20"
                      : "relative z-10"
                  } grid grid-cols-1 items-center gap-6 md:grid-cols-[minmax(0,1fr)_235px]`}
                >
                  <div className="flex flex-col items-center justify-center">
                    <div
                      className={`relative flex h-64 w-64 items-center justify-center sm:h-72 sm:w-72 ${
                        yt.active
                          ? "rounded-full bg-slate-950/35 p-2 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur-[2px]"
                          : ""
                      }`}
                    >
                      <svg
                        className="w-full h-full -rotate-90"
                        viewBox="0 0 220 220"
                        aria-hidden="true"
                      >
                        <circle
                          cx="110"
                          cy="110"
                          r="96"
                          fill="none"
                          stroke={
                            yt.active
                              ? "rgba(255,255,255,0.24)"
                              : "var(--border-color)"
                          }
                          strokeWidth="10"
                        />
                        <circle
                          cx="110"
                          cy="110"
                          r="96"
                          fill="none"
                          stroke={
                            mode === "focus"
                              ? yt.active
                                ? "#38bdf8"
                                : "var(--accent-primary)"
                              : "#10b981"
                          }
                          strokeWidth="10"
                          strokeLinecap="round"
                          strokeDasharray={2 * Math.PI * 96}
                          strokeDashoffset={
                            2 * Math.PI * 96 * (1 - progressRatio)
                          }
                          className="transition-[stroke-dashoffset] duration-700"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                        <span
                          dir="ltr"
                          className={`text-5xl font-bold tracking-tight tabular-nums sm:text-6xl ${
                            yt.active
                              ? "text-white drop-shadow-[0_3px_14px_rgba(0,0,0,0.95)]"
                              : ""
                          }`}
                          style={
                            yt.active
                              ? undefined
                              : { color: "var(--text-primary)" }
                          }
                        >
                          {mm}:{ss}
                        </span>
                        <span
                          className={`mt-2 max-w-[180px] truncate rounded-full border px-3 py-1 text-[11px] font-bold ${
                            yt.active
                              ? "border-white/25 bg-slate-950/65 text-sky-200 backdrop-blur-md"
                              : ""
                          }`}
                          style={
                            yt.active
                              ? undefined
                              : {
                                  backgroundColor: "var(--bg-secondary)",
                                  borderColor: "var(--border-color)",
                                  color: "var(--accent-primary)",
                                }
                          }
                        >
                          {sessionGoal.trim()
                            ? sessionGoal.trim()
                            : running
                              ? "خذ نفساً وواصل بهدوء"
                              : "استعد، ثم ابدأ"}
                        </span>
                      </div>
                    </div>

                    <div className="pointer-events-auto mt-4 flex w-full flex-wrap items-center justify-center gap-2.5 sm:w-auto">
                      <Button
                        type="button"
                        onClick={toggleTimer}
                        className="h-12 gap-2 rounded-2xl border-none px-7 text-base font-bold text-white shadow-md"
                        style={{ background: "var(--button-gradient)" }}
                      >
                        {running ? (
                          <Pause className="h-5 w-5" />
                        ) : (
                          <Play className="h-5 w-5 fill-current" />
                        )}
                        <span>{running ? "إيقاف مؤقت" : "ابدأ التركيز"}</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={resetTimer}
                        className={`h-12 gap-2 rounded-2xl px-4 text-sm font-bold ${
                          yt.active
                            ? "border-white/25 bg-slate-950/65 text-white backdrop-blur-md hover:bg-slate-900/85 hover:text-white"
                            : ""
                        }`}
                        style={
                          yt.active
                            ? undefined
                            : {
                                backgroundColor: "var(--bg-secondary)",
                                borderColor: "var(--border-color)",
                                color: "var(--text-primary)",
                              }
                        }
                      >
                        <RotateCcw className="h-4 w-4" />
                        <span>إعادة ضبط</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={skipSession}
                        className={`h-12 gap-2 rounded-2xl px-4 text-sm font-bold ${
                          yt.active
                            ? "border-white/25 bg-slate-950/65 text-white backdrop-blur-md hover:bg-slate-900/85 hover:text-white"
                            : ""
                        }`}
                        style={
                          yt.active
                            ? undefined
                            : {
                                backgroundColor: "var(--bg-secondary)",
                                borderColor: "var(--border-color)",
                                color: "var(--text-primary)",
                              }
                        }
                      >
                        <SkipForward className="h-4 w-4" />
                        <span>تخطي</span>
                      </Button>
                    </div>
                    {!yt.active && (
                      <p
                        className="hidden md:block mt-2.5 text-[11px] font-bold mb-0"
                        style={{ color: "var(--text-muted)" }}
                      >
                        اختصار سريع: اضغط زر المسافة (Space) للتشغيل أو الإيقاف المؤقت
                      </p>
                    )}
                  </div>

                  <div className="pointer-events-auto flex justify-center">
                    <StudyCat mood={catMood} />
                  </div>
                </div>
              )}
            </div>

            {/* Study-Only YouTube Controls Bar (below the video stage so YouTube's bottom seek bar is never blocked) */}
            <div
              className="relative z-10 border-t pt-4"
              style={{ borderColor: "var(--border-color)" }}
            >
              <YoutubeAmbience controller={yt} />
            </div>
          </section>

          {/* Side Column: Motivational Quote + Daily Study To-Do List (4 cols) */}
          <div className="space-y-6 lg:col-span-4">
            {/* Motivational Card */}
            <section
              aria-label="رسالة تحفيزية"
              className="rounded-3xl border p-6 shadow-sm relative overflow-hidden"
              style={{
                background:
                  "linear-gradient(135deg, color-mix(in srgb, var(--accent-primary) 13%, var(--bg-cards)) 0%, var(--bg-cards) 100%)",
                borderColor: "var(--border-color)",
              }}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full border"
                  style={{
                    backgroundColor: "var(--bg-cards)",
                    borderColor: "var(--border-color)",
                    color: "var(--accent-primary)",
                  }}
                >
                  <Quote className="w-3.5 h-3.5" />
                  رسالة لطالب التقنية
                </span>
                <button
                  type="button"
                  onClick={nextQuote}
                  className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-xl hover:opacity-80 transition-opacity"
                  style={{ color: "var(--accent-primary)" }}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>عبارة أخرى</span>
                </button>
              </div>
              <p
                className="text-base md:text-lg font-bold leading-relaxed mb-0"
                style={{ color: "var(--text-primary)" }}
              >
                «{MOTIVATIONAL_QUOTES[quoteIdx]}»
              </p>
            </section>

            {/* Daily Study Checklist */}
            <section
              aria-label="قائمة مهام المذاكرة"
              className="rounded-3xl border p-6 shadow-sm space-y-4"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-color)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ListTodo
                    className="w-5 h-5"
                    style={{ color: "var(--accent-primary)" }}
                  />
                  <h2 className="text-lg font-bold mb-0">مهام المذاكرة</h2>
                </div>
                <span
                  className="text-xs font-bold px-2.5 py-1 rounded-full border"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    borderColor: "var(--border-color)",
                    color: "var(--accent-primary)",
                  }}
                >
                  أُنجز {completedTodosCount} من {todos.length}
                </span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addTodo(todoInput);
                }}
                className="flex items-center gap-2"
              >
                <Input
                  value={todoInput}
                  onChange={(e) => setTodoInput(e.target.value)}
                  placeholder="أضف مهمة مراجعة (مثال: شابتر 2 شبكات)"
                  className="h-11 rounded-xl text-sm font-medium"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    borderColor: "var(--border-color)",
                  }}
                />
                <Button
                  type="submit"
                  className="h-11 px-4 rounded-xl text-white font-bold border-none shrink-0"
                  style={{ background: "var(--button-gradient)" }}
                  aria-label="إضافة مهمة"
                >
                  <Plus className="w-4 h-4" />
                </Button>
              </form>

              {/* Quick Suggestions */}
              <div className="flex flex-wrap gap-1.5">
                {QUICK_TASK_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => addTodo(s)}
                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-colors"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    + {s}
                  </button>
                ))}
              </div>

              <div className="space-y-2 max-h-[300px] overflow-y-auto pr-0.5">
                {todos.length === 0 ? (
                  <p
                    className="text-sm text-center py-6 font-medium"
                    style={{ color: "var(--text-muted)" }}
                  >
                    لا توجد مهام حالياً — أضف أول هدف لجلستك اليوم!
                  </p>
                ) : (
                  todos.map((todo) => {
                    const isCurrentGoal =
                      sessionGoal.trim() !== "" &&
                      sessionGoal.trim() === todo.text;
                    return (
                      <div
                        key={todo.id}
                        className="flex items-center justify-between gap-2 p-3 rounded-2xl border transition-colors"
                        style={{
                          backgroundColor: todo.done
                            ? "var(--bg-secondary)"
                            : "var(--bg-cards)",
                          borderColor: isCurrentGoal
                            ? "var(--accent-primary)"
                            : "var(--border-color)",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => toggleTodo(todo.id)}
                          className="flex items-center gap-2.5 text-right min-w-0 flex-1"
                        >
                          <CheckCircle2
                            className="w-5 h-5 shrink-0"
                            style={{
                              color: todo.done ? "#10b981" : "var(--text-muted)",
                            }}
                          />
                          <span
                            className={`text-sm font-medium truncate ${
                              todo.done ? "line-through opacity-60" : ""
                            }`}
                            style={{ color: "var(--text-primary)" }}
                          >
                            {todo.text}
                          </span>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          {!todo.done && (
                            <button
                              type="button"
                              onClick={() => setSessionGoal(todo.text)}
                              title="تعيين كهدف لجلسة البومودورو"
                              aria-label="تعيين كهدف لجلسة البومودورو"
                              className="p-1.5 rounded-lg transition-colors"
                              style={{
                                color: isCurrentGoal
                                  ? "var(--accent-primary)"
                                  : "var(--text-muted)",
                              }}
                            >
                              <Target className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => removeTodo(todo.id)}
                            className="p-1.5 rounded-lg opacity-65 hover:opacity-100 hover:text-red-500 transition-opacity"
                            aria-label="حذف المهمة"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        </div>

        {/* Weighted Semester Average / GPA Calculator */}
        <section
          id="gpa-calculator"
          aria-label="حاسبة المعدل الفصلي الموزون"
          className="rounded-3xl border p-6 md:p-8 shadow-sm space-y-6"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-color)",
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shadow-sm shrink-0"
                style={{ background: "var(--button-gradient)" }}
              >
                <Calculator className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg md:text-xl font-bold mb-0">
                  حاسبة المعدل الفصلي الموزون
                </h2>
                <p
                  className="text-xs md:text-sm font-medium mb-0"
                  style={{ color: "var(--text-muted)" }}
                >
                  اختر موادك وحدّد عدد الوحدات والدرجة المتوقعة (من 100) لحساب معدلك الفصلي فوراً
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={addGpaRow}
              className="rounded-xl font-bold text-sm gap-1.5 h-11"
              style={{
                borderColor: "var(--border-color)",
                backgroundColor: "var(--bg-secondary)",
              }}
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مادة</span>
            </Button>
          </div>

          <div className="space-y-3">
            {gpaRows.map((row, index) => (
              <div
                key={row.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-3.5 rounded-2xl border items-center"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-color)",
                }}
              >
                <div className="sm:col-span-6">
                  <label
                    className="block text-[11px] font-bold mb-1 sm:hidden"
                    style={{ color: "var(--text-muted)" }}
                  >
                    المادة #{index + 1}
                  </label>
                  <Input
                    list="talib-courses-datalist"
                    value={row.name}
                    onChange={(e) =>
                      updateGpaRow(row.id, { name: e.target.value })
                    }
                    placeholder={`اسم أو رمز المادة #${index + 1} (مثال: ITGS222)`}
                    className="h-11 rounded-xl text-sm font-medium"
                    style={{
                      backgroundColor: "var(--bg-cards)",
                      borderColor: "var(--border-color)",
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 sm:col-span-5 gap-3">
                  <div>
                    <label
                      className="block text-[11px] font-bold mb-1 sm:hidden"
                      style={{ color: "var(--text-muted)" }}
                    >
                      الوحدات
                    </label>
                    <select
                      value={row.units}
                      onChange={(e) =>
                        updateGpaRow(row.id, { units: Number(e.target.value) })
                      }
                      aria-label="عدد الوحدات"
                      className="w-full h-11 px-3 rounded-xl border text-sm font-bold"
                      style={{
                        backgroundColor: "var(--bg-cards)",
                        borderColor: "var(--border-color)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <option value={1}>1 وحدة</option>
                      <option value={2}>2 وحدتان</option>
                      <option value={3}>3 وحدات</option>
                      <option value={4}>4 وحدات</option>
                      <option value={5}>5 وحدات</option>
                    </select>
                  </div>

                  <div>
                    <label
                      className="block text-[11px] font-bold mb-1 sm:hidden"
                      style={{ color: "var(--text-muted)" }}
                    >
                      الدرجة (0-100)
                    </label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={row.grade}
                      onChange={(e) =>
                        updateGpaRow(row.id, { grade: e.target.value })
                      }
                      placeholder="الدرجة / 100"
                      dir="ltr"
                      className="h-11 rounded-xl text-sm font-bold text-right"
                      style={{
                        backgroundColor: "var(--bg-cards)",
                        borderColor: "var(--border-color)",
                      }}
                    />
                  </div>
                </div>

                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeGpaRow(row.id)}
                    disabled={gpaRows.length <= 1}
                    className="p-2.5 rounded-xl border disabled:opacity-30 hover:text-red-500 transition-colors"
                    style={{
                      backgroundColor: "var(--bg-cards)",
                      borderColor: "var(--border-color)",
                    }}
                    aria-label="حذف المادة"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Summary Bar */}
          <div
            className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-5 rounded-2xl border"
            style={{
              backgroundColor: "var(--taleb-section-tint)",
              borderColor: "var(--border-color)",
            }}
          >
            <div className="text-center sm:text-right">
              <p
                className="text-xs font-bold mb-1"
                style={{ color: "var(--text-muted)" }}
              >
                المعدل الفصلي الموزون
              </p>
              <p
                dir="ltr"
                className="text-3xl font-bold sm:text-right tabular-nums mb-0"
                style={{ color: "var(--accent-primary)" }}
              >
                {gpaSummary.average}%
              </p>
            </div>
            <div className="text-center">
              <p
                className="text-xs font-bold mb-1"
                style={{ color: "var(--text-muted)" }}
              >
                إجمالي الوحدات المحتسبة
              </p>
              <p
                className="text-2xl font-bold mb-0"
                style={{ color: "var(--text-primary)" }}
              >
                {gpaSummary.totalUnits} وحدة
              </p>
            </div>
            <div className="text-center sm:text-left">
              <p
                className="text-xs font-bold mb-1"
                style={{ color: "var(--text-muted)" }}
              >
                التقدير الأكاديمي
              </p>
              <p
                className="text-xl font-bold mb-0"
                style={{ color: gpaSummary.toneColor }}
              >
                {gpaSummary.standing}
              </p>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
