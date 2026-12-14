import {
  type FormEvent,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ExternalLink,
  Eye,
  Headphones,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { isValidYoutubeId } from "@shared/professorPortal";
import { useDataSaver } from "@/contexts/DataSaverContext";

const URL_STORAGE_KEY = "gita_study_ambience_url_v1";
const VOLUME_STORAGE_KEY = "gita_study_ambience_vol_v1";

export type BackdropDimLevel = "clear" | "soft" | "dark";

const STUDY_AMBIENCE_PRESETS = [
  {
    label: "فيديو المذاكرة المقترح",
    url: "https://www.youtube.com/watch?v=PDeaLLkxSGE",
  },
  {
    label: "Lofi هادئ للمذاكرة",
    url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
  },
  {
    label: "صوت مطر للتركيز",
    url: "https://www.youtube.com/watch?v=mPZkdNFkNps",
  },
] as const;

export function extractYoutubeVideoId(raw: string): string | null {
  try {
    const value = raw.trim();
    if (!value) return null;
    if (isValidYoutubeId(value)) return value;

    const url = new URL(
      /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`
    );
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (
      ![
        "youtube.com",
        "m.youtube.com",
        "music.youtube.com",
        "youtu.be",
      ].includes(host)
    ) {
      return null;
    }

    let candidate = "";
    if (host === "youtu.be") {
      candidate = url.pathname.split("/").filter(Boolean)[0] ?? "";
    } else {
      candidate = url.searchParams.get("v") ?? "";
      if (!candidate) {
        const parts = url.pathname.split("/").filter(Boolean);
        if (["embed", "shorts", "live"].includes(parts[0] ?? "")) {
          candidate = parts[1] ?? "";
        }
      }
    }

    return isValidYoutubeId(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

export interface YoutubeAmbienceController {
  url: string;
  setUrl: (value: string) => void;
  videoId: string | null;
  activeVideoId: string | null;
  active: boolean;
  playing: boolean;
  muted: boolean;
  volume: number;
  dimLevel: BackdropDimLevel;
  clockMinimized: boolean;
  error: string;
  embedSrc: string;
  iframeRef: RefObject<HTMLIFrameElement | null>;
  activateVideo: (targetUrl: string) => void;
  stopVideo: () => void;
  togglePlayVideo: () => void;
  toggleMute: () => void;
  changeVolume: (nextVol: number) => void;
  cycleDimLevel: () => void;
  setClockMinimized: (minimized: boolean) => void;
  handleIframeLoad: () => void;
  clearError: () => void;
}

export function useYoutubeAmbienceController(): YoutubeAmbienceController {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const [url, setUrlState] = useState(() => {
    try {
      return localStorage.getItem(URL_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [active, setActive] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(VOLUME_STORAGE_KEY));
      return Number.isFinite(saved) && saved >= 5 && saved <= 100 ? saved : 75;
    } catch {
      return 75;
    }
  });
  const [dimLevel, setDimLevel] = useState<BackdropDimLevel>("soft");
  const [clockMinimized, setClockMinimized] = useState(false);
  const [error, setError] = useState("");

  const videoId = useMemo(() => extractYoutubeVideoId(url), [url]);

  useEffect(() => {
    try {
      localStorage.setItem(URL_STORAGE_KEY, url);
    } catch {}
  }, [url]);

  useEffect(() => {
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
    } catch {}
  }, [volume]);

  const sendPlayerCommand = useCallback(
    (func: string, args: Array<string | number> = []) => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      const payload = JSON.stringify({ event: "command", func, args });
      try {
        win.postMessage(payload, "https://www.youtube.com");
      } catch {}
      try {
        win.postMessage(payload, "https://www.youtube-nocookie.com");
      } catch {}
    },
    []
  );

  const originParam =
    typeof window !== "undefined" && window.location?.origin
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : "";

  // Real YouTube embed URL with native controls, audio enabled, and JS API active
  const embedSrc =
    active && activeVideoId
      ? `https://www.youtube.com/embed/${activeVideoId}?autoplay=1&mute=0&controls=1&rel=0&modestbranding=1&playsinline=1&loop=1&playlist=${activeVideoId}&enablejsapi=1${originParam}`
      : "";

  const activateVideo = useCallback((targetUrl: string) => {
    const extracted = extractYoutubeVideoId(targetUrl);
    if (!extracted) {
      setError("أدخل رابط يوتيوب صحيحاً بصيغة youtube.com أو youtu.be.");
      return;
    }
    setUrlState(targetUrl);
    setError("");
    setMuted(false);
    setPlaying(true);
    setActiveVideoId(extracted);
    setActive(true);
  }, []);

  const stopVideo = useCallback(() => {
    setActive(false);
    setActiveVideoId(null);
    setPlaying(false);
    setClockMinimized(false);
  }, []);

  const togglePlayVideo = useCallback(() => {
    if (!active) return;
    if (playing) {
      sendPlayerCommand("pauseVideo");
      setPlaying(false);
    } else {
      sendPlayerCommand("playVideo");
      setPlaying(true);
    }
  }, [active, playing, sendPlayerCommand]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (next) {
        sendPlayerCommand("mute");
      } else {
        sendPlayerCommand("unMute");
        sendPlayerCommand("setVolume", [volume]);
      }
      return next;
    });
  }, [sendPlayerCommand, volume]);

  const changeVolume = useCallback(
    (nextVol: number) => {
      setVolume(nextVol);
      if (nextVol <= 0) {
        setMuted(true);
        sendPlayerCommand("mute");
      } else {
        if (muted) setMuted(false);
        sendPlayerCommand("unMute");
        sendPlayerCommand("setVolume", [nextVol]);
      }
    },
    [muted, sendPlayerCommand]
  );

  const cycleDimLevel = useCallback(() => {
    setDimLevel((prev) =>
      prev === "soft" ? "clear" : prev === "clear" ? "dark" : "soft"
    );
  }, []);

  const handleIframeLoad = useCallback(() => {
    window.setTimeout(() => {
      sendPlayerCommand("playVideo");
      if (muted) {
        sendPlayerCommand("mute");
      } else {
        sendPlayerCommand("unMute");
        sendPlayerCommand("setVolume", [volume]);
      }
    }, 300);
  }, [muted, volume, sendPlayerCommand]);

  const setUrl = useCallback((value: string) => {
    setUrlState(value);
    setError("");
  }, []);

  const clearError = useCallback(() => setError(""), []);

  return {
    url,
    setUrl,
    videoId,
    activeVideoId,
    active,
    playing,
    muted,
    volume,
    dimLevel,
    clockMinimized,
    error,
    embedSrc,
    iframeRef,
    activateVideo,
    stopVideo,
    togglePlayVideo,
    toggleMute,
    changeVolume,
    cycleDimLevel,
    setClockMinimized,
    handleIframeLoad,
    clearError,
  };
}

