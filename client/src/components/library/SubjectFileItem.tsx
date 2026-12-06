import {
  CheckCircle2,
  Circle,
  Download,
  Eye,
  Flag,
  GraduationCap,
  HardDrive,
  Link2,
  Loader2,
  Play,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import YoutubeFacadePlayer from "@/components/YoutubeFacadePlayer";
import { formatFileSizeAr } from "@shared/libraryCatalog";

const FILE_TYPE_AR: Record<string, string> = {
  exam_mid: "امتحان نصفي",
  exam_final: "امتحان نهائي",
  summary: "ملخص / شيت",
  curriculum: "منهج المادة",
};

export interface SubjectContentItem {
  id: number;
  fileName: string;
  rawFileName: string;
  fileType: string;
  subject: string;
  courseCode?: string | null;
  doctorName?: string | null;
  year: number;
  semester?: string | null;
  academicYear?: string | null;
  description?: string | null;
  lectureNumber?: number | null;
  fileSize: number;
  fileUrl: string;
  mimeType: string;
  views: number;
  downloads: number;
  source: string;
  uploaderRole: string;
  kind: "file" | "video";
  youtubeId: string | null;
  professorNote: string | null;
  professorNoteVersion: number;
  seenNoteVersion: number;
  doctorDisplayBadge: string | null;
  uploadedByStudentID: number;
  isViewed: boolean;
  isReviewed: boolean;
  isFavorite: boolean;
  createdAt: string;
}

interface SubjectFileItemProps {
  item: SubjectContentItem;
  subjectId: string;
  currentStudentId?: number;
  isTogglingReview: boolean;
  isDownloading: boolean;
  onPreview: (item: SubjectContentItem) => void;
  onDownload: (item: SubjectContentItem) => void;
  onToggleReviewed: (item: SubjectContentItem) => void;
  onReport: (item: SubjectContentItem) => void;
  onVideoActivated: (item: SubjectContentItem) => void;
}

export default function SubjectFileItem({
  item,
  subjectId,
  currentStudentId,
  isTogglingReview,
  isDownloading,
  onPreview,
  onDownload,
  onToggleReviewed,
  onReport,
  onVideoActivated,
}: SubjectFileItemProps) {
  const isProfessorContent =
    item.source === "professor" || item.uploaderRole === "professor";
  const isVideo = item.kind === "video";
  const sizeText = formatFileSizeAr(item.fileSize, item.kind);
  const canReport = currentStudentId !== item.uploadedByStudentID;

  const handleCopyShareLink = async () => {
    const shareUrl = `${window.location.origin}/subject/${encodeURIComponent(
      subjectId
    )}?file=${item.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("تم نسخ رابط الملف — سيفتح مباشرة بعد تسجيل الدخول");
    } catch {
      toast.error("تعذّر نسخ الرابط تلقائياً");
    }
  };

  return (
    <article
      dir="rtl"
      className="rounded-2xl border p-4 md:p-5 space-y-3.5 transition-colors"
      style={{
        backgroundColor: "var(--bg-cards)",
        borderColor: item.isReviewed
          ? "var(--accent-primary)"
          : "var(--border-color)",
      }}
    >
      {/* Top Meta Badges */}
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex flex-wrap items-center gap-1.5">
          {isProfessorContent && item.doctorDisplayBadge && (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black border"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-color)",
                color: "var(--accent-primary)",
              }}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              {item.doctorDisplayBadge}
            </span>
          )}

          <span
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold"
            style={{
              backgroundColor: "var(--bg-secondary)",
              color: "var(--text-secondary)",
            }}
          >
            {isVideo && <Video className="w-3.5 h-3.5" />}
            {isVideo
              ? "محاضرة مرئية"
              : FILE_TYPE_AR[item.fileType] || "ملف دراسي"}
          </span>

          {item.lectureNumber && (
            <span
              className="inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-bold border"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-color)",
                color: "var(--text-muted)",
              }}
            >
              محاضرة {item.lectureNumber}
            </span>
          )}

          {!item.isViewed && (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black"
              style={{
                backgroundColor: "var(--bg-secondary)",
                color: "var(--accent-primary)",
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--accent-primary)" }}
              />
              جديد
            </span>
          )}
        </div>

        {/* Always-visible File Size before download */}
        <span
          dir="ltr"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black border shrink-0"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderColor: "var(--border-color)",
            color: "var(--text-primary)",
          }}
          title="حجم الملف قبل التحميل"
        >
          <HardDrive className="w-3.5 h-3.5" style={{ color: "var(--accent-primary)" }} />
          {sizeText}
        </span>
      </div>

      {/* Persistent Professor Note at Top of Item */}
      {isProfessorContent && item.professorNote && (
        <div
          className="p-3.5 rounded-xl border"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderColor: "var(--border-color)",
          }}
        >
          <p
            className="text-xs font-black mb-1"
            style={{ color: "var(--accent-primary)" }}
          >
            رسالة الدكتور للطلاب:
          </p>
          <p
            className="text-xs md:text-sm font-bold whitespace-pre-wrap break-words leading-relaxed"
            style={{ color: "var(--text-primary)" }}
          >
            {item.professorNote}
          </p>
        </div>
      )}

      {/* Title & Subtitle */}
      <div>
        <h3
          className="font-black text-base md:text-lg leading-snug"
          style={{ color: "var(--text-primary)" }}
        >
          {item.fileName}
        </h3>
        <div
          className="flex flex-wrap items-center gap-2.5 mt-1 text-xs font-bold"
          style={{ color: "var(--text-muted)" }}
        >
          <span>السنة: {item.year}</span>
          {!isProfessorContent && item.doctorName && (
            <span>• د. {item.doctorName}</span>
          )}
        </div>
      </div>

      {/* Inline Facade Player for Professor Videos (Data-Saver & Privacy Safe) */}
      {isVideo && item.youtubeId && (
        <div className="pt-1">
          <YoutubeFacadePlayer
            youtubeId={item.youtubeId}
            title={item.fileName}
            onActivate={() => onVideoActivated(item)}
          />
        </div>
      )}

      {/* Action Bar: Review Toggle + Preview/Download + Copy Share Link + Report */}
      <div
        className="pt-3 border-t flex flex-wrap items-center justify-between gap-2"
        style={{ borderColor: "var(--border-color)" }}
      >
        {/* "راجعتها" Checklist Button */}
        <button
          type="button"
          disabled={isTogglingReview}
          onClick={() => onToggleReviewed(item)}
          aria-pressed={item.isReviewed}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs md:text-sm font-black border transition-all cursor-pointer"
          style={
            item.isReviewed
              ? {
                  background: "var(--button-gradient)",
                  borderColor: "transparent",
                  color: "#ffffff",
                }
              : {
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                }
          }
        >
          {isTogglingReview ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : item.isReviewed ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <Circle className="w-4 h-4" />
          )}
          <span>{item.isReviewed ? "تمت مراجعتها ✓" : "راجعتها"}</span>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isVideo ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onPreview(item)}
                className="rounded-xl font-bold gap-1.5"
                style={{ borderColor: "var(--border-color)" }}
              >
                <Eye className="w-4 h-4" />
                معاينة
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isDownloading}
                onClick={() => onDownload(item)}
                className="rounded-xl font-black text-white gap-1.5"
                style={{ background: "var(--button-gradient)" }}
              >
                {isDownloading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>تنزيل ({sizeText})</span>
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onPreview(item)}
              className="rounded-xl font-bold gap-1.5"
              style={{ borderColor: "var(--border-color)" }}
            >
              <Play className="w-4 h-4" />
              شاشة كاملة
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={handleCopyShareLink}
            aria-label="نسخ رابط الملف"
            title="نسخ رابط الملف"
            className="rounded-xl w-9 h-9"
            style={{ borderColor: "var(--border-color)" }}
          >
            <Link2 className="w-4 h-4" />
          </Button>

          {canReport && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => onReport(item)}
              aria-label="إبلاغ عن الملف"
              title="إبلاغ"
              className="rounded-xl w-9 h-9"
              style={{
                borderColor: "var(--border-color)",
                color: "var(--accent-primary)",
              }}
            >
              <Flag className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
