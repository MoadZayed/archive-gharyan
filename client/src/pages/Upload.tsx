import { useState, useRef, useEffect } from "react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";
import { useTheme } from "@/contexts/ThemeContext";
import { useTranslation } from "react-i18next";
import { 
  CheckCircle2,
  AlertCircle,
  BrainCircuit,
  Info,
  Check,
  ChevronsUpDown,
  Plus,
  Search,
  ArrowRight,
  ChevronRight,
  Sun,
  Moon,
  Upload as UploadIcon,
  Sparkles,
  FileUp,
  Loader2
} from "lucide-react";
import { 
  Command, 
  CommandEmpty, 
  CommandGroup, 
  CommandInput, 
  CommandItem, 
  CommandList 
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { COURSES, PROFESSORS } from "@/lib/academicData";
import {
  evaluateExamUploadPolicy,
  formatAcademicTermAr,
  isCurrentTermExamMatch,
  isExamFileType,
  PAST_EXAM_CONFIRMATION_TEXT,
} from "@shared/examPolicy";
import { m, scaleVariants } from "@/lib/motion";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import StarNotification from "@/components/StarNotification";

import { Progress } from "@/components/ui/progress";
import axios from "axios";
import imageCompression from 'browser-image-compression';
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

export default function Upload() {
  const [, navigate] = useLocation();
  const { user } = useAuth({ redirectOnUnauthenticated: true });
  const { t, i18n } = useTranslation();
  const { theme, toggleTheme } = useTheme();

  useDocumentTitle("رفع ملف");

  const normalizeArabic = (text: string) => {
    return text
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/[\u064B-\u065F]/g, "");
  };

  // Form States (for auto-fill and review)
  const [fileType, setFileType] = useState("");
  const [subject, setSubject] = useState("");
  const [year, setYear] = useState(new Date().getFullYear().toString());
  const [semester, setSemester] = useState("");
  const [doctorName, setDoctorName] = useState("");
  const [description, setDescription] = useState("");
  const [academicYear, setAcademicYear] = useState("2024-2025");
  const [lectureNumber, setLectureNumber] = useState<string>("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isPrivate, setIsPrivate] = useState(false);
  const [confirmPastExam, setConfirmPastExam] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadedFileData, setUploadedFileData] = useState<{key: string, url: string, hash: string, size: number} | null>(null);
  
  // UI States
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState<"idle" | "hashing" | "intent" | "uploading" | "finalizing">("idle");
  const [duplicateMsg, setDuplicateMsg] = useState<string | null>(null);
  const [starData, setStarData] = useState<{ visible: boolean; count: number }>({ visible: false, count: 0 });

  const [isOnline, setIsOnline] = useState(navigator.onLine);
  
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const createIntentMutation = trpc.files.createUploadIntent.useMutation();

  const finalizeMutation = trpc.files.finalizeUpload.useMutation({
    onSuccess: (data) => {
      if (data.starGained) {
        setStarData({ visible: true, count: data.newStars });
        setTimeout(() => {
          navigate("/files", { replace: true });
        }, 4000);
      } else {
        toast.success("تم استلام الملف وجاري تحليله في الخلفية");
        navigate("/files", { replace: true });
      }
    },
    onError: (err) => {
      setIsUploading(false);
      if (err.message === "DUPLICATE_FILE" || err.message.includes("موجود مسبقاً")) {
        toast.success("شكرًا لمبادرتك! 🌟 هذا الملف موجود بالفعل في الأرشيف وتم رفعه مسبقاً من قبل زميل آخر.");
        setShowReviewModal(false);
        setSelectedFile(null);
      } else {
        toast.error(err.message || "حدث خطأ أثناء الرفع");
      }
    },
  });

  const existingLecturesQuery = trpc.files.getExistingLectures.useQuery(
    { subject, doctorName, academicYear },
    { enabled: !!subject && !!doctorName && !!academicYear }
  );
  const examPolicyQuery = trpc.settings.getExamPolicy.useQuery();

  const validateForm = () => {
    const newErrors: Record<string, string> = {};
    if (!fileType) newErrors.fileType = "يرجى اختيار نوع الملف";
    if (!subject.trim()) newErrors.subject = "اسم المادة مطلوب";
    if (!year || parseInt(year) < 2020 || parseInt(year) > new Date().getFullYear()) {
      newErrors.year = "السنة يجب أن تكون بين 2020 والسنة الحالية";
    }
    if (!semester) newErrors.semester = "يرجى اختيار الفصل الدراسي";
    if (!doctorName.trim()) newErrors.doctorName = "اسم الدكتور مطلوب";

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
        newErrors.examPolicy = policyCheck.message;
      }
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // 2. Binary Upload with Progress via Presigned URL
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = [
      "application/pdf", 
      "image/jpeg", 
      "image/png", 
      "image/webp",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ];
    if (!allowedTypes.includes(file.type)) {
      toast.error("عذراً، يسمح فقط بملفات PDF أو صور JPG/PNG/WEBP أو مستندات Office الحديثة (DOCX/XLSX/PPTX)");
      e.target.value = "";
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      toast.error("حجم الملف كبير جداً (الحد الأقصى 50MB)");
      e.target.value = "";
      return;
    }

    setDuplicateMsg(null);
    setSelectedFile(file);
    setUploadProgress(0);
    setIsUploading(true);
    setUploadStage("hashing");
    
    try {
      let fileToUpload = file;

      // ✅ Image Optimization Logic
      if (file.type.startsWith("image/")) {
        const options = {
          maxSizeMB: 1,
          maxWidthOrHeight: 1920,
          useWebWorker: true,
        };
        try {
          fileToUpload = await imageCompression(file, options);
        } catch (compressionErr) {
          console.error("Image compression failed, proceeding with original file:", compressionErr);
        }
      }

      // Compute Hash locally
      const arrayBuffer = await fileToUpload.arrayBuffer();
      const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const fileHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

      // 1. Get Intent
      setUploadStage("intent");
      const intent = await createIntentMutation.mutateAsync({
        fileName: fileToUpload.name,
        mimeType: fileToUpload.type,
        fileHash,
        fileSize: fileToUpload.size
      });

      // 2. Upload to B2 directly via PUT
      setUploadStage("uploading");
      abortControllerRef.current = new AbortController();
      
      await axios.put(intent.uploadUrl, fileToUpload, {
        headers: {
          'Content-Type': fileToUpload.type,
          'x-amz-checksum-sha256': intent.checksumSha256,
        },
        signal: abortControllerRef.current.signal,
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setUploadProgress(percentCompleted);
          }
        },
      });

      setUploadedFileData({
        key: intent.fileKey,
        url: '', // Not needed, backend will construct it
        hash: fileHash,
        size: fileToUpload.size
      });

      setIsUploading(false);
      setShowReviewModal(true);
    } catch (err: any) {
      console.error("Upload Error:", err);
      if (err.name === 'CanceledError' || err.message === 'canceled') {
        toast.error("تم إلغاء الرفع");
      } else if (!navigator.onLine) {
        toast.error("لا يوجد اتصال بالإنترنت");
      } else if (err.message?.includes("موجود مسبقاً") || err.data?.code === "CONFLICT") {
         setDuplicateMsg(err.message || "هذا الملف موجود مسبقاً في الأرشيف وتم رفعه من قبل زميل آخر. شكراً لمبادرتك!");
         setSelectedFile(null);
      } else {
         toast.error(err.message || "فشل رفع الملف، يرجى المحاولة مرة أخرى");
      }
      setIsUploading(false);
      setUploadStage("idle");
      setUploadProgress(0);
    }
  };

  const handleFinalSubmit = async () => {
    if (!validateForm() || !uploadedFileData) {
      if (!uploadedFileData) toast.error("يرجى انتظار اكتمال الرفع الأولي");
      else toast.error("يرجى إكمال الحقول الفارغة أو المصححة");
      return;
    }

    setIsUploading(true);
    setUploadStage("finalizing");
    const courseCode = subject.split(" - ")[0];

    finalizeMutation.mutate({
      fileName: selectedFile!.name,
      fileType,
      subject,
      courseCode: courseCode !== subject ? courseCode : undefined,
      year: parseInt(year),
      semester,
      doctorName,
      description: description || undefined,
      academicYear,
      lectureNumber: lectureNumber ? parseInt(lectureNumber) : null,
      fileKey: uploadedFileData.key,
      fileHash: uploadedFileData.hash,
      fileSize: uploadedFileData.size,
      mimeType: selectedFile!.type,
      isPrivate: isPrivate,
      confirmPastExam: isExamFileType(fileType) ? confirmPastExam : undefined,
    });
  };

  if (!user) return null;


  return (
    <div className="min-h-screen flex items-center justify-center p-4 md:p-6 relative overflow-hidden transition-colors duration-1000" style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }} dir="rtl">
      {/* Static Theme Lighting (no infinite background animation) */}
      <div 
        className="fixed top-[-15%] left-[-15%] w-[70%] h-[70%] rounded-full blur-[160px] pointer-events-none opacity-20"
        style={{ backgroundColor: 'var(--accent-primary)' }} 
      />
      <div 
        className="fixed bottom-[-15%] right-[-15%] w-[70%] h-[70%] rounded-full blur-[160px] pointer-events-none opacity-20"
        style={{ backgroundColor: 'var(--accent-secondary)' }}
      />
      
      {/* Additional Glow Accents */}
      <div 
        className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[40%] h-[40%] rounded-full blur-[180px] pointer-events-none opacity-10"
        style={{ backgroundColor: 'var(--accent-tertiary)' }}
      />

      <div className="absolute top-4 md:top-6 left-4 md:left-8 z-50 flex gap-2">
        <ThemeToggle />
        <Button 
          variant="outline" 
          size="icon"
          aria-label="العودة للأرشيف"
          onClick={() => navigate("/files")} 
          className="backdrop-blur-xl rounded-2xl size-12 min-h-12 min-w-12 flex items-center justify-center border-none shadow-[0_10px_30px_rgba(66,109,114,0.2)]"
          style={{ background: 'var(--button-gradient)', color: 'white' }}
        >
          <ArrowRight size={20} />
        </Button>
      </div>

      <m.div
        variants={scaleVariants}
        initial="hidden"
        animate="visible"
        className="w-full max-w-2xl lg:max-w-3xl relative z-10"
      >
        <Card className="bg-[var(--bg-cards)] border border-[var(--border-pink)] rounded-2xl shadow-2xl p-6 md:p-8 text-center relative overflow-hidden">
          {/* Decorative Glass Inner Glow */}
          <div 
            className="absolute -top-24 -right-24 w-48 h-48 rounded-full blur-3xl opacity-20"
            style={{ backgroundColor: 'var(--accent-primary)' }}
          />
          <StarNotification 
            isVisible={starData.visible} 
            stars={starData.count} 
            onClose={() => setStarData(prev => ({ ...prev, visible: false }))} 
          />
          {isAnalyzing ? (
            <div className="py-20 flex flex-col items-center" role="status" aria-live="polite">
              <div
                className="relative w-24 h-24 rounded-[2.5rem] flex items-center justify-center mb-10 shadow-[0_10px_30px_rgba(66,109,114,0.3)]"
                style={{ background: 'var(--button-gradient)', color: 'white' }}
              >
                <BrainCircuit size={44} />
                <Loader2 className="absolute -bottom-2 -right-2 size-7 animate-spin motion-reduce:animate-none text-primary bg-background rounded-full p-1" />
              </div>
              <h2 className="text-2xl font-black mb-3" style={{ color: 'var(--text-primary)' }}>
                جاري تحليل الملف واستخراج البيانات...
              </h2>
              <p className="text-base font-bold" style={{ color: 'var(--accent-primary)' }}>
                يرجى الانتظار لحظات
              </p>
              <Button 
                variant="ghost" 
                onClick={() => {
                  setIsAnalyzing(false);
                  setShowReviewModal(true);
                }}
                className="mt-8 font-bold hover:bg-[rgba(66,109,114,0.1)] rounded-2xl min-h-12 text-base"
                style={{ color: 'var(--text-muted)' }}
              >
                تجاوز التحليل والتعبئة يدوياً
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-col items-center mb-14">
                <div className="w-24 h-24 rounded-full flex items-center justify-center shadow-[0_10px_30px_rgba(66,109,114,0.3)] mb-8 transition-transform hover:scale-110" style={{ background: 'var(--button-gradient)', color: 'white' }}>
                  {isUploading ? <Loader2 className="animate-spin" size={44} /> : <UploadIcon size={44} strokeWidth={2.5} />}
                </div>
                <h1 className="text-3xl md:text-4xl font-black mb-4 tracking-tighter" style={{ color: 'var(--text-primary)' }}>
                  {isUploading ? (
                    uploadStage === "hashing" ? "جاري فحص الملف..." :
                    uploadStage === "intent" ? "تجهيز الرفع..." :
                    uploadStage === "uploading" ? "جاري الرفع..." :
                    uploadStage === "finalizing" ? "جاري الاعتماد..." : "جاري العمل..."
                  ) : "الرفع الذكي (AI)"}
                </h1>
                
                {isUploading && (
                  <div className="w-full max-w-xs mt-4 space-y-3">
                    <div className="w-full bg-white/10 rounded-full h-2">
                      <div 
                        className="bg-gradient-to-r from-primary to-primary h-2 rounded-full transition-all duration-300"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                    <p className="text-[var(--text-muted)] text-sm text-center">
                      جاري الرفع... {uploadProgress}%
                    </p>
                    {uploadStage === "uploading" && (
                      <Button 
                        variant="outline" 
                        size="sm" 
                        className="w-full mt-2 text-red-400 border-red-500/30 hover:bg-red-500/10"
                        onClick={() => abortControllerRef.current?.abort()}
                      >
                        إلغاء الرفع
                      </Button>
                    )}
                  </div>
                )}
                
                {!isUploading && !duplicateMsg && (
                  <p className="font-black text-sm" style={{ color: 'var(--text-muted)' }}>
                    بمجرد اختيار الملف، سنتولى مهمة تعبئة البيانات عنك
                  </p>
                )}

                {duplicateMsg && (
                  <div className="mt-6 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm max-w-sm w-full text-center">
                    <p className="font-bold text-amber-500 mb-3">{duplicateMsg}</p>
                    <Button
                      variant="outline"
                      onClick={() => navigate("/files")}
                      className="text-amber-500 border-amber-500/30 hover:bg-amber-500/20 font-bold"
                    >
                      اذهب للأرشيف للبحث عن الملف
                    </Button>
                  </div>
                )}
              </div>

              <div className="space-y-8">
                <div 
                  className="border-2 border-dashed border-white/15 rounded-xl p-8 hover:border-primary hover:bg-primary/5 transition-all cursor-pointer flex flex-col items-center gap-3 group relative overflow-hidden" 
                  onClick={() => {
                    if (user?.registrationStatus !== 'approved' && !user?.isAdmin) {
                      toast.error("عذراً، سيتم تفعيل ميزة رفع الملفات بعد موافقة الإدارة على حسابك.");
                      return;
                    }
                    fileInputRef.current?.click();
                  }}
                >
                  <input 
                    ref={fileInputRef}
                    id="file-upload"
                    type="file" 
                    onChange={handleFileChange} 
                    accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.rar,.txt"
                    multiple
                    className="hidden" 
                  />
                  <div className="flex flex-col items-center text-center">
                    <div className="w-16 h-16 rounded-full bg-primary/10 border border-primary/30 flex items-center justify-center mb-6 transition-transform group-hover:scale-110 text-primary">
                      <Sparkles className="w-7 h-7" />
                    </div>
                    <p className="font-black text-xl mb-2" style={{ color: 'var(--text-primary)' }}>
                      اختر ملفك الآن
                    </p>
                    <p className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                      PDF, DOC, PPT, ZIP, RAR, TXT
                    </p>
                  </div>
                </div>
              </div>
            </>
          )}
        </Card>
      </m.div>

      {/* Glassy Review Modal */}
      <Dialog open={showReviewModal} onOpenChange={setShowReviewModal}>
        <DialogContent 
          onPointerDownOutside={(e) => e.preventDefault()}
          className="fixed left-[50%] top-[50%] z-[100] w-[95vw] md:w-[800px] lg:w-[900px] max-w-5xl min-h-[80vh] max-h-[95vh] -translate-x-1/2 -translate-y-1/2 rounded-3xl border p-8 md:p-12 shadow-2xl overflow-y-auto flex flex-col gap-8 custom-scrollbar"
          style={{ backgroundColor: 'var(--bg-cards)', borderColor: 'var(--border-pink)' }}
          dir="rtl"
        >
          <DialogHeader className="items-center mt-6 md:mt-0 shrink-0">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4 shadow-[0_10px_30px_rgba(66,109,114,0.3)]" style={{ background: 'var(--button-gradient)', color: 'white' }}>
              <CheckCircle2 size={32} />
            </div>
            <DialogTitle className="text-3xl md:text-4xl font-black" style={{ color: 'var(--text-primary)' }}>
              مراجعة بيانات الملف
            </DialogTitle>
            <DialogDescription className="font-bold text-center" style={{ color: 'var(--text-muted)' }}>
              يرجى التأكد من دقة البيانات التي استخرجها الذكاء الاصطناعي.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6 shrink-0 h-fit">
              <div className="space-y-3">
                <label className="block text-[var(--text-primary)] font-bold text-base md:text-lg mb-2">نوع الملف</label>
                <Select value={fileType} onValueChange={setFileType}>
                  <SelectTrigger className="w-full min-h-[60px] md:min-h-[64px] min-touch-target text-lg bg-[var(--glass-white)] border border-[var(--border-pink)] text-[var(--text-primary)] rounded-xl px-4 focus:ring-2 focus:ring-primary focus:border-primary data-[placeholder]:text-[var(--text-muted)] font-bold">
                    <SelectValue placeholder="اختر النوع..." />
                  </SelectTrigger>
                  <SelectContent className="bg-[var(--bg-cards)] border border-[var(--border-pink)] text-[var(--text-primary)] rounded-xl overflow-hidden z-[200]">
                    <SelectItem className="text-[var(--text-primary)] focus:bg-primary/20 hover:bg-primary/10 cursor-pointer" value="exam_mid">امتحان نصفي</SelectItem>
                    <SelectItem className="text-[var(--text-primary)] focus:bg-primary/20 hover:bg-primary/10 cursor-pointer" value="exam_final">امتحان نهائي</SelectItem>
                    <SelectItem className="text-[var(--text-primary)] focus:bg-primary/20 hover:bg-primary/10 cursor-pointer" value="summary">ملخص</SelectItem>
                    <SelectItem className="text-[var(--text-primary)] focus:bg-primary/20 hover:bg-primary/10 cursor-pointer" value="curriculum">منهج مادة</SelectItem>
                  </SelectContent>
                </Select>
                {errors.fileType && <p className="text-red-400 text-xs mt-1">{errors.fileType}</p>}
              </div>

              <div className="space-y-3 dropdown-container relative !overflow-visible">
                <label className="block text-[var(--text-primary)] font-bold text-base md:text-lg mb-2">اسم المادة</label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      className={cn(
                        "bg-[var(--glass-white)] border-[var(--border-pink)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:ring-primary focus-visible:border-primary min-h-[60px] md:min-h-[64px] min-touch-target text-lg w-full rounded-xl px-4 py-3 outline-none transition-all font-black justify-between text-right",
                        !subject && "text-[var(--text-muted)]"
                      )}
                    >
                      {subject || "ابحث عن مادة..."}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent 
                    className="w-[var(--radix-popover-trigger-width)] p-0 bg-[var(--bg-cards)] border border-[var(--border-pink)] shadow-xl rounded-xl overflow-hidden z-[200] pointer-events-auto"
                    onWheel={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                  >
                    <Command 
                      className="bg-[var(--bg-cards)] text-[var(--text-primary)] [&_[cmdk-input-wrapper]]:bg-[var(--bg-cards)] [&_[cmdk-input-wrapper]]:border-b [&_[cmdk-input-wrapper]]:border-[var(--border-pink)]"
                      filter={(value, search) => {
                        const normalizedValue = normalizeArabic(value.toLowerCase());
                        const normalizedSearch = normalizeArabic(search.toLowerCase());
                        return normalizedValue.includes(normalizedSearch) ? 1 : 0;
                      }}
                    >
                      <CommandInput placeholder="ابحث بكود أو اسم المادة..." className="bg-[var(--bg-cards)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] h-10" />
                      <CommandList className="bg-[var(--bg-cards)] max-h-48 overflow-y-auto overscroll-contain touch-pan-y pointer-events-auto">
                        <CommandEmpty className="text-[var(--text-muted)] py-4 text-center text-sm">لا توجد نتائج</CommandEmpty>
                        <CommandGroup className="bg-[var(--bg-cards)]">
                          {COURSES.map((c) => {
                            const val = `${c.code} - ${c.name}`;
                            return (
                              <CommandItem
                                key={c.code}
                                value={val}
                                onSelect={(currentValue) => setSubject(currentValue)}
                                className="text-[var(--text-primary)] hover:bg-primary/10 data-[selected=true]:bg-primary/20 cursor-pointer aria-selected:bg-primary/20"
                              >
                                <Check className={cn("mr-2 h-4 w-4 text-primary", subject === val ? "opacity-100" : "opacity-0")} />
                                {val}
                              </CommandItem>
                            );
                          })}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
                {errors.subject && <p className="text-red-400 text-xs mt-1">{errors.subject}</p>}
              </div>

              <div className="space-y-3">
                <label className="block text-[var(--text-primary)] font-bold text-base md:text-lg mb-2">السنة</label>
                <Input 
                  type="number"
                  value={year} 
                  onChange={e => setYear(e.target.value)}
                  className="bg-[var(--glass-white)] border-[var(--border-pink)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:ring-primary focus-visible:border-primary min-h-[60px] md:min-h-[64px] min-touch-target text-lg w-full rounded-xl px-4 font-black"
                />
              </div>

              <div className="space-y-3">
                <label className="block text-[var(--text-primary)] font-bold text-base md:text-lg mb-2">الفصل</label>
                <div className="flex gap-3">
                  {(['Spring', 'Fall', 'Summer'] as const).map(s => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => setSemester(s)}
                      className={cn(
                        "flex-1 min-h-[60px] md:min-h-[64px] min-touch-target rounded-xl font-black text-base md:text-lg transition-all",
                        semester === s
                          ? "bg-primary text-white"
                          : "bg-[var(--glass-white)] text-[var(--text-muted)] border border-[var(--border-pink)]"
                      )}
                    >
                      {s === 'Spring' ? 'ربيع' : s === 'Fall' ? 'خريف' : 'صيف'}
                    </button>
                  ))}
                </div>
                {errors.semester && <p className="text-red-400 text-xs mt-1">{errors.semester}</p>}
              </div>


            <div className="space-y-3 dropdown-container relative !overflow-visible">
              <label className="block text-[var(--text-primary)] font-bold text-base md:text-lg mb-2">اسم الدكتور</label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    className={cn(
                      "bg-[var(--glass-white)] border-[var(--border-pink)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:ring-primary focus-visible:border-primary min-h-[60px] md:min-h-[64px] min-touch-target text-lg w-full rounded-xl px-4 py-3 outline-none transition-all font-black justify-between text-right",
                      !doctorName && "text-[var(--text-muted)]"
                    )}
                  >
                    {doctorName || "ابحث عن دكتور..."}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent 
                  className="w-[var(--radix-popover-trigger-width)] p-0 bg-[var(--bg-cards)] border border-[var(--border-pink)] shadow-xl rounded-xl overflow-hidden z-[200] pointer-events-auto"
                  onWheel={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                >
                  <Command 
                    className="bg-[var(--bg-cards)] text-[var(--text-primary)] [&_[cmdk-input-wrapper]]:bg-[var(--bg-cards)] [&_[cmdk-input-wrapper]]:border-b [&_[cmdk-input-wrapper]]:border-[var(--border-pink)]"
                    filter={(value, search) => {
                      const normalizedValue = normalizeArabic(value.toLowerCase());
                      const normalizedSearch = normalizeArabic(search.toLowerCase());
                      return normalizedValue.includes(normalizedSearch) ? 1 : 0;
                    }}
                  >
                    <CommandInput placeholder="ابحث عن دكتور..." className="bg-[var(--bg-cards)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] h-10" />
                    <CommandList className="bg-[var(--bg-cards)] max-h-48 overflow-y-auto overscroll-contain touch-pan-y pointer-events-auto">
                      <CommandEmpty className="text-[var(--text-muted)] py-4 text-center text-sm">لا توجد نتائج</CommandEmpty>
                      <CommandGroup className="bg-[var(--bg-cards)]">
                        {PROFESSORS.map((p) => (
                          <CommandItem
                            key={p}
                            value={p}
                            onSelect={(v) => setDoctorName(v)}
                            className="text-[var(--text-primary)] hover:bg-primary/10 data-[selected=true]:bg-primary/20 cursor-pointer aria-selected:bg-primary/20"
                          >
                            <Check className={cn("mr-2 h-4 w-4 text-primary", doctorName === p ? "opacity-100" : "opacity-0")} />
                            {p}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              {errors.doctorName && <p className="text-red-400 text-xs mt-1">{errors.doctorName}</p>}
            </div>

            <div className="space-y-3">
              <label className="block text-[var(--text-primary)] font-bold text-base md:text-lg mb-2">رقم الشيت / المحاضرة</label>
              <Select value={lectureNumber || undefined} onValueChange={(v) => setLectureNumber(v === "none" ? "" : v)}>
                <SelectTrigger className="w-full min-h-[60px] md:min-h-[64px] min-touch-target text-lg bg-[var(--glass-white)] border border-[var(--border-pink)] text-[var(--text-primary)] rounded-xl px-4 focus:ring-2 focus:ring-primary focus:border-primary data-[placeholder]:text-[var(--text-muted)] font-bold">
                  <SelectValue placeholder="غير محدد" />
                </SelectTrigger>
                <SelectContent className="bg-[var(--bg-cards)] border border-[var(--border-pink)] text-[var(--text-primary)] rounded-xl overflow-hidden z-[200]">
                  <SelectItem value="none" className="text-[var(--text-primary)] focus:bg-primary/20 hover:bg-primary/10 cursor-pointer">غير محدد</SelectItem>
                  {Array.from({ length: 15 }, (_, i) => i + 1).map(num => {
                    const isUploaded = existingLecturesQuery.data?.includes(num);
                    return (
                      <SelectItem key={num} value={num.toString()} className={cn("text-[var(--text-primary)] focus:bg-primary/20 hover:bg-primary/10 cursor-pointer", isUploaded && "text-green-400 font-bold")}>
                        محاضرة {num} {isUploaded ? " (تم الرفع مسبقاً ✔️)" : ""}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              <p className="text-[var(--text-muted)] text-sm">
                تلميح: المحاضرات المميزة بالأخضر تم رفعها مسبقاً من قبل زملائك.
              </p>
            </div>

            <div className="space-y-3">
              <label className="block text-[var(--text-primary)] font-bold text-base md:text-lg mb-2">السنة الأكاديمية</label>
              <Select value={academicYear} onValueChange={setAcademicYear}>
                <SelectTrigger className="w-full min-h-[60px] md:min-h-[64px] min-touch-target text-lg bg-[var(--glass-white)] border border-[var(--border-pink)] text-[var(--text-primary)] rounded-xl px-4 focus:ring-2 focus:ring-primary focus:border-primary data-[placeholder]:text-[var(--text-muted)] font-bold">
                  <SelectValue placeholder="اختر السنة الأكاديمية" />
                </SelectTrigger>
                <SelectContent className="bg-[var(--bg-cards)] border border-[var(--border-pink)] text-[var(--text-primary)] rounded-xl overflow-hidden z-[200]">
                  <SelectItem value="2023-2024" className="text-[var(--text-primary)] focus:bg-primary/20 hover:bg-primary/10 cursor-pointer">2023-2024</SelectItem>
                  <SelectItem value="2024-2025" className="text-[var(--text-primary)] focus:bg-primary/20 hover:bg-primary/10 cursor-pointer">2024-2025</SelectItem>
                  <SelectItem value="2025-2026" className="text-[var(--text-primary)] focus:bg-primary/20 hover:bg-primary/10 cursor-pointer">2025-2026</SelectItem>
                  <SelectItem value="2026-2027" className="text-[var(--text-primary)] focus:bg-primary/20 hover:bg-primary/10 cursor-pointer">2026-2027</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-3">
              <label className="block text-[var(--text-primary)] font-bold text-base md:text-lg mb-2">ملخص الملف</label>
              <textarea 
                value={description} 
                onChange={e => setDescription(e.target.value)}
                className="w-full p-4 h-40 md:h-48 min-touch-target bg-[var(--glass-white)] border border-[var(--border-pink)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] rounded-xl font-bold text-lg resize-none outline-none focus-visible:ring-primary focus-visible:border-primary transition-all custom-scrollbar leading-relaxed"
              />
            </div>

            {isExamFileType(fileType) && (
              <div className="md:col-span-2 space-y-3">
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
                      سياسة المنصة: يُسمح برفع امتحانات الفصول السابقة فقط. رفع امتحانات الفصل الحالي (
                      {formatAcademicTermAr(examPolicyQuery.data.currentTerm)}{" "}
                      {examPolicyQuery.data.currentAcademicYear}) مغلق حالياً حتى انتهاء فترة الامتحانات.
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
                    checked={confirmPastExam}
                    onChange={(e) => {
                      setConfirmPastExam(e.target.checked);
                      if (e.target.checked && errors.examPolicy) {
                        setErrors((prev) => {
                          const next = { ...prev };
                          delete next.examPolicy;
                          return next;
                        });
                      }
                    }}
                    className="w-5 h-5 accent-[var(--accent-primary)] rounded shrink-0 cursor-pointer"
                  />
                  <span className="font-black text-sm md:text-base text-[var(--text-primary)]">
                    {PAST_EXAM_CONFIRMATION_TEXT}
                  </span>
                </label>

                {errors.examPolicy && (
                  <p className="text-red-400 text-xs md:text-sm font-bold">{errors.examPolicy}</p>
                )}
              </div>
            )}

            {user?.role === "student" && (
              <div className="md:col-span-2 space-y-3">
                <div 
                  className={`p-4 rounded-xl border-2 transition-all cursor-pointer flex items-center justify-between ${isPrivate ? 'border-primary bg-primary/10' : 'border-[var(--border-pink)] bg-transparent'}`}
                  onClick={() => setIsPrivate(!isPrivate)}
                >
                  <div className="flex items-center gap-3">
                    <div className="text-2xl">{isPrivate ? '🔒' : '☁️'}</div>
                    <div>
                      <h4 className="font-bold text-[var(--text-primary)] text-lg">
                        {isPrivate ? 'رفع كملف خاص' : 'رفع للمنصة العامة'}
                      </h4>
                      <p className="text-sm text-[var(--text-muted)]">
                        {isPrivate ? 'هذا الملف سيبقى لك فقط ولا يراه أحد.' : 'سيكون الملف متاحاً لجميع الطلاب بعد موافقة المشرفين.'}
                      </p>
                    </div>
                  </div>
                  <div className={`w-12 h-6 rounded-full transition-colors flex items-center px-1 ${isPrivate ? 'bg-primary' : 'bg-gray-400'}`}>
                    <div className={`w-4 h-4 rounded-full bg-white transition-all ${isPrivate ? 'mr-0 ml-auto' : 'mr-auto ml-0'}`} />
                  </div>
                </div>
              </div>
            )}

            <DialogFooter className="mt-4 gap-4 sm:flex-col border-t border-white/5 pt-6 shrink-0 md:col-span-2">
              <Button
                onClick={handleFinalSubmit}
                disabled={isUploading || !isOnline}
                className="w-full min-h-[64px] md:min-h-[72px] min-touch-target bg-gradient-to-r from-primary to-primary hover:from-primary hover:to-primary text-[var(--text-primary)] font-black rounded-xl shadow-lg shadow-primary/30 transition-all text-xl md:text-2xl"
              >
                {isUploading ? <Loader2 className="animate-spin mx-auto w-8 h-8" /> : (!isOnline ? "لا يوجد إنترنت" : "اعتماد الرفع")}
              </Button>
              <Button
                variant="ghost"
                onClick={() => setShowReviewModal(false)}
                className="w-full min-h-[60px] md:min-h-[64px] min-touch-target font-bold text-lg md:text-xl rounded-xl border border-[var(--border-pink)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/5 transition-all"
              >
                إلغاء وإعادة المحاولة
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