/**
 * Renders the actual live interactive YouTube player directly behind the Pomodoro clock stage.
 * Leaves YouTube's bottom player controls (timeline seek bar, volume, HD quality, play/pause)
 * completely unobstructed and clickable just like on youtube.com.
 */
export function YoutubeStageBackdrop({
  controller,
}: {
  controller: YoutubeAmbienceController;
}) {
  if (!controller.active || !controller.embedSrc || !controller.activeVideoId) {
    return null;
  }

  const scrimGradient =
    controller.dimLevel === "clear"
      ? "radial-gradient(circle at 50% 42%, rgba(2,6,23,0.18) 0%, rgba(2,6,23,0.05) 100%)"
      : controller.dimLevel === "dark"
        ? "radial-gradient(circle at 50% 42%, rgba(2,6,23,0.68) 0%, rgba(2,6,23,0.56) 100%)"
        : "radial-gradient(circle at 50% 42%, rgba(2,6,23,0.42) 0%, rgba(2,6,23,0.25) 100%)";

  return (
    <div className="absolute inset-0 z-0 overflow-hidden rounded-3xl bg-slate-950">
      <iframe
        ref={controller.iframeRef}
        key={controller.activeVideoId}
        src={controller.embedSrc}
        onLoad={controller.handleIframeLoad}
        title="مشغل يوتيوب خلف مؤقت البومودورو"
        className="h-full w-full border-0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
      {/* Non-blocking contrast vignette above the bottom 64px YouTube control bar */}
      {!controller.clockMinimized && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 bottom-16 transition-opacity duration-300"
          style={{ background: scrimGradient }}
        />
      )}
    </div>
  );
}

