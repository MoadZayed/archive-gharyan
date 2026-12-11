import { useState, useRef } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  Upload as UploadIcon,
  Loader2,
  FileIcon,
  X,
  AlertCircle,
  Video,
  CheckCircle2,
  GraduationCap,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import axios from "axios";
import { cn } from "@/lib/utils";
import {
  evaluateExamUploadPolicy,
  formatAcademicTermAr,
  isCurrentTermExamMatch,
  isExamFileType,
  PAST_EXAM_CONFIRMATION_TEXT,
} from "@shared/examPolicy";
import {
  buildYoutubeThumbnailUrl,
  extractStrictYoutubeId,
  MAX_PROFESSOR_NOTE_LENGTH,
  MAX_PROFESSOR_VIDEO_TITLE_LENGTH,
  validateProfessorNote,
} from "@shared/professorPortal";

export default function ProfessorUpload() {
  const [, navigate] = useLocation();
  const { user } = useAuth({ redirectOnUnauthenticated: true });
  useDocumentTitle("نشر محتوى دراسي");

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<"file" | "video">("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [videoTitle, setVideoTitle] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [fileType, setFileType] = useState("summary");
  const [subject, setSubject] = useState("");
  const [year, setYear] = useState(new Date().getFullYear().toString());
  const [semester, setSemester] = useState("");
  const [academicYear, setAcademicYear] = useState("2024-2025");
  const [lectureNumber, setLectureNumber] = useState("");
  const [description, setDescription] = useState("");
  const [professorNote, setProfessorNote] = useState("");
  const [confirmPastExam, setConfirmPastExam] = useState(false);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const profMeQuery = trpc.professor.me.useQuery(undefined, {
    enabled: user?.role === "professor",
  });
  const examPolicyQuery = trpc.settings.getExamPolicy.useQuery();

  const createIntentMutation = trpc.files.createUploadIntent.useMutation();
  const finalizeMutation = trpc.files.finalizeUpload.useMutation({
    onSuccess: () => {
      toast.success("تم نشر الملف مباشرة لطلاب المادة");
      navigate("/professor/files");
    },
    onError: (err) => {
      toast.error(err.message || "فشل نشر الملف");
      setIsUploading(false);
    },
  });

  const publishVideoMutation = trpc.professor.publishVideo.useMutation({
    onSuccess: () => {
      toast.success("تم نشر المحاضرة المرئية مباشرة لطلاب المادة");
      navigate("/professor/files");
    },
    onError: (err) => {
      toast.error(err.message || "تعذّر نشر المحاضرة المرئية");
    },
  });

  const mySubjects: string[] =
    profMeQuery.data?.professorSubjects ?? user?.professorSubjects ?? [];
  const effectiveDoctorName =
    profMeQuery.data?.professorName || user?.professorName || user?.fullName || "";
  const extractedYoutubeId = youtubeUrl.trim()
    ? extractStrictYoutubeId(youtubeUrl)
    : null;
  const isBusy = isUploading || publishVideoMutation.isPending;

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 50 * 1024 * 1024) {
      toast.error("الحد الأقصى للملف هو 50MB");
      return;
    }
    setSelectedFile(file);
  };

  const validateSharedFields = (): boolean => {
    if (!subject) {
      toast.error("يرجى اختيار المادة من موادك المعيَّنة");
      return false;
    }
    if (!fileType) {
      toast.error("يرجى اختيار التصنيف");
      return false;
    }
    if (!year || Number.isNaN(parseInt(year, 10))) {
      toast.error("يرجى تحديد السنة");
      return false;
    }
    if (!semester) {
      toast.error("يرجى تحديد الفصل الدراسي");
      return false;
    }

    const noteCheck = validateProfessorNote(professorNote);
    if (!noteCheck.valid) {
      toast.error(noteCheck.message);
      return false;
    }

    if (isExamFileType(fileType)) {
      const policy = examPolicyQuery.data ?? {
        currentAcademicYear: "2025-2026",
        currentTerm: "Spring",
        allowCurrentTermExams: false,
      };
      const policyCheck = evaluateExamUploadPolicy({
        fileType,
        academicYear,
        semester,
        confirmPastExam,
        policy,
      });
      if (!policyCheck.allowed) {
        toast.error(policyCheck.message);
        return false;
      }
    }

    return true;
  };

  const handleUploadFile = async () => {
    if (!selectedFile) return toast.error("يرجى اختيار ملف");
    if (!validateSharedFields()) return;

    const noteCheck = validateProfessorNote(professorNote);
    if (!noteCheck.valid) return toast.error(noteCheck.message);

    setIsUploading(true);
    setUploadProgress(0);

    try {
      const arrayBuffer = await selectedFile.arrayBuffer();
      const hashBuffer = await crypto.subtle.digest("SHA-256", arrayBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const fileHash = hashArray
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      const intent = await createIntentMutation.mutateAsync({
        fileName: selectedFile.name,
        mimeType: selectedFile.type,
        fileHash,
        fileSize: selectedFile.size,
        fileType,
        subject,
        academicYear,
        semester,
        confirmPastExam: isExamFileType(fileType) ? confirmPastExam : undefined,
      });

      await axios.put(intent.uploadUrl, selectedFile, {
        headers: {
          "Content-Type": selectedFile.type,
          "x-amz-checksum-sha256": intent.checksumSha256,
        },
        onUploadProgress: (ev) => {
          if (ev.total) {
            setUploadProgress(Math.round((ev.loaded * 100) / ev.total));
          }
        },
      });

      finalizeMutation.mutate({
        fileName: selectedFile.name,
        fileType,
        subject,
        courseCode: subject.split(" - ")[0],
        year: parseInt(year, 10),
        semester,
        doctorName: effectiveDoctorName,
        academicYear,
        mimeType: selectedFile.type,
        fileKey: intent.fileKey,
        fileHash,
        fileSize: selectedFile.size,
        description: description.trim() || undefined,
        lectureNumber: lectureNumber ? parseInt(lectureNumber, 10) : null,
        confirmPastExam: isExamFileType(fileType) ? confirmPastExam : undefined,
        professorNote: noteCheck.value,
      });
    } catch (error: any) {
      if (
        error?.data?.code === "CONFLICT" ||
        error?.message?.includes("موجود مسبقاً")
      ) {
        toast.error("هذا الملف تم رفعه مسبقاً");
      } else {
        toast.error(error?.message || "فشل رفع الملف");
      }
      setIsUploading(false);
    }
  };

  const handlePublishVideo = () => {
    const cleanTitle = videoTitle.trim();
    if (cleanTitle.length < 2) {
      return toast.error("يرجى كتابة عنوان المحاضرة المرئية يدوياً");
    }
    if (cleanTitle.length > MAX_PROFESSOR_VIDEO_TITLE_LENGTH) {
      return toast.error(
        `عنوان الفيديو لا يتجاوز ${MAX_PROFESSOR_VIDEO_TITLE_LENGTH} حرفاً`
      );
    }
    if (!extractedYoutubeId) {
      return toast.error(
        "رابط يوتيوب غير صالح. يُقبل فقط youtube.com أو youtu.be بصيغ watch أو shorts أو embed."
      );
    }
    if (!validateSharedFields()) return;

    const noteCheck = validateProfessorNote(professorNote);
    if (!noteCheck.valid) return toast.error(noteCheck.message);

    publishVideoMutation.mutate({
      title: cleanTitle,
      youtubeUrl: youtubeUrl.trim(),
      subject,
      fileType: fileType as "summary" | "curriculum" | "exam_mid" | "exam_final",
      year: parseInt(year, 10),
      semester,
      academicYear,
      lectureNumber: lectureNumber ? parseInt(lectureNumber, 10) : null,
      description: description.trim() || undefined,
      professorNote: noteCheck.value,
      confirmPastExam: isExamFileType(fileType) ? confirmPastExam : undefined,
    });
  };

  return (
    <div
      className="min-h-screen p-4 md:p-8"
      style={{
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
      }}
      dir="rtl"
    >
      <div className="absolute left-4 md:left-8 top-4 md:top-8 z-50 flex gap-2">
        <ThemeToggle />
        <Button
          variant="outline"
          size="icon"
          aria-label="العودة إلى لوحة الأستاذ"
          onClick={() => navigate("/professor/dashboard")}
          className="rounded-2xl w-12 h-12 border"
          style={{
            backgroundColor: "var(--glass-white)",
            borderColor: "var(--border-pink)",
          }}
        >
          <ArrowRight size={20} />
        </Button>
      </div>

      <div className="container max-w-3xl mx-auto pt-16 pb-20">
        <div className="text-center mb-8">
          <h1 className="text-3xl md:text-4xl font-black mb-2">
            نشر محتوى دراسي
          </h1>
          <p className="font-bold" style={{ color: "var(--text-muted)" }}>
            يُنشر المحتوى مباشرة لطلاب موادك باسم د. {effectiveDoctorName}
          </p>
        </div>

        {/* Mode Switcher */}
        <div
          className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl border mb-6"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-pink)",
          }}
        >
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setMode("file")}
            className="h-12 rounded-xl font-black text-sm md:text-base flex items-center justify-center gap-2 transition-all cursor-pointer"
            style={
              mode === "file"
                ? {
                    background: "var(--button-gradient)",
                    color: "#ffffff",
                  }
                : {
                    color: "var(--text-muted)",
                  }
            }
          >
            <UploadIcon className="w-4 h-4" />
            رفع ملف دراسي
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => setMode("video")}
            className="h-12 rounded-xl font-black text-sm md:text-base flex items-center justify-center gap-2 transition-all cursor-pointer"
            style={
              mode === "video"
                ? {
                    background: "var(--button-gradient)",
                    color: "#ffffff",
                  }
                : {
                    color: "var(--text-muted)",
                  }
            }
          >
            <Video className="w-4 h-4" />
            نشر محاضرة يوتيوب
          </button>
        </div>

        {mySubjects.length === 0 && !profMeQuery.isLoading && (
          <div
            className="mb-6 p-4 rounded-2xl border flex items-center gap-3 font-bold text-sm"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-pink)",
              color: "var(--accent-primary)",
            }}
          >
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>
              لا توجد مواد معيَّنة لحسابك حالياً — يرجى التواصل مع إدارة الكلية
              لتعيين موادك حتى تتمكن من النشر.
            </span>
          </div>
        )}

        <Card
          className="p-6 md:p-10 rounded-3xl border shadow-xl"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-pink)",
          }}
        >
          <div className="space-y-6">
            {mode === "file" ? (
              !selectedFile ? (
                <div
                  className="border-2 border-dashed rounded-3xl p-10 md:p-12 text-center cursor-pointer hover:border-primary transition-all group"
                  style={{ borderColor: "var(--border-pink)" }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <input
                    type="file"
                    className="hidden"
                    ref={fileInputRef}
                    onChange={handleFileSelect}
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png,.webp"
                  />
                  <div
                    className="w-20 h-20 rounded-full mx-auto flex items-center justify-center mb-4 transition-transform group-hover:scale-110"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      color: "var(--accent-primary)",
                    }}
                  >
                    <UploadIcon size={38} />
                  </div>
                  <h3 className="text-xl font-black mb-2">
                    اضغط لاختيار الملف
                  </h3>
                  <p
                    className="text-sm font-bold"
                    style={{ color: "var(--text-muted)" }}
                  >
                    PDF, Word, PPT, أو صور (حتى 50MB)
                  </p>
                </div>
              ) : (
                <div
                  className="border p-4 rounded-2xl flex items-center justify-between"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    borderColor: "var(--border-pink)",
                  }}
                >
                  <div className="flex items-center gap-3 overflow-hidden">
                    <FileIcon
                      className="shrink-0"
                      style={{ color: "var(--accent-primary)" }}
                      size={32}
                    />
                    <div className="truncate">
                      <p className="font-bold truncate" dir="ltr">
                        {selectedFile.name}
                      </p>
                      <p
                        className="text-xs"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                      </p>
                    </div>
                  </div>
                  {!isBusy && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setSelectedFile(null)}
                      className="text-red-500 hover:text-red-600 hover:bg-red-500/10"
                    >
                      <X size={20} />
                    </Button>
                  )}
                </div>
              )
            ) : (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="font-bold">
                      عنوان المحاضرة المرئية (إجباري)
                    </label>
                    <span
                      className="text-xs font-bold"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {videoTitle.length}/{MAX_PROFESSOR_VIDEO_TITLE_LENGTH}
                    </span>
                  </div>
                  <Input
                    value={videoTitle}
                    onChange={(e) => setVideoTitle(e.target.value)}
                    maxLength={MAX_PROFESSOR_VIDEO_TITLE_LENGTH}
                    disabled={isBusy}
                    placeholder="مثال: المحاضرة الرابعة — هياكل البيانات الشجرية"
                    className="min-h-[56px] rounded-xl text-base font-bold border"
                    style={{
                      backgroundColor: "var(--glass-white)",
                      borderColor: "var(--border-pink)",
                    }}
                  />
                </div>

                <div className="space-y-2">
                  <label className="font-bold">رابط فيديو يوتيوب</label>
                  <Input
                    dir="ltr"
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    disabled={isBusy}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="min-h-[56px] rounded-xl text-sm md:text-base font-bold border"
                    style={{
                      backgroundColor: "var(--glass-white)",
                      borderColor: "var(--border-pink)",
                    }}
                  />
                  {youtubeUrl.trim() && (
                    <div
                      className="p-3 rounded-xl border text-xs font-bold flex items-center gap-3"
                      style={{
                        backgroundColor: "var(--bg-secondary)",
                        borderColor: "var(--border-pink)",
                        color: extractedYoutubeId
                          ? "var(--text-primary)"
                          : "#ef4444",
                      }}
                    >
                      {extractedYoutubeId ? (
                        <>
                          <img
                            src={buildYoutubeThumbnailUrl(extractedYoutubeId)}
                            alt="معاينة مصغرة"
                            loading="lazy"
                            className="w-24 h-14 object-cover rounded-lg border shrink-0"
                            style={{ borderColor: "var(--border-pink)" }}
                          />
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <CheckCircle2
                                className="w-4 h-4 shrink-0"
                                style={{ color: "var(--accent-primary)" }}
                              />
                              <span>
                                تم استخراج معرّف الفيديو بنجاح (
                                <code dir="ltr">{extractedYoutubeId}</code>)
                              </span>
                            </div>
                            <p style={{ color: "var(--text-muted)" }}>
                              سيُعرض للطلاب عبر واجهة youtube-nocookie بدون
                              تشغيل تلقائي حفاظاً على باقة الإنترنت.
                            </p>
                          </div>
                        </>
                      ) : (
                        <span>
                          الرابط غير مدعوم — يُقبل فقط youtube.com أو youtu.be
                          بصيغ watch أو shorts أو embed.
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="font-bold">المادة</label>
                <Select
                  value={subject}
                  onValueChange={setSubject}
                  disabled={isBusy}
                >
                  <SelectTrigger
                    className="w-full rounded-xl min-h-[56px] text-base font-bold border"
                    style={{
                      backgroundColor: "var(--glass-white)",
                      borderColor: "var(--border-pink)",
                    }}
                  >
                    <SelectValue placeholder="اختر المادة" />
                  </SelectTrigger>
                  <SelectContent
                    style={{
                      backgroundColor: "var(--bg-cards)",
                      borderColor: "var(--border-pink)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {mySubjects.map((sub: string) => (
                      <SelectItem
                        key={sub}
                        value={sub}
                        className="font-bold cursor-pointer"
                      >
                        {sub}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="font-bold">التصنيف</label>
                <Select
                  value={fileType}
                  onValueChange={setFileType}
                  disabled={isBusy}
                >
                  <SelectTrigger
                    className="w-full rounded-xl min-h-[56px] text-base font-bold border"
                    style={{
                      backgroundColor: "var(--glass-white)",
                      borderColor: "var(--border-pink)",
                    }}
                  >
                    <SelectValue placeholder="اختر التصنيف" />
                  </SelectTrigger>
                  <SelectContent
                    style={{
                      backgroundColor: "var(--bg-cards)",
                      borderColor: "var(--border-pink)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <SelectItem value="summary">محاضرة / شيت / ملخص</SelectItem>
                    <SelectItem value="curriculum">منهج المادة</SelectItem>
                    <SelectItem value="exam_mid">امتحان نصفي سابق</SelectItem>
                    <SelectItem value="exam_final">امتحان نهائي سابق</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="font-bold">السنة</label>
                <Input
                  type="number"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  disabled={isBusy}
                  className="min-h-[56px] rounded-xl text-base font-bold border"
                  style={{
                    backgroundColor: "var(--glass-white)",
                    borderColor: "var(--border-pink)",
                  }}
                />
              </div>

              <div className="space-y-2">
                <label className="font-bold">الفصل الدراسي</label>
                <div className="flex gap-3">
                  {(["Spring", "Fall", "Summer"] as const).map((s) => {
                    const selected = semester === s;
                    return (
                      <button
                        type="button"
                        key={s}
                        disabled={isBusy}
                        onClick={() => setSemester(s)}
                        className="flex-1 min-h-[56px] rounded-xl font-black text-base transition-all border cursor-pointer"
                        style={
                          selected
                            ? {
                                background: "var(--button-gradient)",
                                borderColor: "transparent",
                                color: "#ffffff",
                              }
                            : {
                                backgroundColor: "var(--glass-white)",
                                borderColor: "var(--border-pink)",
                                color: "var(--text-primary)",
                              }
                        }
                      >
                        {s === "Spring"
                          ? "ربيع"
                          : s === "Fall"
                            ? "خريف"
                            : "صيف"}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="font-bold">السنة الأكاديمية</label>
                <Select
                  value={academicYear}
                  onValueChange={setAcademicYear}
                  disabled={isBusy}
                >
                  <SelectTrigger
                    className="w-full rounded-xl min-h-[56px] text-base font-bold border"
                    style={{
                      backgroundColor: "var(--glass-white)",
                      borderColor: "var(--border-pink)",
                    }}
                  >
                    <SelectValue placeholder="اختر السنة الأكاديمية" />
                  </SelectTrigger>
                  <SelectContent
                    style={{
                      backgroundColor: "var(--bg-cards)",
                      borderColor: "var(--border-pink)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <SelectItem value="2023-2024">2023-2024</SelectItem>
                    <SelectItem value="2024-2025">2024-2025</SelectItem>
                    <SelectItem value="2025-2026">2025-2026</SelectItem>
                    <SelectItem value="2026-2027">2026-2027</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="font-bold">
                  رقم الشيت / المحاضرة (اختياري)
                </label>
                <Select
                  value={lectureNumber || undefined}
                  onValueChange={(v) => setLectureNumber(v === "none" ? "" : v)}
                  disabled={isBusy}
                >
                  <SelectTrigger
                    className="w-full rounded-xl min-h-[56px] text-base font-bold border"
                    style={{
                      backgroundColor: "var(--glass-white)",
                      borderColor: "var(--border-pink)",
                    }}
                  >
                    <SelectValue placeholder="غير محدد" />
                  </SelectTrigger>
                  <SelectContent
                    className="max-h-[200px]"
                    style={{
                      backgroundColor: "var(--bg-cards)",
                      borderColor: "var(--border-pink)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <SelectItem value="none">غير محدد</SelectItem>
                    {Array.from({ length: 15 }, (_, i) => i + 1).map((n) => (
                      <SelectItem key={n} value={n.toString()}>
                        محاضرة {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {isExamFileType(fileType) && (
              <div className="space-y-3">
                {examPolicyQuery.data &&
                  !examPolicyQuery.data.allowCurrentTermExams && (
                    <div
                      className={cn(
                        "p-4 rounded-xl border text-sm font-bold flex items-start gap-2.5",
                        isCurrentTermExamMatch(
                          academicYear,
                          semester,
                          examPolicyQuery.data
                        )
                          ? "border-red-500/50 bg-red-500/10 text-red-500"
                          : ""
                      )}
                      style={
                        !isCurrentTermExamMatch(
                          academicYear,
                          semester,
                          examPolicyQuery.data
                        )
                          ? {
                              backgroundColor: "var(--bg-secondary)",
                              borderColor: "var(--border-pink)",
                              color: "var(--text-muted)",
                            }
                          : undefined
                      }
                    >
                      <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                      <span>
                        رفع امتحانات الفصل الحالي (
                        {formatAcademicTermAr(examPolicyQuery.data.currentTerm)}{" "}
                        {examPolicyQuery.data.currentAcademicYear}) مغلق حالياً
                        حتى انتهاء الامتحانات.
                      </span>
                    </div>
                  )}

                <label
                  className="p-4 rounded-xl border-2 transition-all cursor-pointer flex items-center gap-3.5"
                  style={{
                    backgroundColor: confirmPastExam
                      ? "var(--bg-secondary)"
                      : "var(--glass-white)",
                    borderColor: confirmPastExam
                      ? "var(--accent-primary)"
                      : "var(--border-pink)",
                  }}
                >
                  <input
                    type="checkbox"
                    disabled={isBusy}
                    checked={confirmPastExam}
                    onChange={(e) => setConfirmPastExam(e.target.checked)}
                    className="w-5 h-5 accent-[var(--accent-primary)] rounded shrink-0 cursor-pointer"
                  />
                  <span className="font-black text-sm md:text-base">
                    {PAST_EXAM_CONFIRMATION_TEXT}
                  </span>
                </label>
              </div>
            )}

            {/* Professor Note */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-bold flex items-center gap-1.5">
                  <GraduationCap
                    className="w-4 h-4"
                    style={{ color: "var(--accent-primary)" }}
                  />
                  رسالة توجيهية للطلاب (اختياري)
                </label>
                <span
                  className="text-xs font-bold"
                  style={{ color: "var(--text-muted)" }}
                >
                  {professorNote.length}/{MAX_PROFESSOR_NOTE_LENGTH}
                </span>
              </div>
              <textarea
                value={professorNote}
                onChange={(e) => setProfessorNote(e.target.value)}
                maxLength={MAX_PROFESSOR_NOTE_LENGTH}
                disabled={isBusy}
                rows={3}
                placeholder="ملاحظة نصية تظهر للطالب عند التنزيل أو فتح الفيديو وتبقى ظاهرة في صفحة المحتوى (بدون روابط أو HTML)..."
                className="w-full border p-4 rounded-xl font-bold text-sm md:text-base resize-none outline-none focus:ring-2 focus:ring-primary"
                style={{
                  backgroundColor: "var(--glass-white)",
                  borderColor: "var(--border-pink)",
                  color: "var(--text-primary)",
                }}
              />
            </div>

            <div className="space-y-2">
              <label className="font-bold">وصف إضافي (اختياري)</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isBusy}
                rows={3}
                className="w-full border p-4 rounded-xl font-bold text-sm md:text-base resize-none outline-none focus:ring-2 focus:ring-primary"
                style={{
                  backgroundColor: "var(--glass-white)",
                  borderColor: "var(--border-pink)",
                  color: "var(--text-primary)",
                }}
              />
            </div>

            {isUploading && (
              <div className="space-y-2 mt-4">
                <div
                  className="w-full h-3 rounded-full overflow-hidden"
                  style={{ backgroundColor: "var(--bg-secondary)" }}
                >
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${uploadProgress}%`,
                      background: "var(--button-gradient)",
                    }}
                  />
                </div>
                <p className="text-center text-sm font-bold">
                  {uploadProgress}%
                </p>
              </div>
            )}

            <Button
              type="button"
              onClick={mode === "file" ? handleUploadFile : handlePublishVideo}
              disabled={
                isBusy ||
                mySubjects.length === 0 ||
                (mode === "file" ? !selectedFile : !extractedYoutubeId || !videoTitle.trim())
              }
              className="w-full min-h-[64px] text-lg md:text-xl font-black rounded-xl text-white shadow-lg mt-4 transition-transform hover:scale-[1.01] active:scale-[0.99]"
              style={{ background: "var(--button-gradient)" }}
            >
              {isBusy ? (
                <Loader2 className="animate-spin w-7 h-7" />
              ) : mode === "file" ? (
                "نشر الملف مباشرة"
              ) : (
                "نشر المحاضرة المرئية مباشرة"
              )}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
