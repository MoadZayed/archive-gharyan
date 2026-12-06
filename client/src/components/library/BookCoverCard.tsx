import { BookOpen, FileStack, GraduationCap } from "lucide-react";
import {
  m,
  getStaggerDelay,
  MOTION_DURATION,
  MOTION_EASE,
  slideVariants,
  useReducedMotion,
} from "@/lib/motion";
import { getBookCoverCssVars } from "@shared/libraryCatalog";

export interface LibraryBookSubject {
  id: string;
  code: string;
  name: string;
  semester: string | null;
  doctorName: string | null;
  totalFilesCount: number;
  reviewedCount: number;
  unopenedCount: number;
  hasNew: boolean;
  progressPercent: number;
}

interface BookCoverCardProps {
  subject: LibraryBookSubject;
  index: number;
  onOpen: (subjectId: string) => void;
}

export default function BookCoverCard({
  subject,
  index,
  onOpen,
}: BookCoverCardProps) {
  const prefersReduced = Boolean(useReducedMotion());
  const themeVars = getBookCoverCssVars(subject.code || subject.name);

  return (
    <m.article
      initial={prefersReduced ? false : "hidden"}
      animate="visible"
      variants={slideVariants}
      transition={{
        duration: MOTION_DURATION.base,
        ease: MOTION_EASE,
        delay: getStaggerDelay(index, prefersReduced),
      }}
      whileHover={prefersReduced ? undefined : { y: -4 }}
      whileTap={prefersReduced ? undefined : { scale: 0.985 }}
      onClick={() => onOpen(subject.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(subject.id);
        }
      }}
      aria-label={`فتح كتاب مادة ${subject.name}`}
      dir="rtl"
      className="group relative overflow-hidden rounded-[1.6rem] border cursor-pointer flex flex-col justify-between min-h-[228px] p-5 pr-7 shadow-sm transition-shadow hover:shadow-xl focus:outline-none focus:ring-2 focus:ring-primary"
      style={{
        background: themeVars.coverBg,
        borderColor: "var(--border-color)",
        color: "var(--text-primary)",
      }}
    >
      {/* RTL Book Spine & Subtle Hinge Crease */}
      <div
        aria-hidden="true"
        className="absolute top-0 bottom-0 right-0 w-3"
        style={{ background: themeVars.spineBg }}
      />
      <div
        aria-hidden="true"
        className="absolute top-0 bottom-0 right-3 w-[1px] opacity-25"
        style={{ backgroundColor: "var(--border-color)" }}
      />

      {/* Top Row: Course Code + "جديد" Unopened Dot */}
      <div className="flex items-start justify-between gap-2">
        <span
          dir="ltr"
          className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-black tracking-wide border"
          style={{
            backgroundColor: themeVars.badgeBg,
            borderColor: "var(--border-color)",
            color: themeVars.accentColor,
          }}
        >
          {subject.code}
        </span>

        {subject.hasNew && (
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black border"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-color)",
              color: themeVars.accentColor,
            }}
            title={`${subject.unopenedCount} محتوى لم تفتحه بعد`}
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: themeVars.spineBg }}
            />
            جديد
          </span>
        )}
      </div>

      {/* Center: Subject Title & Doctor */}
      <div className="my-4 space-y-1.5">
        <h2
          className="text-xl md:text-2xl font-black leading-snug line-clamp-2"
          style={{ color: "var(--text-primary)" }}
        >
          {subject.name}
        </h2>

        <div
          className="flex items-center gap-1.5 text-xs font-bold truncate"
          style={{ color: "var(--text-muted)" }}
        >
          {subject.doctorName ? (
            <>
              <GraduationCap
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: themeVars.accentColor }}
              />
              <span className="truncate">{subject.doctorName}</span>
            </>
          ) : (
            <>
              <BookOpen
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: themeVars.accentColor }}
              />
              <span>{subject.semester || "أرشيف المادة"}</span>
            </>
          )}
        </div>
      </div>

      {/* Bottom: File Count & Review Progress Bar */}
      <div
        className="pt-3 border-t space-y-2"
        style={{ borderColor: "var(--border-color)" }}
      >
        <div className="flex items-center justify-between text-xs font-bold">
          <span
            className="inline-flex items-center gap-1"
            style={{ color: "var(--text-secondary)" }}
          >
            <FileStack className="w-3.5 h-3.5" />
            {subject.totalFilesCount === 0
              ? "لا ملفات بعد"
              : `${subject.totalFilesCount} ${
                  subject.totalFilesCount <= 10 ? "ملفات" : "ملفاً"
                }`}
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            مراجعة {subject.reviewedCount}/{subject.totalFilesCount} (
            {subject.progressPercent}%)
          </span>
        </div>

        <div
          className="w-full h-2 rounded-full overflow-hidden"
          style={{ backgroundColor: "var(--bg-secondary)" }}
          role="progressbar"
          aria-valuenow={subject.progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`تقدّم المراجعة في ${subject.name}`}
        >
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${subject.progressPercent}%`,
              background: themeVars.spineBg,
            }}
          />
        </div>
      </div>
    </m.article>
  );
}
