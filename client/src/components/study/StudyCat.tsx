import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { AnimatePresence, m, useReducedMotion } from "@/lib/motion";

export type StudyCatMood = "idle" | "focus" | "break";

const MOOD_LABEL: Record<StudyCatMood, string> = {
  idle: "مشمش مستعد لجلسة مذاكرة جديدة",
  focus: "مشمش يذاكر ويدوّن الملاحظات معك",
  break: "مشمش يأخذ قيلولة الاستراحة",
};

const MOOD_SUBTITLE: Record<StudyCatMood, string> = {
  idle: "ربّت على مشمش أو اضغط ابدأ التركيز",
  focus: "تركيز عميق • النظارة جاهزة",
  break: "استرخِ قليلاً وجدّد طاقتك",
};

export default function StudyCat({ mood }: { mood: StudyCatMood }) {
  const prefersReduced = Boolean(useReducedMotion());
  const [purring, setPurring] = useState(false);

  const isFocus = mood === "focus";
  const isBreak = mood === "break";

  useEffect(() => {
    if (!purring) return;
    const timer = window.setTimeout(() => setPurring(false), 1800);
    return () => window.clearTimeout(timer);
  }, [purring]);

  return (
    <div
      role="group"
      aria-label={MOOD_LABEL[mood]}
      className="flex flex-col items-center gap-2.5 select-none"
    >
      <div className="relative">
        {/* Interactive Purr Heart Bubble */}
        <AnimatePresence>
          {purring && (
            <m.div
              key="purr-bubble"
              initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 8, scale: 0.9 }}
              animate={{ opacity: 1, y: -4, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.92 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-none absolute -top-3 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-black shadow-md flex items-center gap-1"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-color)",
                color: "var(--text-primary)",
              }}
            >
              <Heart className="h-3 w-3 fill-rose-500 text-rose-500" />
              <span>مشمش سعيد بوجودك!</span>
            </m.div>
          )}
        </AnimatePresence>

        <m.button
          type="button"
          onClick={() => setPurring(true)}
          whileTap={prefersReduced ? undefined : { scale: 0.97 }}
          aria-label="ربّت على القط مشمش رفيق المذاكرة"
          title="ربّت على مشمش"
          className="group relative block w-48 sm:w-52 md:w-56 rounded-3xl p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          <m.div
            animate={
              prefersReduced
                ? undefined
                : isFocus
                  ? { y: [0, -2.5, 0] }
                  : isBreak
                    ? { y: [0, 1.5, 0] }
                    : { y: [0, -1.8, 0] }
            }
            transition={
              prefersReduced
                ? undefined
                : {
                    duration: isFocus ? 2.1 : 3.8,
                    ease: "easeInOut",
                    repeat: Infinity,
                  }
            }
          >
            <svg
              viewBox="0 0 260 215"
              role="img"
              aria-labelledby="study-cat-title"
              className="h-auto w-full drop-shadow-md"
            >
              <title id="study-cat-title">{MOOD_LABEL[mood]}</title>
              <defs>
                <linearGradient id="catFurMain" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#f9be74" />
                  <stop offset="60%" stopColor="#f09d46" />
                  <stop offset="100%" stopColor="#d97d28" />
                </linearGradient>
                <linearGradient id="catFurBelly" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#fff7e8" />
                  <stop offset="100%" stopColor="#f9dfb8" />
                </linearGradient>
                <linearGradient id="deskWood" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#b57445" />
                  <stop offset="50%" stopColor="#cf8c58" />
                  <stop offset="100%" stopColor="#a8683b" />
                </linearGradient>
                <radialGradient id="lampGlow" cx="50%" cy="30%" r="65%">
                  <stop offset="0%" stopColor="#fde68a" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#fde68a" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Soft ambient backdrop halo */}
              <ellipse
                cx="130"
                cy="188"
                rx="102"
                ry="12"
                fill="#0284c7"
                opacity="0.13"
              />

              {/* Warm Study Lamp Cone when focusing */}
              {isFocus && (
                <polygon
                  points="44,44 12,170 128,170"
                  fill="url(#lampGlow)"
                />
              )}

              {/* Desk Lamp on Left */}
              <g>
                <path
                  d="M32 168 L32 82 Q32 52 56 48"
                  fill="none"
                  stroke="#475569"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <ellipse cx="32" cy="169" rx="14" ry="4" fill="#334155" />
                <path
                  d="M46 42 L68 54 L54 64 L38 52 Z"
                  fill={isFocus ? "#0284c7" : "#64748b"}
                />
                {isFocus && (
                  <circle cx="53" cy="56" r="5" fill="#fef08a" opacity="0.9" />
                )}
              </g>

              {/* Animated Ginger Striped Tail */}
              <m.g
                style={{ transformOrigin: "82px 146px" }}
                animate={
                  prefersReduced
                    ? undefined
                    : {
                        rotate: isFocus
                          ? [-9, 11, -9]
                          : isBreak
                            ? [-2, 3, -2]
                            : [-5, 6, -5],
                      }
                }
                transition={
                  prefersReduced
                    ? undefined
                    : {
                        duration: isFocus ? 1.6 : 3.4,
                        ease: "easeInOut",
                        repeat: Infinity,
                      }
                }
              >
                <path
                  d="M84 148 C54 144, 44 116, 58 98 C65 89, 76 96, 70 107 C64 118, 69 133, 86 138"
                  fill="none"
                  stroke="url(#catFurMain)"
                  strokeWidth="12"
                  strokeLinecap="round"
                />
                <path
                  d="M55 117 C59 115, 63 117, 65 120 M56 105 C60 103, 64 105, 66 108"
                  fill="none"
                  stroke="#c76a1c"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </m.g>

              {/* Cat Torso & Breathing Chest */}
              <m.g
                style={{ transformOrigin: "130px 150px" }}
                animate={
                  prefersReduced
                    ? undefined
                    : {
                        scaleY: isBreak ? [1, 1.035, 1] : [1, 1.018, 1],
                      }
                }
                transition={
                  prefersReduced
                    ? undefined
                    : {
                        duration: isBreak ? 3.2 : 2.4,
                        ease: "easeInOut",
                        repeat: Infinity,
                      }
                }
              >
                <path
                  d="M90 166 C88 126, 102 104, 130 104 C158 104, 172 126, 170 166 Z"
                  fill="url(#catFurMain)"
                />
                {/* Cream Chest Fur */}
                <path
                  d="M111 166 C111 134, 119 120, 130 120 C141 120, 149 134, 149 166 Z"
                  fill="url(#catFurBelly)"
                />
                {/* Cute Collar & Study Tag */}
                <path
                  d="M105 116 Q130 126 155 116"
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                />
                <circle cx="130" cy="124" r="4.5" fill="#fbbf24" stroke="#b45309" strokeWidth="1.2" />
              </m.g>

              {/* Cat Head Group (tilts gently in break / focus) */}
              <m.g
                style={{ transformOrigin: "130px 90px" }}
                animate={
                  prefersReduced
                    ? undefined
                    : isBreak
                      ? { y: [4, 6, 4], rotate: [-3, -1.5, -3] }
                      : isFocus
                        ? { rotate: [-1.2, 1.4, -1.2] }
                        : purring
                          ? { rotate: [-4, 4, -2, 0] }
                          : { rotate: [0, 0.8, 0] }
                }
                transition={
                  prefersReduced
                    ? undefined
                    : {
                        duration: purring ? 0.5 : isFocus ? 2.4 : 4,
                        ease: "easeInOut",
                        repeat: purring ? 0 : Infinity,
                      }
                }
              >
                {/* Left Ear */}
                <m.g
                  style={{ transformOrigin: "100px 62px" }}
                  animate={
                    prefersReduced
                      ? undefined
                      : { rotate: [0, 0, -5, 0, 0] }
                  }
                  transition={
                    prefersReduced
                      ? undefined
                      : { duration: 4.5, repeat: Infinity, ease: "easeInOut" }
                  }
                >
                  <path
                    d="M90 68 L84 31 L115 51 Z"
                    fill="url(#catFurMain)"
                    stroke="#cf7424"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path d="M93 62 L89 39 L109 52 Z" fill="#f7b7be" />
                </m.g>

                {/* Right Ear */}
                <m.g
                  style={{ transformOrigin: "160px 62px" }}
                  animate={
                    prefersReduced
                      ? undefined
                      : { rotate: [0, 4, 0, 0] }
                  }
                  transition={
                    prefersReduced
                      ? undefined
                      : { duration: 5.2, repeat: Infinity, ease: "easeInOut" }
                  }
                >
                  <path
                    d="M170 68 L176 31 L145 51 Z"
                    fill="url(#catFurMain)"
                    stroke="#cf7424"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path d="M167 62 L171 39 L151 52 Z" fill="#f7b7be" />
                </m.g>

                {/* Head Shape with Cheek Fluff */}
                <path
                  d="M86 84 C86 58, 105 45, 130 45 C155 45, 174 58, 174 84 C178 95, 170 112, 152 115 C144 117, 116 117, 108 115 C90 112, 82 95, 86 84 Z"
                  fill="url(#catFurMain)"
                  stroke="#d57b28"
                  strokeWidth="1.6"
                />

                {/* Tabby Forehead Stripes */}
                <path
                  d="M122 51 L124 62 M130 49 L130 64 M138 51 L136 62"
                  stroke="#c26418"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />

                {/* Soft Muzzle & Rosy Cheeks */}
                <ellipse cx="130" cy="95" rx="18" ry="12" fill="#fff7ea" />
                <ellipse cx="101" cy="94" rx="7" ry="4" fill="#f59e9e" opacity="0.45" />
                <ellipse cx="159" cy="94" rx="7" ry="4" fill="#f59e9e" opacity="0.45" />

                {/* Eyes: Break / Purring vs Active Blinking */}
                {isBreak || purring ? (
                  <g
                    fill="none"
                    stroke="#432c25"
                    strokeWidth="3"
                    strokeLinecap="round"
                  >
                    <path d="M103 82 Q111 89 119 82" />
                    <path d="M141 82 Q149 89 157 82" />
                  </g>
                ) : (
                  <m.g
                    style={{ transformOrigin: "130px 81px" }}
                    animate={
                      prefersReduced
                        ? undefined
                        : { scaleY: [1, 1, 1, 0.1, 1, 1] }
                    }
                    transition={
                      prefersReduced
                        ? undefined
                        : {
                            duration: 4.4,
                            times: [0, 0.44, 0.47, 0.5, 0.53, 1],
                            repeat: Infinity,
                          }
                    }
                  >
                    <m.g
                      animate={
                        prefersReduced || !isFocus
                          ? undefined
                          : { x: [-1.5, 1.6, -1.5], y: [1, 1.5, 1] }
                      }
                      transition={
                        prefersReduced || !isFocus
                          ? undefined
                          : { duration: 2.2, repeat: Infinity, ease: "easeInOut" }
                      }
                    >
                      {/* Left Eye */}
                      <ellipse cx="111" cy="81" rx="6.5" ry="7.2" fill="#36221c" />
                      <circle cx="108.8" cy="78.4" r="2.2" fill="#ffffff" />
                      <circle cx="113.2" cy="83.2" r="1" fill="#ffffff" opacity="0.8" />
                      {/* Right Eye */}
                      <ellipse cx="149" cy="81" rx="6.5" ry="7.2" fill="#36221c" />
                      <circle cx="146.8" cy="78.4" r="2.2" fill="#ffffff" />
                      <circle cx="151.2" cy="83.2" r="1" fill="#ffffff" opacity="0.8" />
                    </m.g>
                  </m.g>
                )}

                {/* Round Study Glasses in Focus Mode */}
                {isFocus && (
                  <g>
                    <circle
                      cx="111"
                      cy="82"
                      r="12.5"
                      fill="#bae6fd"
                      fillOpacity="0.16"
                      stroke="#15539e"
                      strokeWidth="2.4"
                    />
                    <circle
                      cx="149"
                      cy="82"
                      r="12.5"
                      fill="#bae6fd"
                      fillOpacity="0.16"
                      stroke="#15539e"
                      strokeWidth="2.4"
                    />
                    <path
                      d="M123.5 82 Q130 79 136.5 82"
                      fill="none"
                      stroke="#15539e"
                      strokeWidth="2.4"
                    />
                    <path
                      d="M104 75 L108 79 M142 75 L146 79"
                      stroke="#ffffff"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      opacity="0.7"
                    />
                  </g>
                )}

                {/* Pink Nose & Whiskers */}
                <path
                  d="M126 90 L134 90 L130 95 Z"
                  fill="#e06d70"
                  stroke="#b84c50"
                  strokeWidth="0.8"
                  strokeLinejoin="round"
                />
                <path
                  d={
                    isFocus
                      ? "M130 95 Q125 100 121 97 M130 95 Q135 100 139 97"
                      : "M130 95 Q124 102 119 97 M130 95 Q136 102 141 97"
                  }
                  fill="none"
                  stroke="#5b3d35"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
                {/* Whiskers */}
                <g stroke="#8c5332" strokeWidth="1.5" strokeLinecap="round" opacity="0.85">
                  <path d="M93 89 L72 85" />
                  <path d="M94 95 L71 96" />
                  <path d="M96 100 L75 105" />
                  <path d="M167 89 L188 85" />
                  <path d="M166 95 L189 96" />
                  <path d="M164 100 L185 105" />
                </g>
              </m.g>

              {/* Wooden Study Desk */}
              <rect
                x="20"
                y="166"
                width="220"
                height="13"
                rx="6.5"
                fill="url(#deskWood)"
              />
              <path
                d="M42 179h10v22H42zm166 0h10v22h-10z"
                fill="#8a522d"
              />

              {/* Open Study Notebook & Pencil on Desk */}
              <g>
                <path
                  d="M84 166 L94 146 L130 149 L130 166 Z"
                  fill="#ffffff"
                  stroke="#94a3b8"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path
                  d="M176 166 L166 146 L130 149 L130 166 Z"
                  fill="#f8fafc"
                  stroke="#94a3b8"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path
                  d="M97 154h23M95 160h25M138 154h22M138 160h24"
                  stroke="#7dd3fc"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </g>

              {/* Warm Tea / Coffee Mug on Right */}
              <g>
                <rect
                  x="194"
                  y="144"
                  width="22"
                  height="22"
                  rx="5"
                  fill="#0284c7"
                />
                <path
                  d="M216 149 C223 149, 223 160, 216 160"
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="3"
                />
                <rect x="196" y="146" width="18" height="3" rx="1.5" fill="#bae6fd" />
                {/* Rising Steam */}
                <m.path
                  d="M201 139 Q198 132 202 126 M209 139 Q212 132 208 125"
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  animate={
                    prefersReduced
                      ? undefined
                      : { opacity: [0.25, 0.75, 0.25], y: [0, -4, 0] }
                  }
                  transition={
                    prefersReduced
                      ? undefined
                      : { duration: 2.6, repeat: Infinity, ease: "easeInOut" }
                  }
                />
              </g>

              {/* Animated Cat Paws (Typing/Writing in Focus, Resting in Idle/Break) */}
              <m.g
                animate={
                  prefersReduced || !isFocus
                    ? undefined
                    : { y: [0, -4, 0] }
                }
                transition={
                  prefersReduced || !isFocus
                    ? undefined
                    : { duration: 0.55, repeat: Infinity, ease: "easeInOut" }
                }
              >
                <ellipse
                  cx="108"
                  cy="163"
                  rx="11"
                  ry="6.5"
                  fill="#fff3dc"
                  stroke="#d9822b"
                  strokeWidth="1.6"
                />
                <path
                  d="M104 163v3M108 163.5v3M112 163v3"
                  stroke="#d9822b"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
              </m.g>

              <m.g
                animate={
                  prefersReduced || !isFocus
                    ? undefined
                    : { y: [-3.5, 0, -3.5] }
                }
                transition={
                  prefersReduced || !isFocus
                    ? undefined
                    : { duration: 0.55, repeat: Infinity, ease: "easeInOut" }
                }
              >
                <ellipse
                  cx="152"
                  cy="163"
                  rx="11"
                  ry="6.5"
                  fill="#fff3dc"
                  stroke="#d9822b"
                  strokeWidth="1.6"
                />
                <path
                  d="M148 163v3M152 163.5v3M156 163v3"
                  stroke="#d9822b"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
              </m.g>

              {/* Floating Focus Sparkles */}
              {isFocus && (
                <m.g
                  animate={
                    prefersReduced
                      ? undefined
                      : { opacity: [0.4, 1, 0.4], scale: [0.92, 1.06, 0.92] }
                  }
                  transition={
                    prefersReduced
                      ? undefined
                      : { duration: 2, repeat: Infinity, ease: "easeInOut" }
                  }
                  style={{ transformOrigin: "194px 48px" }}
                >
                  <path
                    d="M194 36 L197 44 L205 47 L197 50 L194 58 L191 50 L183 47 L191 44 Z"
                    fill="#f59e0b"
                  />
                  <circle cx="212" cy="34" r="2.5" fill="#38bdf8" />
                </m.g>
              )}

              {/* Floating Sleep Zzz in Break Mode */}
              {isBreak && (
                <m.g
                  fill="#0284c7"
                  fontWeight="900"
                  fontSize="15"
                  animate={
                    prefersReduced
                      ? undefined
                      : { opacity: [0.35, 0.95, 0.35], y: [2, -5, 2] }
                  }
                  transition={
                    prefersReduced
                      ? undefined
                      : { duration: 2.8, repeat: Infinity, ease: "easeInOut" }
                  }
                >
                  <text x="184" y="58">z</text>
                  <text x="195" y="45" fontSize="18">Z</text>
                  <text x="209" y="31" fontSize="21">Z</text>
                </m.g>
              )}
            </svg>
          </m.div>
        </m.button>
      </div>

      <div className="text-center space-y-0.5">
        <span
          className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-black shadow-sm"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-color)",
            color: "var(--text-primary)",
          }}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isFocus
                ? "bg-emerald-500"
                : isBreak
                  ? "bg-amber-400"
                  : "bg-sky-500"
            }`}
          />
          {MOOD_LABEL[mood]}
        </span>
        <p
          className="text-[11px] font-bold"
          style={{ color: "var(--text-muted)" }}
        >
          {MOOD_SUBTITLE[mood]}
        </p>
      </div>
    </div>
  );
}
