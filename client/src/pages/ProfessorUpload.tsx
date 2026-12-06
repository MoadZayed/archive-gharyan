import { useState, useRef, useEffect } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowRight, Upload as UploadIcon, Loader2, FileIcon, X, AlertCircle } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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

export default function ProfessorUpload() {
  const [, navigate] = useLocation();
  const { user } = useAuth({ redirectOnUnauthenticated: true });
  useDocumentTitle("رفع ملف رسمي");

  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileType, setFileType] = useState("");
  const [subject, setSubject] = useState("");
  const [year, setYear] = useState(new Date().getFullYear().toString());
  const [semester, setSemester] = useState("");
  const [academicYear, setAcademicYear] = useState("2024-2025");
  const [lectureNumber, setLectureNumber] = useState("");
  const [description, setDescription] = useState("");
  const [confirmPastExam, setConfirmPastExam] = useState(false);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const createIntentMutation = trpc.files.createUploadIntent.useMutation();
  const finalizeMutation = trpc.files.finalizeUpload.useMutation({
    onSuccess: () => {
      toast.success("تم رفع الملف بنجاح ووضعه قيد المراجعة.");
      navigate("/professor/files");
    },
    onError: (err) => {
      toast.error(err.message || "فشل الرفع.");
      setIsUploading(false);
    }
  });

  const existingLecturesQuery = trpc.files.getExistingLectures.useQuery(
    { subject, doctorName: user?.professorName || "", academicYear },
    { enabled: !!subject && !!user?.professorName && !!academicYear }
  );
  const examPolicyQuery = trpc.settings.getExamPolicy.useQuery();

  const mySubjects = user?.professorSubjects || [];

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 50 * 1024 * 1024) {
      toast.error("الحد الأقصى للملف هو 50MB");
      return;
    }
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return toast.error("يرجى اختيار ملف");
    if (!fileType) return toast.error("يرجى اختيار نوع الملف");
    if (!subject) return toast.error("يرجى اختيار المادة");
    if (!year) return toast.error("يرجى تحديد السنة");
    if (!semester) return toast.error("يرجى تحديد الفصل الدراسي");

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
        return toast.error(policyCheck.message);
      }
    }

    setIsUploading(true);

    try {
      const arrayBuffer = await selectedFile.arrayBuffer();
      const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const fileHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

      const intent = await createIntentMutation.mutateAsync({
        fileName: selectedFile.name,
        mimeType: selectedFile.type,
        fileHash,
        fileSize: selectedFile.size,
        fileType,
        academicYear,
        semester,
        confirmPastExam: isExamFileType(fileType) ? confirmPastExam : undefined,
      });

      await axios.put(intent.uploadUrl, selectedFile, {
        headers: { 'Content-Type': selectedFile.type },
        onUploadProgress: (ev) => {
          if (ev.total) setUploadProgress(Math.round((ev.loaded * 100) / ev.total));
        }
      });

      finalizeMutation.mutate({
        fileName: selectedFile.name,
        fileType,
        subject,
        courseCode: subject.split(" - ")[0],
        year: parseInt(year),
        semester,
        doctorName: user!.professorName!,
        academicYear,
        mimeType: selectedFile.type,
        fileKey: intent.fileKey,
        fileHash,
        fileSize: selectedFile.size,
        description,
        lectureNumber: lectureNumber ? parseInt(lectureNumber) : null,
        confirmPastExam: isExamFileType(fileType) ? confirmPastExam : undefined,
      });

    } catch (error: any) {
      console.error(error);
      if (error?.data?.code === "CONFLICT" || error.message?.includes("موجود مسبقاً")) {
        toast.error("هذا الملف تم رفعه مسبقاً");
      } else {
        toast.error("فشل رفع الملف");
      }
      setIsUploading(false);
    }
  };

  return (
    <div className="min-h-screen p-4 md:p-8" style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }} dir="rtl">
      <div className="absolute left-4 md:left-8 top-4 md:top-8 z-50 flex gap-2">
        <ThemeToggle />
        <Button 
          variant="outline" 
          size="icon"
          onClick={() => navigate("/professor/dashboard")} 
          className="rounded-2xl w-12 h-12 bg-[var(--glass-white)] border-[var(--border-pink)]"
        >
          <ArrowRight size={20} />
        </Button>
      </div>

      <div className="container max-w-3xl mx-auto pt-16">
        <div className="text-center mb-8">
          <h1 className="text-3xl md:text-4xl font-black mb-2">رفع ملف رسمي 📌</h1>
          <p className="text-[var(--text-muted)] font-bold">الملفات المرفوعة ستظهر كملفات رسمية من أستاذ المادة</p>
        </div>

        <Card className="p-6 md:p-10 rounded-3xl bg-[var(--bg-cards)] border border-[var(--border-pink)] shadow-xl">
          <div className="space-y-6">
            {!selectedFile ? (
              <div 
                className="border-2 border-dashed border-[var(--border-pink)] rounded-3xl p-12 text-center cursor-pointer hover:bg-primary/5 hover:border-primary transition-all group"
                onClick={() => fileInputRef.current?.click()}
              >
                <input 
                  type="file" 
                  className="hidden" 
                  ref={fileInputRef} 
                  onChange={handleFileSelect}
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.png"
                />
                <div className="w-20 h-20 rounded-full mx-auto flex items-center justify-center bg-primary/10 text-primary mb-4 transition-transform group-hover:scale-110">
                  <UploadIcon size={40} />
                </div>
                <h3 className="text-xl font-black mb-2">اضغط لاختيار الملف</h3>
                <p className="text-[var(--text-muted)] text-sm font-bold">PDF, Word, PPT, Image (Max 50MB)</p>
              </div>
            ) : (
              <div className="bg-[var(--glass-white)] border border-[var(--border-pink)] p-4 rounded-2xl flex items-center justify-between">
                <div className="flex items-center gap-3 overflow-hidden">
                  <FileIcon className="text-primary shrink-0" size={32} />
                  <div className="truncate">
                    <p className="font-bold truncate" dir="ltr">{selectedFile.name}</p>
                    <p className="text-xs text-[var(--text-muted)]">{(selectedFile.size / 1024 / 1024).toFixed(2)} MB</p>
                  </div>
                </div>
                {!isUploading && (
                  <Button variant="ghost" size="icon" onClick={() => setSelectedFile(null)} className="text-red-500 hover:text-red-600 hover:bg-red-500/10">
                    <X size={20} />
                  </Button>
                )}
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="font-bold">المادة</label>
                <Select value={subject} onValueChange={setSubject} disabled={isUploading}>
                  <SelectTrigger className="w-full bg-[var(--glass-white)] border-[var(--border-pink)] rounded-xl min-h-[60px] text-lg font-bold">
                    <SelectValue placeholder="اختر المادة" />
                  </SelectTrigger>
                  <SelectContent className="bg-[var(--bg-cards)] border-[var(--border-pink)]">
                    {mySubjects.map((sub: string) => (
                      <SelectItem key={sub} value={sub} className="font-bold cursor-pointer">{sub}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="font-bold">نوع الملف</label>
                <Select value={fileType} onValueChange={setFileType} disabled={isUploading}>
                  <SelectTrigger className="w-full bg-[var(--glass-white)] border-[var(--border-pink)] rounded-xl min-h-[60px] text-lg font-bold">
                    <SelectValue placeholder="اختر النوع" />
                  </SelectTrigger>
                  <SelectContent className="bg-[var(--bg-cards)] border-[var(--border-pink)]">
                    <SelectItem value="exam_mid">امتحان نصفي</SelectItem>
                    <SelectItem value="exam_final">امتحان نهائي</SelectItem>
                    <SelectItem value="summary">ملخص أو شيت</SelectItem>
                    <SelectItem value="curriculum">منهج المادة</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="font-bold">السنة</label>
                <Input 
                  type="number" 
                  value={year} 
                  onChange={e => setYear(e.target.value)}
                  disabled={isUploading}
                  className="bg-[var(--glass-white)] border-[var(--border-pink)] min-h-[60px] rounded-xl text-lg font-bold"
                />
              </div>

              <div className="space-y-2">
                <label className="font-bold">الفصل الدراسي</label>
                <div className="flex gap-3">
                  {(['Spring', 'Fall', 'Summer'] as const).map(s => (
                    <button
                      type="button"
                      key={s}
                      disabled={isUploading}
                      onClick={() => setSemester(s)}
                      className={cn(
                        "flex-1 min-h-[60px] rounded-xl font-black text-base md:text-lg transition-all",
                        semester === s ? "bg-primary text-white" : "bg-[var(--glass-white)] border border-[var(--border-pink)]"
                      )}
                    >
                      {s === 'Spring' ? 'ربيع' : s === 'Fall' ? 'خريف' : 'صيف'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="font-bold">السنة الأكاديمية</label>
                <Select value={academicYear} onValueChange={setAcademicYear} disabled={isUploading}>
                  <SelectTrigger className="w-full bg-[var(--glass-white)] border-[var(--border-pink)] rounded-xl min-h-[60px] text-lg font-bold">
                    <SelectValue placeholder="اختر السنة الأكاديمية" />
                  </SelectTrigger>
                  <SelectContent className="bg-[var(--bg-cards)] border-[var(--border-pink)]">
                    <SelectItem value="2023-2024">2023-2024</SelectItem>
                    <SelectItem value="2024-2025">2024-2025</SelectItem>
                    <SelectItem value="2025-2026">2025-2026</SelectItem>
                    <SelectItem value="2026-2027">2026-2027</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="font-bold">رقم الشيت / المحاضرة (اختياري)</label>
                <Select value={lectureNumber || undefined} onValueChange={v => setLectureNumber(v === "none" ? "" : v)} disabled={isUploading}>
                  <SelectTrigger className="w-full bg-[var(--glass-white)] border-[var(--border-pink)] rounded-xl min-h-[60px] text-lg font-bold">
                    <SelectValue placeholder="غير محدد" />
                  </SelectTrigger>
                  <SelectContent className="bg-[var(--bg-cards)] border-[var(--border-pink)] max-h-[200px]">
                    <SelectItem value="none">غير محدد</SelectItem>
                    {Array.from({ length: 15 }, (_, i) => i + 1).map(n => (
                      <SelectItem key={n} value={n.toString()}>محاضرة {n}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {isExamFileType(fileType) && (
              <div className="space-y-3">
                {examPolicyQuery.data && !examPolicyQuery.data.allowCurrentTermExams && (
                  <div
                    className={cn(
                      "p-4 rounded-xl border text-sm font-bold flex items-start gap-2.5",
                      isCurrentTermExamMatch(academicYear, semester, examPolicyQuery.data)
                        ? "border-red-500/50 bg-red-500/10 text-red-400"
                        : "border-[var(--border-pink)] bg-[var(--bg-secondary)] text-[var(--text-muted)]"
                    )}
                  >
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                    <span>
                      رفع امتحانات الفصل الحالي ({formatAcademicTermAr(examPolicyQuery.data.currentTerm)}{" "}
                      {examPolicyQuery.data.currentAcademicYear}) مغلق حالياً حتى انتهاء الامتحانات.
                    </span>
                  </div>
                )}

                <label
                  className={cn(
                    "p-4 rounded-xl border-2 transition-all cursor-pointer flex items-center gap-3.5",
                    confirmPastExam
                      ? "border-primary bg-primary/10"
                      : "border-[var(--border-pink)] bg-[var(--glass-white)]"
                  )}
                >
                  <input
                    type="checkbox"
                    disabled={isUploading}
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

            <div className="space-y-2">
              <label className="font-bold">تفاصيل إضافية (اختياري)</label>
              <textarea 
                value={description}
                onChange={e => setDescription(e.target.value)}
                disabled={isUploading}
                className="w-full bg-[var(--glass-white)] border border-[var(--border-pink)] p-4 rounded-xl min-h-[120px] font-bold text-lg resize-none outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            {isUploading && (
              <div className="space-y-2 mt-4">
                <div className="w-full bg-white/10 h-3 rounded-full overflow-hidden">
                  <div className="bg-primary h-full transition-all duration-300" style={{ width: `${uploadProgress}%` }} />
                </div>
                <p className="text-center text-sm font-bold">{uploadProgress}%</p>
              </div>
            )}

            <Button 
              onClick={handleUpload}
              disabled={isUploading || !selectedFile}
              className="w-full min-h-[70px] text-xl font-black rounded-xl text-white shadow-lg mt-6 transition-transform hover:scale-[1.02] active:scale-[0.98]"
              style={{ background: 'var(--button-gradient)' }}
            >
              {isUploading ? <Loader2 className="animate-spin w-8 h-8" /> : "رفع الملف"}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
