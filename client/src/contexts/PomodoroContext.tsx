import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type PomodoroMode = "focus" | "short" | "long";

export const POMODORO_PRESETS: Record<
  PomodoroMode,
  { label: string; shortLabel: string; minutes: number; subtitle: string }
> = {
  focus: {
    label: "تركيز ومذاكرة",
    shortLabel: "تركيز ٢٥د",
    minutes: 25,
    subtitle: "جلسة تركيز عميق بدون مشتتات",
  },
  short: {
    label: "استراحة قصيرة",
    shortLabel: "استراحة ٥د",
    minutes: 5,
    subtitle: "تنفّس وجدّد نشاطك لخمس دقائق",
  },
  long: {
    label: "استراحة طويلة",
    shortLabel: "استراحة ١٥د",
    minutes: 15,
    subtitle: "استراحة مريحة بعد 4 جلسات تركيز",
  },
};

export const SESSIONS_STORAGE_KEY = "talib_pomodoro_sessions_v1";
export const TIMER_STORAGE_KEY = "talib_pomodoro_timer_v2";
export const GOAL_STORAGE_KEY = "talib_pomodoro_goal_v1";
export const DOCK_OPEN_STORAGE_KEY = "talib_pomodoro_dock_v1";

export interface SavedPomodoro {
  mode: PomodoroMode;
  secondsLeft: number;
  running: boolean;
  endsAt: number | null;
}

export function readSavedPomodoro(): SavedPomodoro {
  const fallback: SavedPomodoro = {
    mode: "focus",
    secondsLeft: POMODORO_PRESETS.focus.minutes * 60,
    running: false,
    endsAt: null,
  };

  try {
    const parsed = JSON.parse(
      localStorage.getItem(TIMER_STORAGE_KEY) ?? "null"
    ) as Partial<SavedPomodoro> | null;
    if (
      !parsed ||
      (parsed.mode !== "focus" &&
        parsed.mode !== "short" &&
        parsed.mode !== "long")
    ) {
      return fallback;
    }
    const savedMode = parsed.mode;
    const endsAt =
      typeof parsed.endsAt === "number"
        ? parsed.endsAt
        : parsed.running === true
          ? Date.now() +
            (Number.isFinite(parsed.secondsLeft)
              ? Math.max(0, Math.floor(parsed.secondsLeft as number))
              : 0) *
              1000
          : null;
    const storedSeconds = Number.isFinite(parsed.secondsLeft)
      ? Math.max(0, Math.floor(parsed.secondsLeft as number))
      : POMODORO_PRESETS[savedMode].minutes * 60;
    const secondsLeft =
      parsed.running && endsAt
        ? Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
        : storedSeconds;

    return {
      mode: savedMode,
      secondsLeft,
      running: parsed.running === true,
      endsAt: parsed.running === true ? endsAt : null,
    };
  } catch {
    return fallback;
  }
}

function playCompletionChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + idx * 0.14 + 0.35
      );
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.36);
    });
  } catch {}
}

interface PomodoroContextValue {
  mode: PomodoroMode;
  secondsLeft: number;
  running: boolean;
  completedSessions: number;
  sessionGoal: string;
  dockOpen: boolean;
  mm: string;
  ss: string;
  progressRatio: number;
  cycleProgress: number;
  catMood: "idle" | "focus" | "break";
  setSessionGoal: (goal: string) => void;
  setDockOpen: (open: boolean) => void;
  switchMode: (nextMode: PomodoroMode) => void;
  resetTimer: () => void;
  toggleTimer: () => void;
  skipSession: () => void;
  startFocusForGoal: (goal?: string) => void;
}

const PomodoroContext = createContext<PomodoroContextValue | null>(null);