export default function YoutubeAmbience({
  controller: externalController,
}: {
  controller?: YoutubeAmbienceController;
} = {}) {
  const { dataSaverEnabled } = useDataSaver();
  const internalController = useYoutubeAmbienceController();
  const yt = externalController ?? internalController;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    yt.activateVideo(yt.url);
  };

  return (
    <>
      {/* Fallback backdrop if rendered standalone without StudyNow's stage */}
      {!externalController && <YoutubeStageBackdrop controller={yt} />}

      <div
        className="relative z-10 rounded-2xl border p-3.5 shadow-sm backdrop-blur-md sm:p-4 space-y-3"
        style={{
          backgroundColor: "var(--bg-secondary)",
          borderColor: "var(--border-color)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-color)",
                color: "#ef4444",
              }}
            >
              <Headphones className="h-4 w-4" />
            </span>
            <div>
              <p
                className="text-sm font-black mb-0"
                style={{ color: "var(--text-primary)" }}
              >
                خلفية يوتيوب للمذاكرة فقط (تعمل مباشرة خلف الساعة)
              </p>
              <p
                className="text-[11px] font-bold mb-0"
                style={{ color: "var(--text-muted)" }}
              >
                يشتغل الفيديو بالصوت والصورة خلف المؤقت مع تحكم يوتيوب الكامل بالشريط والجودة
              </p>
            </div>
          </div>

          {yt.active && yt.activeVideoId && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={yt.togglePlayVideo}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-black transition-colors"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                }}
              >
                {yt.playing ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
                <span>{yt.playing ? "إيقاف الفيديو" : "تشغيل الفيديو"}</span>
              </button>

              <button
                type="button"
                onClick={yt.toggleMute}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-black transition-colors"
                style={{
                  backgroundColor: yt.muted
                    ? "var(--bg-cards)"
                    : "var(--accent-primary)",
                  borderColor: yt.muted ? "var(--border-color)" : "transparent",
                  color: yt.muted ? "var(--text-primary)" : "#ffffff",
                }}
                aria-label={yt.muted ? "تشغيل صوت الفيديو" : "كتم صوت الفيديو"}
              >
                {yt.muted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
                <span>{yt.muted ? "الصوت مكتوم" : "الصوت شغّال"}</span>
              </button>

              <button
                type="button"
                onClick={yt.cycleDimLevel}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-colors"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-secondary)",
                }}
                title="درجة وضوح الفيديو خلف الساعة"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>
                  {yt.dimLevel === "clear"
                    ? "فيديو ساطع"
                    : yt.dimLevel === "soft"
                      ? "تعتيم خفيف"
                      : "تعتيم عالي"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => yt.setClockMinimized(!yt.clockMinimized)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-colors"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-color)",
                  color: "var(--accent-primary)",
                }}
                title="تصغير الساعة لزاوية الفيديو للتحكم الكامل بيوتيوب"
              >
                {yt.clockMinimized ? (
                  <Maximize2 className="h-3.5 w-3.5" />
                ) : (
                  <Minimize2 className="h-3.5 w-3.5" />
                )}
                <span>
                  {yt.clockMinimized ? "تكبير الساعة" : "تصغير الساعة"}
                </span>
              </button>

              <button
                type="button"
                onClick={yt.stopVideo}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors hover:text-red-500"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-muted)",
                }}
                aria-label="إغلاق فيديو الخلفية"
                title="إغلاق الفيديو"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* URL Input Form */}
        <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            inputMode="url"
            value={yt.url}
            onChange={(event) => yt.setUrl(event.target.value)}
            placeholder="https://www.youtube.com/watch?v=PDeaLLkxSGE"
            aria-label="رابط فيديو يوتيوب خلف الساعة"
            dir="ltr"
            className="h-11 min-w-0 flex-1 rounded-xl border px-3.5 text-left text-sm font-medium outline-none transition focus:ring-2 focus:ring-sky-400"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-color)",
              color: "var(--text-primary)",
            }}
          />
          <button
            type="submit"
            disabled={!yt.videoId}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-black text-white shadow-sm transition disabled:cursor-not-allowed disabled:opacity-45"
            style={{ background: "var(--button-gradient)" }}
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>
              {yt.active && yt.activeVideoId === yt.videoId
                ? "إعادة تشغيل خلف الساعة"
                : "تشغيل الفيديو خلف الساعة"}
            </span>
          </button>
        </form>

        {/* Quick 1-Click Study Ambience Presets + Live Volume Slider */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1 text-[11px] font-black pl-1"
              style={{ color: "var(--text-muted)" }}
            >
              <Sparkles
                className="h-3 w-3"
                style={{ color: "var(--accent-primary)" }}
              />
              تشغيل سريع:
            </span>
            {STUDY_AMBIENCE_PRESETS.map((preset) => {
              const presetId = extractYoutubeVideoId(preset.url);
              const isSelected = yt.active && yt.activeVideoId === presetId;
              return (
                <button
                  key={preset.url}
                  type="button"
                  onClick={() => yt.activateVideo(preset.url)}
                  className="rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors"
                  style={
                    isSelected
                      ? {
                          background: "var(--button-gradient)",
                          borderColor: "transparent",
                          color: "#ffffff",
                        }
                      : {
                          backgroundColor: "var(--bg-cards)",
                          borderColor: "var(--border-color)",
                          color: "var(--text-secondary)",
                        }
                  }
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {yt.active && (
            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="ambience-volume-slider"
                className="text-[11px] font-bold"
                style={{ color: "var(--text-muted)" }}
              >
                الصوت {yt.muted ? 0 : yt.volume}%
              </label>
              <input
                id="ambience-volume-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={yt.muted ? 0 : yt.volume}
                onChange={(e) => yt.changeVolume(Number(e.target.value))}
                className="h-2 w-24 accent-sky-600 cursor-pointer"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p
            role="status"
            className="text-[11px] font-bold mb-0"
            style={{ color: yt.error ? "#dc2626" : "var(--text-muted)" }}
          >
            {yt.error
              ? yt.error
              : yt.active
                ? "الفيديو يعمل خلف الساعة مباشرة — يمكنك التقديم والتأخير وتغيير الجودة من شريط يوتيوب أسفل الساعة."
                : dataSaverEnabled
                  ? "وضع توفير البيانات مفعّل: لن يُحمّل الفيديو إلا بعد الضغط على تشغيل الفيديو خلف الساعة."
                  : "الصق أي رابط يوتيوب واضغط «تشغيل الفيديو خلف الساعة» ليشتغل بالصوت والصورة وراء المؤقت."}
          </p>
          {yt.videoId && (
            <a
              href={`https://www.youtube.com/watch?v=${yt.videoId}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-bold hover:underline"
              style={{ color: "var(--accent-primary)" }}
            >
              <span>فتح في يوتيوب</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>
    </>
  );
}
