import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import {
  Calculator,
  CheckCircle2,
  ListTodo,
  Pause,
  Play,
  Plus,
  Quote,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
  BookOpen,
} from "lucide-react";
import { ALL_CATALOG_COURSES } from "@shared/libraryCatalog";
import { BRAND } from "@shared/brand";
import { useAuth } from "@/_core/hooks/useAuth";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import Navbar from "@/components/Navbar";
import PublicHeader from "@/components/PublicHeader";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type PomodoroMode = "focus" | "short" | "long";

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

const POMODORO_PRESETS: Record<PomodoroMode, { label: string; minutes: number; subtitle: string }> = {
  focus: { label: "تركيز ومذاكرة", minutes: 25, subtitle: "جلسة تركيز عميق بدون مشتتات" },
  short: { label: "استراحة قصيرة", minutes: 5, subtitle: "تنفّس وجدّد نشاطك لخمس دقائق" },
  long: { label: "استراحة طويلة", minutes: 15, subtitle: "استراحة مريحة بعد 4 جلسات تركيز" },
};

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
const SESSIONS_STORAGE_KEY = "talib_pomodoro_sessions_v1";

function playCompletionChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.36);
    });
  } catch {}
}

export default function StudyNow() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  useDocumentTitle("فضاء المذاكرة");

  // 1) Pomodoro state
  const [mode, setMode] = useState<PomodoroMode>("focus");
  const [secondsLeft, setSecondsLeft] = useState(POMODORO_PRESETS.focus.minutes * 60);
  const [running, setRunning] = useState(false);
  const [completedSessions, setCompletedSessions] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(SESSIONS_STORAGE_KEY) || "0") || 0;
    } catch {
      return 0;
    }
  });
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!running) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }
    timerRef.current = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          playCompletionChime();
          if (mode === "focus") {
            setCompletedSessions((c) => {
              const next = c + 1;
              try {
                localStorage.setItem(SESSIONS_STORAGE_KEY, String(next));
              } catch {}
              return next;
            });
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [running, mode]);

  const switchMode = (nextMode: PomodoroMode) => {
    setRunning(false);
    setMode(nextMode);
    setSecondsLeft(POMODORO_PRESETS[nextMode].minutes * 60);
  };

  const resetTimer = () => {
    setRunning(false);
    setSecondsLeft(POMODORO_PRESETS[mode].minutes * 60);
  };

  const totalSeconds = POMODORO_PRESETS[mode].minutes * 60;
  const progressRatio = totalSeconds > 0 ? (totalSeconds - secondsLeft) / totalSeconds : 0;
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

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
      { id: "seed-1", text: "اختيار مواد الفصل وترتيب خطة المراجعة", done: false },
      { id: "seed-2", text: "إنجاز جلسة تركيز 25 دقيقة بدون هاتف", done: false },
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
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: trimmed, done: false },
      ...prev,
    ]);
    setTodoInput("");
  };

  const toggleTodo = (id: string) => {
    setTodos((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  };

  const removeTodo = (id: string) => {
    setTodos((prev) => prev.filter((t) => t.id !== id));
  };

  const completedTodosCount = todos.filter((t) => t.done).length;

  // 4) Weighted Semester GPA / Average Calculator (inspired by taleb.tn/e7seb-moyenk)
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
    setGpaRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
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
      if (!Number.isNaN(g) && row.grade.trim() !== "" && g >= 0 && g <= 100 && u > 0) {
        weightedSum += g * u;
        totalUnits += u;
      }
    }
    const average = totalUnits > 0 ? weightedSum / totalUnits : 0;
    let standing = "أدخل الدرجات للحساب";
    let toneColor = "var(--text-muted)";
    if (totalUnits > 0) {
      if (average >= 85) {
        standing = "ممتاز 🌟";
        toneColor = "#10b981";
      } else if (average >= 75) {
        standing = "جيد جداً ✨";
        toneColor = "#0284c7";
      } else if (average >= 65) {
        standing = "جيد 👍";
        toneColor = "#0ea5e9";
      } else if (average >= 50) {
        standing = "مقبول ✔️";
        toneColor = "#f59e0b";
      } else {
        standing = "يحتاج مراجعة إضافية 💪";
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

  const isStudentAuthed = Boolean(user && !user.isAdmin && user.role !== "professor" && user.role !== "moderator");

  return (
    <div
      dir="rtl"
      className="min-h-screen flex flex-col overflow-x-hidden"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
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

      <main
        className={`flex-1 w-full max-w-7xl mx-auto px-4 md:px-8 ${
          isStudentAuthed ? "pt-6 md:pt-24" : "pt-6 md:pt-10"
        } pb-24 md:pb-16 space-y-8`}
      >
        {/* Hero Banner */}
        <section
          className="rounded-3xl p-6 md:p-9 text-white shadow-xl relative overflow-hidden"
          style={{ background: "var(--taleb-hero-bg)" }}
        >
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-sm text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                <span>فضاء المذاكرة التفاعلي • {BRAND.nameAr}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-white leading-snug mb-0">
                رتّب جلستك، ركّز بهدوء، واحسب معدّلك في مكان واحد
              </h1>
              <p className="text-sm md:text-base text-sky-100/95 leading-relaxed">
                أدوات عملية مصممة لطلبة كلية تقنية المعلومات بغريان لتنظيم وقت المراجعة بجانب مكتبة المحاضرات والامتحانات السابقة.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="px-4 py-3 rounded-2xl bg-white/12 backdrop-blur-sm border border-white/20 text-center min-w-[120px]">
                <p className="text-xs text-sky-200 font-medium">جلسات التركيز</p>
                <p className="text-2xl font-bold text-white">{completedSessions}</p>
              </div>
              <Button
                type="button"
                onClick={() => navigate(user ? "/library" : "/login?redirect=%2Flibrary")}
                className="rounded-2xl h-12 px-5 font-bold bg-[#00adef] hover:bg-[#0294ce] text-white border-none shadow-md gap-2"
              >
                <BookOpen className="w-4 h-4" />
                <span>{user ? "العودة إلى مكتبتي" : "افتح المكتبة الأكاديمية"}</span>
              </Button>
            </div>
          </div>
        </section>

        {/* Workspace Grid: Pomodoro + Sticky Quote + Study To-Do */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left/Main Column: Pomodoro Timer (7 cols) */}
          <section
            aria-label="مؤقت التركيز بومودورو"
            className="lg:col-span-7 rounded-3xl border p-6 md:p-8 shadow-sm space-y-6"
            style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-color)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shadow-sm"
                  style={{ background: "var(--button-gradient)" }}
                >
                  <Timer className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg md:text-xl font-bold mb-0">مؤقت التركيز (Pomodoro)</h2>
                  <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
                    {POMODORO_PRESETS[mode].subtitle}
                  </p>
                </div>
              </div>
            </div>

            {/* Mode Tabs */}
            <div
              className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl border"
              style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-color)" }}
            >
              {(Object.keys(POMODORO_PRESETS) as PomodoroMode[]).map((key) => {
                const active = mode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => switchMode(key)}
                    aria-pressed={active}
                    className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                      active ? "text-white shadow-sm" : ""
                    }`}
                    style={
                      active
                        ? { background: "var(--button-gradient)" }
                        : { color: "var(--text-secondary)" }
                    }
                  >
                    {POMODORO_PRESETS[key].label}
                  </button>
                );
              })}
            </div>

            {/* Circular Timer Ring */}
            <div className="flex flex-col items-center justify-center py-4">
              <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 220 220" aria-hidden="true">
                  <circle
                    cx="110"
                    cy="110"
                    r="96"
                    fill="none"
                    stroke="var(--border-color)"
                    strokeWidth="12"
                  />
                  <circle
                    cx="110"
                    cy="110"
                    r="96"
                    fill="none"
                    stroke="#00adef"
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 96}
                    strokeDashoffset={2 * Math.PI * 96 * (1 - progressRatio)}
                    className="transition-all duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span
                    dir="ltr"
                    className="text-5xl sm:text-6xl font-bold tracking-tight tabular-nums"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {mm}:{ss}
                  </span>
                  <span className="text-xs font-bold mt-2 px-3 py-1 rounded-full" style={{ backgroundColor: "var(--bg-secondary)", color: "var(--accent-primary)" }}>
                    {running ? "جاري التركيز الآن..." : secondsLeft === 0 ? "أحسنت! انتهت الجلسة 🎉" : "جاهز للبدء"}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 mt-6 w-full sm:w-auto">
                <Button
                  type="button"
                  onClick={() => {
                    if (secondsLeft === 0) {
                      setSecondsLeft(POMODORO_PRESETS[mode].minutes * 60);
                    }
                    setRunning((r) => !r);
                  }}
                  className="h-12 px-8 rounded-2xl font-bold text-base text-white border-none shadow-md gap-2"
                  style={{ background: "var(--button-gradient)" }}
                >
                  {running ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                  <span>{running ? "إيقاف مؤقت" : "ابدأ الجلسة"}</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={resetTimer}
                  className="h-12 px-5 rounded-2xl font-bold text-sm gap-2"
                  style={{ borderColor: "var(--border-color)", backgroundColor: "var(--bg-secondary)" }}
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>إعادة ضبط</span>
                </Button>
              </div>
            </div>
          </section>

          {/* Right Column: Sticky Motivational Quote + Study To-Do List (5 cols) */}
          <div className="lg:col-span-5 space-y-6">
            {/* Motivational Sticky-Note Card (inspired by taleb.tn/study-now) */}
            <section
              aria-label="رسالة تحفيزية"
              className="rounded-3xl border p-6 shadow-sm relative overflow-hidden"
              style={{
                background: "linear-gradient(135deg, rgba(0, 173, 239, 0.12) 0%, rgba(21, 83, 158, 0.08) 100%)",
                borderColor: "var(--border-color)",
              }}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full"
                  style={{ backgroundColor: "var(--bg-cards)", color: "var(--accent-primary)" }}
                >
                  <Quote className="w-3.5 h-3.5" />
                  رسالة اليوم لطالب التقنية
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
              <p className="text-base md:text-lg font-bold leading-relaxed" style={{ color: "var(--text-primary)" }}>
                «{MOTIVATIONAL_QUOTES[quoteIdx]}»
              </p>
            </section>

            {/* Daily Study Checklist */}
            <section
              aria-label="قائمة مهام المذاكرة"
              className="rounded-3xl border p-6 shadow-sm space-y-4"
              style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-color)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ListTodo className="w-5 h-5" style={{ color: "var(--accent-primary)" }} />
                  <h2 className="text-lg font-bold mb-0">مهام المذاكرة</h2>
                </div>
                <span className="text-xs font-bold px-2.5 py-1 rounded-full" style={{ backgroundColor: "var(--bg-secondary)", color: "var(--accent-primary)" }}>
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
                  placeholder="أضف مهمة مراجعة (مثال: شابتر 2 شبكات)..."
                  className="h-11 rounded-xl text-sm font-medium"
                  style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-color)" }}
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
                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-colors hover:border-primary"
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

              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-0.5">
                {todos.length === 0 ? (
                  <p className="text-sm text-center py-6 font-medium" style={{ color: "var(--text-muted)" }}>
                    لا توجد مهام حالياً — أضف أول هدف لجلستك اليوم!
                  </p>
                ) : (
                  todos.map((todo) => (
                    <div
                      key={todo.id}
                      className="flex items-center justify-between gap-2 p-3 rounded-2xl border transition-colors"
                      style={{
                        backgroundColor: todo.done ? "var(--bg-secondary)" : "var(--bg-cards)",
                        borderColor: "var(--border-color)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleTodo(todo.id)}
                        className="flex items-center gap-2.5 text-right min-w-0 flex-1"
                      >
                        <CheckCircle2
                          className="w-5 h-5 shrink-0"
                          style={{ color: todo.done ? "#10b981" : "var(--text-muted)" }}
                        />
                        <span
                          className={`text-sm font-medium truncate ${todo.done ? "line-through opacity-60" : ""}`}
                          style={{ color: "var(--text-primary)" }}
                        >
                          {todo.text}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeTodo(todo.id)}
                        className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:text-red-500 transition-opacity shrink-0"
                        aria-label="حذف المهمة"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>

        {/* Weighted Semester Average / GPA Calculator (inspired by taleb.tn/e7seb-moyenk) */}
        <section
          aria-label="حاسبة المعدل الفصلي الموزون"
          className="rounded-3xl border p-6 md:p-8 shadow-sm space-y-6"
          style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-color)" }}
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
                <h2 className="text-lg md:text-xl font-bold mb-0">حاسبة المعدل الفصلي الموزون</h2>
                <p className="text-xs md:text-sm font-medium" style={{ color: "var(--text-muted)" }}>
                  اختر موادك وحدّد عدد الوحدات والدرجة المتوقعة (من 100) لحساب معدلك الفصلي فوراً
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={addGpaRow}
              className="rounded-xl font-bold text-sm gap-1.5 h-11"
              style={{ borderColor: "var(--border-color)", backgroundColor: "var(--bg-secondary)" }}
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مادة</span>
            </Button>
          </div>

          <datalist id="talib-courses-datalist">
            {ALL_CATALOG_COURSES.map((c) => (
              <option key={c.code} value={c.canonicalLabel} />
            ))}
          </datalist>

          <div className="space-y-3">
            {gpaRows.map((row, index) => (
              <div
                key={row.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-3.5 rounded-2xl border items-center"
                style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-color)" }}
              >
                <div className="sm:col-span-6">
                  <label className="block text-[11px] font-bold mb-1 sm:hidden" style={{ color: "var(--text-muted)" }}>
                    المادة #{index + 1}
                  </label>
                  <Input
                    list="talib-courses-datalist"
                    value={row.name}
                    onChange={(e) => updateGpaRow(row.id, { name: e.target.value })}
                    placeholder={`اسم أو رمز المادة #${index + 1} (مثال: ITGS222)`}
                    className="h-11 rounded-xl text-sm font-medium"
                    style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-color)" }}
                  />
                </div>

                <div className="grid grid-cols-2 sm:col-span-5 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold mb-1 sm:hidden" style={{ color: "var(--text-muted)" }}>
                      الوحدات
                    </label>
                    <select
                      value={row.units}
                      onChange={(e) => updateGpaRow(row.id, { units: Number(e.target.value) })}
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
                    <label className="block text-[11px] font-bold mb-1 sm:hidden" style={{ color: "var(--text-muted)" }}>
                      الدرجة (0-100)
                    </label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={row.grade}
                      onChange={(e) => updateGpaRow(row.id, { grade: e.target.value })}
                      placeholder="الدرجة / 100"
                      dir="ltr"
                      className="h-11 rounded-xl text-sm font-bold text-right"
                      style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-color)" }}
                    />
                  </div>
                </div>

                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeGpaRow(row.id)}
                    disabled={gpaRows.length <= 1}
                    className="p-2.5 rounded-xl border disabled:opacity-30 hover:text-red-500 transition-colors"
                    style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-color)" }}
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
            style={{ backgroundColor: "var(--taleb-section-tint)", borderColor: "var(--border-color)" }}
          >
            <div className="text-center sm:text-right">
              <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                المعدل الفصلي الموزون
              </p>
              <p dir="ltr" className="text-3xl font-bold sm:text-right" style={{ color: "var(--accent-secondary)" }}>
                {gpaSummary.average}%
              </p>
            </div>
            <div className="text-center">
              <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                إجمالي الوحدات المحتسبة
              </p>
              <p className="text-2xl font-bold" style={{ color: "var(--text-primary)" }}>
                {gpaSummary.totalUnits} وحدة
              </p>
            </div>
            <div className="text-center sm:text-left">
              <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                التقدير الأكاديمي
              </p>
              <p className="text-xl font-bold" style={{ color: gpaSummary.toneColor }}>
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