export function PomodoroProvider({ children }: { children: React.ReactNode }) {
  const [initialTimer] = useState(readSavedPomodoro);
  const [mode, setMode] = useState<PomodoroMode>(initialTimer.mode);
  const [secondsLeft, setSecondsLeft] = useState<number>(
    initialTimer.secondsLeft
  );
  const [running, setRunning] = useState<boolean>(initialTimer.running);
  const [endsAt, setEndsAt] = useState<number | null>(initialTimer.endsAt);

  const [completedSessions, setCompletedSessions] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(SESSIONS_STORAGE_KEY) || "0") || 0;
    } catch {
      return 0;
    }
  });

  const [sessionGoal, setSessionGoalState] = useState<string>(() => {
    try {
      return localStorage.getItem(GOAL_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });

  const [dockOpen, setDockOpenState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(DOCK_OPEN_STORAGE_KEY);
      if (saved === "1") return true;
      return initialTimer.running;
    } catch {
      return initialTimer.running;
    }
  });

  const setSessionGoal = useCallback((goal: string) => {
    setSessionGoalState(goal);
    try {
      localStorage.setItem(GOAL_STORAGE_KEY, goal);
    } catch {}
  }, []);

  const setDockOpen = useCallback((open: boolean) => {
    setDockOpenState(open);
    try {
      localStorage.setItem(DOCK_OPEN_STORAGE_KEY, open ? "1" : "0");
    } catch {}
  }, []);

  useEffect(() => {
    if (!running || endsAt === null) return;
    const tick = () => {
      setSecondsLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [running, endsAt]);

  useEffect(() => {
    try {
      localStorage.setItem(
        TIMER_STORAGE_KEY,
        JSON.stringify({ mode, secondsLeft, running, endsAt })
      );
    } catch {}
  }, [mode, secondsLeft, running, endsAt]);

  useEffect(() => {
    if (!running || secondsLeft > 0) return;

    playCompletionChime();
    setRunning(false);
    setEndsAt(null);

    let nextMode: PomodoroMode = "focus";
    if (mode === "focus") {
      const nextCount = completedSessions + 1;
      setCompletedSessions(nextCount);
      try {
        localStorage.setItem(SESSIONS_STORAGE_KEY, String(nextCount));
      } catch {}
      nextMode = nextCount % 4 === 0 ? "long" : "short";
    }

    setMode(nextMode);
    setSecondsLeft(POMODORO_PRESETS[nextMode].minutes * 60);
  }, [running, secondsLeft, mode, completedSessions]);

  const switchMode = useCallback((nextMode: PomodoroMode) => {
    setRunning(false);
    setEndsAt(null);
    setMode(nextMode);
    setSecondsLeft(POMODORO_PRESETS[nextMode].minutes * 60);
  }, []);

  const resetTimer = useCallback(() => {
    setRunning(false);
    setEndsAt(null);
    setSecondsLeft(POMODORO_PRESETS[mode].minutes * 60);
  }, [mode]);

  const toggleTimer = useCallback(() => {
    if (running) {
      const remaining = endsAt
        ? Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
        : secondsLeft;
      setSecondsLeft(remaining);
      setRunning(false);
      setEndsAt(null);
      return;
    }

    const remaining =
      secondsLeft > 0 ? secondsLeft : POMODORO_PRESETS[mode].minutes * 60;
    setSecondsLeft(remaining);
    setEndsAt(Date.now() + remaining * 1000);
    setRunning(true);
    setDockOpen(true);
  }, [running, endsAt, secondsLeft, mode, setDockOpen]);

  const skipSession = useCallback(() => {
    const nextMode: PomodoroMode =
      mode === "focus"
        ? (completedSessions + 1) % 4 === 0
          ? "long"
          : "short"
        : "focus";
    switchMode(nextMode);
  }, [mode, completedSessions, switchMode]);

  const startFocusForGoal = useCallback(
    (goal?: string) => {
      if (goal !== undefined) {
        setSessionGoal(goal);
      }
      const nextSeconds =
        mode === "focus" && secondsLeft > 0
          ? secondsLeft
          : POMODORO_PRESETS.focus.minutes * 60;
      setMode("focus");
      setSecondsLeft(nextSeconds);
      setEndsAt(Date.now() + nextSeconds * 1000);
      setRunning(true);
      setDockOpen(true);
    },
    [mode, secondsLeft, setSessionGoal, setDockOpen]
  );

  const value = useMemo<PomodoroContextValue>(() => {
    const totalSeconds = POMODORO_PRESETS[mode].minutes * 60;
    const progressRatio =
      totalSeconds > 0 ? (totalSeconds - secondsLeft) / totalSeconds : 0;
    const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
    const ss = String(secondsLeft % 60).padStart(2, "0");
    const cycleProgress = mode === "long" ? 4 : completedSessions % 4;
    const catMood: "idle" | "focus" | "break" =
      mode === "focus" ? (running ? "focus" : "idle") : "break";

    return {
      mode,
      secondsLeft,
      running,
      completedSessions,
      sessionGoal,
      dockOpen,
      mm,
      ss,
      progressRatio,
      cycleProgress,
      catMood,
      setSessionGoal,
      setDockOpen,
      switchMode,
      resetTimer,
      toggleTimer,
      skipSession,
      startFocusForGoal,
    };
  }, [
    mode,
    secondsLeft,
    running,
    completedSessions,
    sessionGoal,
    dockOpen,
    setSessionGoal,
    setDockOpen,
    switchMode,
    resetTimer,
    toggleTimer,
    skipSession,
    startFocusForGoal,
  ]);

  return (
    <PomodoroContext.Provider value={value}>
      {children}
    </PomodoroContext.Provider>
  );
}

export function usePomodoro(): PomodoroContextValue {
  const ctx = useContext(PomodoroContext);
  if (!ctx) {
    throw new Error("usePomodoro must be used within a PomodoroProvider");
  }
  return ctx;
}
