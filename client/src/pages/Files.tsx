import { useState, useMemo, useRef, useEffect } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { buildApiUrl } from "@/lib/apiBase";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { PROFESSORS, COURSES } from "@/constants/academicData";
import {
  Download,
  Trash2,
  Upload,
  CheckCircle,
  Loader2,
  ChevronDown,
  Search,
  X,
  Heart,
  Sparkles,
  LayoutGrid,
  Pencil,
  AlertTriangle,
  Filter,
  Plus,
  FileText,
  Flag,
  Megaphone,
  ArrowUpDown,
  Folder,
  MessageCircle,
  Share2,
  Eye,
  GraduationCap,
  Menu,
  Play,
  RefreshCw,
  Video,
} from "lucide-react";
import Footer from "@/components/Footer";
import {
  AnimatePresence,
  getStaggerDelay,
  m,
  MOTION_DURATION,
  MOTION_EASE,
  notificationVariants,
  slideVariants,
  useReducedMotion,
} from "@/lib/motion";
import { formatArabicError } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import Logo from "@/components/Logo";
import Navbar from "@/components/Navbar";
import EmptyState from "@/components/EmptyState";
import FilePreviewModal from "@/components/FilePreviewModal";
import ReportFileDialog from "@/components/ReportFileDialog";
import ProfessorNoteModal from "@/components/ProfessorNoteModal";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

export default function Files() {
  const [, navigate] = useLocation();
  const { user } = useAuth({ redirectOnUnauthenticated: true });
  const prefersReduced = Boolean(useReducedMotion());

  useDocumentTitle("الأرشيف الأكاديمي");

  const [searchInput, setSearchInput] = useState(
    () => new URLSearchParams(window.location.search).get("q") || ""
  );
  const [searchQuery, setSearchQuery] = useState(searchInput);
  const [selectedType, setSelectedType] = useState<string>(
    () => new URLSearchParams(window.location.search).get("type") || ""
  );
  const [selectedYear, setSelectedYear] = useState<string>(
    () => new URLSearchParams(window.location.search).get("year") || ""
  );
  const [activeTab, setActiveTab] = useState<
    "current" | "all" | "favorites" | "my_uploads"
  >(() => (new URLSearchParams(window.location.search).get("tab") as any) || "all");
  const [sharedFileRef, setSharedFileRef] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get("file")
  );
  const sharedFileId = Number(sharedFileRef?.split("-", 1)[0]);
  const [sortBy, setSortBy] = useState<string>(
    () => new URLSearchParams(window.location.search).get("sort") || "newest"
  );
  const [viewMode, setViewMode] = useState<"grid" | "list">(
    () => (localStorage.getItem("filesViewMode") as any) || "grid"
  );
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // URL sync effect
  useEffect(() => {
    const params = new URLSearchParams();
    if (searchQuery) params.set("q", searchQuery);
    if (selectedType) params.set("type", selectedType);
    if (selectedYear) params.set("year", selectedYear);
    if (activeTab !== "all") params.set("tab", activeTab);
    if (sortBy !== "newest") params.set("sort", sortBy);
    if (sharedFileRef) params.set("file", sharedFileRef);

    const newUrl = `${window.location.pathname}${
      params.toString() ? "?" + params.toString() : ""
    }`;
    window.history.replaceState({}, "", newUrl);
  }, [searchQuery, selectedType, selectedYear, activeTab, sortBy, sharedFileRef]);

  // View mode persistence
  useEffect(() => {
    localStorage.setItem("filesViewMode", viewMode);
  }, [viewMode]);

  // Security & Actions State
  const [fileToDelete, setFileToDelete] = useState<number | null>(null);
  const [fileToEdit, setFileToEdit] = useState<any | null>(null);
  const [offset, setOffset] = useState(0);
  const [allFiles, setAllFiles] = useState<any[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<string>("");
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [canLoadMore, setCanLoadMore] = useState(true);
  const [previewFile, setPreviewFile] = useState<any | null>(null);
  const [fileDetailsToShow, setFileDetailsToShow] = useState<any>(null);
  const [fileToReport, setFileToReport] = useState<{ id: number; fileName?: string; subject?: string } | null>(null);
  const [notePopup, setNotePopup] = useState<{
    fileId: number;
    doctorBadge: string | null;
    note: string;
    version: number;
  } | null>(null);
  const sharedFileViewed = useRef<number | null>(null);

  const activeFilterCount = useMemo(() => {
    return [
      selectedYear,
      selectedSubject,
      selectedDoctor,
      sortBy !== "newest" ? sortBy : "",
    ].filter(Boolean).length;
  }, [selectedYear, selectedSubject, selectedDoctor, sortBy]);

  const resetFilters = () => {
    setSelectedType("");
    setSelectedYear("");
    setSelectedSubject("");
    setSelectedDoctor("");
    setSortBy("newest");
    setOffset(0);
  };

  // Announcements Logic
  const [dismissedAnnouncements, setDismissedAnnouncements] = useState<number[]>(
    () => {
      try {
        return JSON.parse(localStorage.getItem("dismissed_announcements") || "[]");
      } catch {
        return [];
      }
    }
  );

  const announcementsQuery = trpc.announcements.getAll.useQuery(undefined, {
    enabled: !!user,
  });

  const activeAnnouncements = useMemo(() => {
    return (
      announcementsQuery.data?.filter(
        (a) => !dismissedAnnouncements.includes(a.id)
      ) || []
    );
  }, [announcementsQuery.data, dismissedAnnouncements]);

  const dismissAnnouncement = (id: number) => {
    const next = [...dismissedAnnouncements, id];
    setDismissedAnnouncements(next);
    localStorage.setItem("dismissed_announcements", JSON.stringify(next));
  };

  const trpcContext = trpc.useContext();
  const incrementViewsMutation = trpc.files.incrementViews.useMutation();
  const sharedFileQuery = trpc.files.shareDetails.useQuery(
    { fileId: Number.isSafeInteger(sharedFileId) && sharedFileId > 0 ? sharedFileId : 0 },
    { enabled: !!user && Number.isSafeInteger(sharedFileId) && sharedFileId > 0, retry: false }
  );

  useEffect(() => {
    const file = sharedFileQuery.data;
    if (!file) return;
    setPreviewFile(file);
    if (sharedFileViewed.current !== file.id) {
      sharedFileViewed.current = file.id;
      incrementViewsMutation.mutate({ fileId: file.id });
    }
  }, [sharedFileQuery.data]);

  useEffect(() => {
    if (!sharedFileQuery.error || !sharedFileRef) return;
    toast.error(sharedFileQuery.error.message || "الملف غير متاح لهذا الحساب");
    setSharedFileRef(null);
  }, [sharedFileQuery.error, sharedFileRef]);

  const closePreview = () => {
    setPreviewFile(null);
    setSharedFileRef(null);
  };

  const enrolledSubjectNames = useMemo(() => {
    if (!user?.enrolledCourses) return [];
    try {
      const courses =
        typeof user.enrolledCourses === "string"
          ? JSON.parse(user.enrolledCourses)
          : user.enrolledCourses;
      if (!Array.isArray(courses)) return [];

      return courses
        .flatMap((c: any) => {
          if (typeof c === "string") {
            const parts = c.split(" - ");
            return parts.length > 1
              ? [parts[0].trim(), parts[1].trim()]
              : [c.trim()];
          }
          const name = c.name || c.title || "";
          return [name.trim()];
        })
        .filter(Boolean);
    } catch {
      return [];
    }
  }, [user?.enrolledCourses]);

  const observerTarget = useRef<HTMLDivElement | null>(null);

  const filesQuery = trpc.files.list.useQuery({
    search: searchQuery,
    fileType: selectedType || undefined,
    year:
      selectedYear && !isNaN(parseInt(selectedYear))
        ? parseInt(selectedYear)
        : undefined,
    subject: selectedSubject || undefined,
    subjects:
      activeTab === "current"
        ? enrolledSubjectNames.length > 0
          ? enrolledSubjectNames.join(",")
          : "_NONE_"
        : undefined,
    doctorName: selectedDoctor || undefined,
    limit: 12,
    offset: offset,
  });

  // Effect to append files when offset changes or query succeeds
  useEffect(() => {
    if (filesQuery.data && Array.isArray(filesQuery.data)) {
      if (filesQuery.data.length < 12) {
        setCanLoadMore(false);
      } else {
        setCanLoadMore(true);
      }

      if (offset === 0) {
        setAllFiles(filesQuery.data);
      } else {
        setAllFiles((prev) => {
          if (!Array.isArray(prev)) return filesQuery.data || [];
          const existingIds = new Set(prev.map((f) => f?.id).filter(Boolean));
          const newFiles = filesQuery.data!.filter(
            (f) => f && !existingIds.has(f.id)
          );
          return [...prev, ...newFiles];
        });
      }
    }
  }, [filesQuery.data, offset]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0].isIntersecting &&
          canLoadMore &&
          !filesQuery.isFetching
        ) {
          setOffset((prev) => prev + 12);
        }
      },
      { threshold: 1.0 }
    );

    const target = observerTarget.current;
    if (target) {
      observer.observe(target);
    }

    return () => {
      if (target) {
        observer.unobserve(target);
      }
    };
  }, [canLoadMore, filesQuery.isFetching]);

  const favoritesQuery = trpc.files.getFavorites.useQuery(undefined, {
    enabled: activeTab === "favorites",
  });

  const myFilesQuery = trpc.files.myFiles.useQuery(undefined, {
    enabled: activeTab === "my_uploads",
  });

  const isInitialLoading =
    (activeTab === "favorites" && favoritesQuery.isLoading) ||
    (activeTab === "my_uploads" && myFilesQuery.isLoading) ||
    ((activeTab === "all" || activeTab === "current") &&
      filesQuery.isLoading &&
      offset === 0);

  const isBackgroundRefreshing =
    !isInitialLoading &&
    (filesQuery.isFetching ||
      favoritesQuery.isFetching ||
      myFilesQuery.isFetching);

  const activeError =
    activeTab === "favorites"
      ? favoritesQuery.error
      : activeTab === "my_uploads"
      ? myFilesQuery.error
      : filesQuery.error;

  const retryActiveQuery = () => {
    if (activeTab === "favorites") {
      favoritesQuery.refetch();
    } else if (activeTab === "my_uploads") {
      myFilesQuery.refetch();
    } else {
      filesQuery.refetch();
    }
  };

  const filteredFiles = useMemo(() => {
    let files: any[] = [];
    if (activeTab === "favorites") {
      files = [...(favoritesQuery.data || [])];
    } else if (activeTab === "my_uploads") {
      files = [...(myFilesQuery.data || [])].filter(
        (f) => f && user?.studentDbId && f.uploadedByStudentID === user.studentDbId
      );
    } else {
      files = [...allFiles];
    }

    if (activeTab === "current" && enrolledSubjectNames.length > 0) {
      files = files.filter(
        (f) =>
          f &&
          f.subject &&
          enrolledSubjectNames.some((name) => {
              if (!name) return false;
              const normalize = (value: string) => value.toLocaleLowerCase("ar").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
              const s = normalize(f.subject);
              const n = normalize(name);
              return s === n || (Math.min(s.length, n.length) >= 5 && (s.includes(n) || n.includes(s)));
            })
      );
    }

    if (sortBy === "oldest") {
      files.sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
    } else if (sortBy === "most_downloaded") {
      files.sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
    } else if (sortBy === "alphabetical") {
      files.sort((a, b) => a.fileName.localeCompare(b.fileName, "ar"));
    } else {
      files.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }

    return files;
  }, [
    allFiles,
    favoritesQuery.data,
    myFilesQuery.data,
    activeTab,
    enrolledSubjectNames,
    user?.studentDbId,
    sortBy,
  ]);

  // Mutations
  const deleteFileMutation = trpc.files.delete.useMutation({
    onMutate: async ({ fileId }) => {
      await trpcContext.files.list.cancel();
      await trpcContext.files.myFiles.cancel();

      const previousFiles = trpcContext.files.list.getData();
      setAllFiles((prev) => prev.filter((f) => f.id !== fileId));

      return { previousFiles };
    },
    onError: (err, _newFile, context: any) => {
      toast.error(
        formatArabicError(err, "فشل حذف الملف، يرجى المحاولة مرة أخرى.")
      );
      if (context?.previousFiles) {
        trpcContext.files.list.setData(undefined, context.previousFiles);
      }
    },
    onSuccess: () => {
      setFileToDelete(null);
      toast.success("تم حذف الملف نهائياً بنجاح");
    },
    onSettled: () => {
      filesQuery.refetch();
      favoritesQuery.refetch();
      myFilesQuery.refetch();
    },
  });

  const toggleFavoriteMutation = trpc.files.toggleFavorite.useMutation({
    onMutate: async ({ fileId }) => {
      await trpcContext.files.list.cancel();
      await trpcContext.files.getFavorites.cancel();

      const previousFiles = trpcContext.files.list.getData();
      const previousFavorites = trpcContext.files.getFavorites.getData();

      setAllFiles((prev) =>
        prev.map((f) =>
          f.id === fileId ? { ...f, isFavorite: !f.isFavorite } : f
        )
      );

      return { previousFiles, previousFavorites };
    },
    onError: (err, _newFile, context: any) => {
      toast.error(
        formatArabicError(
          err,
          "تعذر تحديث المفضلة حالياً، تحقق من اتصالك بالإنترنت."
        )
      );
      if (context?.previousFiles) {
        trpcContext.files.list.setData(undefined, context.previousFiles);
      }
      if (context?.previousFavorites) {
        trpcContext.files.getFavorites.setData(
          undefined,
          context.previousFavorites
        );
      }
    },
    onSuccess: (data) => {
      toast.success(
        data.isFavorite ? "تمت الإضافة للمفضلة" : "تمت الإزالة من المفضلة"
      );
    },
    onSettled: () => {
      filesQuery.refetch();
      favoritesQuery.refetch();
    },
  });

  const reportFileMutation = trpc.files.report.useMutation({
    onSuccess: (data) => {
      toast.success(data.message);
      filesQuery.refetch();
    },
    onError: (err: any) =>
      toast.error(
        formatArabicError(err, "تعذر إرسال البلاغ حالياً، يرجى المحاولة لاحقاً.")
      ),
  });

  const editFileMutation = trpc.files.edit.useMutation({
    onSuccess: () => {
      toast.success("تم تحديث بيانات الملف بنجاح");
      setFileToEdit(null);
      filesQuery.refetch();
    },
    onError: (err: any) =>
      toast.error(
        formatArabicError(err, "تعذر تحديث بيانات الملف، يرجى المحاولة مرة أخرى.")
      ),
  });

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      setSearchQuery(searchInput);
      setOffset(0);
    }, 300);

    return () => clearTimeout(handler);
  }, [searchInput]);

  // Immediate click response — handles video facade & professor note versioning
  const downloadFileMutation = trpc.files.download.useMutation();
  const handleDownload = async (fileId: number, fileName: string, fileObj?: any) => {
    if (fileObj?.kind === "video") {
      setPreviewFile(fileObj);
      incrementViewsMutation.mutate({ fileId });
      return;
    }

    const isProfessorItem =
      fileObj?.source === "professor" || fileObj?.uploaderRole === "professor";

    if (isProfessorItem) {
      try {
        const res = await downloadFileMutation.mutateAsync({ fileId });
        if (res.shouldShowProfessorNote && res.professorNote) {
          setNotePopup({
            fileId,
            doctorBadge:
              res.doctorDisplayBadge ||
              fileObj?.doctorDisplayBadge ||
              "د. أستاذ المادة",
            note: res.professorNote,
            version: res.professorNoteVersion,
          });
        }
        const link = document.createElement("a");
        link.href = res.url;
        link.rel = "noreferrer";
        link.setAttribute("download", res.fileName || fileName);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success("بدء التحميل...");
      } catch (err: any) {
        toast.error(formatArabicError(err, "تعذّر تجهيز رابط التحميل حالياً."));
      }
      return;
    }

    const url = buildApiUrl(`/api/files/download/${fileId}`);

    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast.success("بدء التحميل...");
  };

  if (!user) return null;

  const tabs = [
    { id: "all", label: "الأرشيف", icon: <LayoutGrid size={18} /> },
    { id: "current", label: "موادي", icon: <Sparkles size={18} /> },
    { id: "my_uploads", label: "مساهماتي", icon: <Upload size={18} /> },
    { id: "favorites", label: "المفضلة", icon: <Heart size={18} /> },
  ] as const;

  return (
    <div
      style={{
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
      }}
      className="files-screen min-h-screen overflow-x-hidden relative"
      dir="rtl"
    >
      {/* Main content container — single safe-area is handled by App <main> */}
      <div className="w-full px-4 md:px-12 relative z-10 pb-8 md:pb-10">
        <div className="hidden md:block pt-6">
          <Navbar />
        </div>

        {/* --- MOBILE HEADER, SEARCH & FILTER SHEET --- */}
        <div className="md:hidden flex flex-col w-full mb-6 pt-4 relative">
          {/* Mobile Top Bar */}
          <div className="flex items-center justify-between w-full mb-5">
            <div className="flex items-center gap-3">
              <div
                className="w-12 h-12 rounded-full flex items-center justify-center text-primary font-semibold text-lg"
                style={{
                  backgroundColor: "var(--glass-white)",
                  border: "1px solid var(--border-pink)",
                }}
              >
                {user?.fullName?.charAt(0) || "U"}
              </div>
            </div>
            <Logo className="scale-75 origin-left" />
          </div>

          {/* Mobile Hero Text */}
          <div className="flex flex-col gap-1.5 mb-5 text-right w-full">
            <h1 className="text-3xl font-semibold tracking-tight text-foreground">
              الأرشيف الأكاديمي
            </h1>
            <p
              className="text-base font-medium opacity-85 leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              تصفح وشارك المصادر الأكاديمية مع زملائك في بيئة تعليمية متكاملة
            </p>
          </div>

          {/* Mobile Search + Filter Sheet Trigger */}
          <div className="flex items-center gap-2.5 w-full mb-4">
            <div className="relative flex-1">
              <Search
                className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5 opacity-60 pointer-events-none"
                style={{ color: "var(--text-primary)" }}
              />
              <Input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="ابحث عن ملف أو مادة..."
                className="w-full h-12 pr-12 pl-4 rounded-2xl text-base outline-none border text-right shadow-sm"
                style={{
                  backgroundColor: "var(--glass-white)",
                  borderColor: "var(--border-pink)",
                  color: "var(--text-primary)",
                }}
              />
            </div>

            <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  aria-label="الفلاتر والترتيب"
                  className="h-12 min-w-12 px-4 rounded-2xl font-bold text-base flex items-center gap-2 shrink-0 relative border"
                  style={{
                    backgroundColor:
                      activeFilterCount > 0
                      ? "hsl(var(--primary) / 0.12)"
                        : "var(--glass-white)",
                    borderColor:
                      activeFilterCount > 0
                        ? "var(--accent-primary)"
                        : "var(--border-pink)",
                    color: "var(--text-primary)",
                  }}
                >
                  <Filter className="size-5" />
                  <span>الفلاتر</span>
                  {activeFilterCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-full text-xs font-semibold bg-[var(--accent-primary)] text-white">
                      {activeFilterCount}
                    </span>
                  )}
                </Button>
              </SheetTrigger>

              <SheetContent
                side="bottom"
                dir="rtl"
                className="border-t px-5 pt-5"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-pink)",
                  color: "var(--text-primary)",
                }}
              >
                <SheetHeader className="text-right p-0 pb-2">
                  <SheetTitle
                    className="text-xl font-black"
                    style={{ color: "var(--text-primary)" }}
                  >
                    تصفية وترتيب الملفات
                  </SheetTitle>
                  <SheetDescription
                    className="text-base font-medium"
                    style={{ color: "var(--text-muted)" }}
                  >
                    اختر السنة أو المادة أو الأستاذ للوصول السريع للملف المطلوب.
                  </SheetDescription>
                </SheetHeader>

                <div className="flex flex-col gap-3.5 py-2 overflow-y-auto">
                  <div className="space-y-1.5">
                    <label className="block text-sm font-bold px-1">
                      السنة الدراسية
                    </label>
                    <div className="relative">
                      <select
                        value={selectedYear}
                        onChange={(e) => {
                          setSelectedYear(e.target.value);
                          setOffset(0);
                        }}
                        className="w-full h-12 rounded-xl px-4 pl-10 appearance-none outline-none text-base font-bold text-right border"
                        style={{
                          backgroundColor: "var(--glass-white)",
                          borderColor: "var(--border-pink)",
                          color: "var(--text-primary)",
                        }}
                        dir="rtl"
                      >
                        <option value="" className="bg-[#1a101f]">
                          كافة السنوات
                        </option>
                        {Array.from({ length: 6 }, (_, i) => 2020 + i).map(
                          (y) => (
                            <option key={y} value={y} className="bg-[#1a101f]">
                              {y}
                            </option>
                          )
                        )}
                      </select>
                      <ChevronDown className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 opacity-60 pointer-events-none" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-sm font-bold px-1">المادة</label>
                    <div className="relative">
                      <select
                        value={selectedSubject}
                        onChange={(e) => {
                          setSelectedSubject(e.target.value);
                          setOffset(0);
                        }}
                        className="w-full h-12 rounded-xl px-4 pl-10 appearance-none outline-none text-base font-bold text-right border"
                        style={{
                          backgroundColor: "var(--glass-white)",
                          borderColor: "var(--border-pink)",
                          color: "var(--text-primary)",
                        }}
                        dir="rtl"
                      >
                        <option value="" className="bg-[#1a101f]">
                          كافة المواد
                        </option>
                        {COURSES.map((c) => (
                          <option
                            key={c.code}
                            value={c.name}
                            className="bg-[#1a101f]"
                          >
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 opacity-60 pointer-events-none" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-sm font-bold px-1">
                      أستاذ المادة
                    </label>
                    <div className="relative">
                      <select
                        value={selectedDoctor}
                        onChange={(e) => {
                          setSelectedDoctor(e.target.value);
                          setOffset(0);
                        }}
                        className="w-full h-12 rounded-xl px-4 pl-10 appearance-none outline-none text-base font-bold text-right border"
                        style={{
                          backgroundColor: "var(--glass-white)",
                          borderColor: "var(--border-pink)",
                          color: "var(--text-primary)",
                        }}
                        dir="rtl"
                      >
                        <option value="" className="bg-[#1a101f]">
                          كافة الدكاترة
                        </option>
                        {PROFESSORS.map((p) => (
                          <option key={p} value={p} className="bg-[#1a101f]">
                            {p}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 opacity-60 pointer-events-none" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-sm font-bold px-1">
                      ترتيب النتائج
                    </label>
                    <div className="relative">
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                        className="w-full h-12 rounded-xl px-4 pl-10 appearance-none outline-none text-base font-bold text-right border"
                        style={{
                          backgroundColor: "var(--glass-white)",
                          borderColor: "var(--border-pink)",
                          color: "var(--text-primary)",
                        }}
                        dir="rtl"
                      >
                        <option value="newest" className="bg-[#1a101f]">
                          الأحدث أولاً
                        </option>
                        <option value="oldest" className="bg-[#1a101f]">
                          الأقدم أولاً
                        </option>
                        <option
                          value="most_downloaded"
                          className="bg-[#1a101f]"
                        >
                          الأكثر تحميلاً
                        </option>
                        <option value="alphabetical" className="bg-[#1a101f]">
                          أبجدي (أ - ي)
                        </option>
                      </select>
                      <ArrowUpDown className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 opacity-60 pointer-events-none" />
                    </div>
                  </div>
                </div>

                <SheetFooter className="flex-row gap-3 p-0 pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resetFilters}
                    className="flex-1 h-12 rounded-xl font-bold text-base border"
                    style={{
                      borderColor: "var(--border-pink)",
                      color: "var(--text-primary)",
                    }}
                  >
                    إعادة ضبط
                  </Button>
                  <SheetClose asChild>
                    <Button
                      type="button"
                      className="flex-[2] h-12 rounded-xl font-bold text-base text-white border-none"
                      style={{ background: "var(--button-gradient)" }}
                    >
                      عرض النتائج ({filteredFiles.length})
                    </Button>
                  </SheetClose>
                </SheetFooter>
              </SheetContent>
            </Sheet>
          </div>

          {/* Mobile Section Tabs */}
          <div
            className="flex items-center gap-2 overflow-x-auto scrollbar-hide mb-3 pb-1 w-full"
            style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setOffset(0);
                }}
                className="min-h-12 px-4 rounded-full whitespace-nowrap text-base font-bold border transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100 shrink-0 flex items-center gap-2"
                style={{
                  background:
                    activeTab === tab.id
                      ? "var(--button-gradient)"
                      : "var(--glass-white)",
                  color: activeTab === tab.id ? "white" : "var(--text-primary)",
                  borderColor:
                    activeTab === tab.id
                      ? "var(--accent-primary)"
                      : "var(--border-pink)",
                }}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          {/* Mobile Categories Pill Scroll */}
          <div
            className="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-1 w-full"
            style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
          >
            {[
              { id: "", label: "كافة الفئات" },
              { id: "exam_mid", label: "امتحانات نصفية" },
              { id: "exam_final", label: "امتحانات نهائية" },
              { id: "summary", label: "ملخصات" },
              { id: "curriculum", label: "ملازم ومناهج" },
            ].map((cat) => (
              <button
                key={cat.label}
                type="button"
                onClick={() => {
                  setSelectedType(cat.id);
                  setOffset(0);
                }}
                className="min-h-12 px-4 rounded-full whitespace-nowrap text-base font-bold border transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100 shrink-0 flex items-center justify-center"
                style={{
                  backgroundColor:
                    selectedType === cat.id
                      ? "var(--accent-primary)"
                      : "var(--glass-white)",
                  color:
                    selectedType === cat.id ? "white" : "var(--text-primary)",
                  borderColor:
                    selectedType === cat.id
                      ? "var(--accent-primary)"
                      : "var(--border-pink)",
                }}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>
        {/* --- MOBILE HEADER END --- */}

        {/* Desktop Hero Section */}
        <div className="hidden md:flex flex-col md:flex-row items-center justify-between w-full md:pt-[80px] md:pb-[36px] gap-6">
          <div className="w-full flex flex-col items-start text-right gap-3">
            <h1
              className="text-4xl font-semibold tracking-tight text-foreground"
            >
              الأرشيف الأكاديمي
            </h1>
            <p
              className="text-lg font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              تصفح وشارك المصادر الأكاديمية مع زملائك في بيئة تعليمية متكاملة
            </p>
          </div>

          <div className="w-auto flex justify-end">
            <Button
              onClick={() => navigate("/upload")}
              className="w-[240px] h-14 rounded-2xl font-bold text-base flex items-center justify-center gap-3 shadow-[0_10px_30px_rgba(66,109,114,0.3)]"
              style={{
                background: "var(--button-gradient)",
                color: "white",
                border: "none",
              }}
            >
              <Upload size={22} />
              رفع ملف جديد
            </Button>
          </div>
        </div>

        {/* Announcements appear just below the page heading on desktop and mobile. */}
        <AnimatePresence initial={false}>
          {activeAnnouncements.length > 0 && (
            <div className="mt-4 mb-6 flex flex-col gap-3">
              {activeAnnouncements.map((ann) => (
                <m.div
                  key={ann.id}
                  variants={notificationVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  data-tone={ann.tone || "neutral"}
                  className="announcement-card flex flex-col gap-4 rounded-2xl border p-4 sm:p-5 relative overflow-hidden bg-background/75 backdrop-blur-xl"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="mb-2 flex items-center gap-2 text-xs font-semibold opacity-75">
                        {ann.sticker ? <span aria-hidden="true">{ann.sticker}</span> : <Megaphone className="h-4 w-4" aria-hidden="true" />}
                        <span>إعلان من الكلية</span>
                      </div>
                      <h3 className="mb-2 text-xl font-semibold leading-snug md:text-2xl">
                        {ann.title || "مستجدات تهمّك"}
                      </h3>
                      <p className="text-sm leading-7 whitespace-pre-wrap md:text-base">
                        {ann.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="إخفاء الإعلان"
                      onClick={() => dismissAnnouncement(ann.id)}
                      className="size-10 min-h-10 min-w-10 shrink-0 flex items-center justify-center rounded-xl text-current hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <X size={18} />
                    </button>
                  </div>
                  {ann.imageUrl && (
                    <img
                      src={ann.imageUrl}
                      alt={ann.title ? `صورة إعلان: ${ann.title}` : "صورة إعلان الكلية"}
                      loading="lazy"
                      className="max-h-72 w-full rounded-xl border border-black/5 object-cover sm:max-h-80"
                    />
                  )}
                </m.div>
              ))}
            </div>
          )}
        </AnimatePresence>

        {/* Desktop Search Section */}
        <div className="hidden md:block w-full mb-8">
          <div className="relative w-full">
            <Search
              className="absolute right-5 top-1/2 -translate-y-1/2 h-6 w-6 pointer-events-none"
              style={{ color: "var(--text-muted)" }}
            />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="ابحث في كافة ملفات المنصة..."
              className="w-full h-14 pr-14 pl-4 rounded-2xl text-base outline-none border text-right shadow-sm"
              style={{
                backgroundColor: "var(--glass-white)",
                borderColor: "var(--border-pink)",
                color: "var(--text-primary)",
              }}
            />
          </div>
        </div>

        {/* Desktop Filter Section */}
        <div
          className="hidden md:block mb-8 sticky top-[70px] z-30 py-3"
          style={{ backgroundColor: "var(--bg-primary)" }}
        >
          <div className="flex flex-col gap-4 w-full">
            {/* Category Tabs */}
            <div
              className="flex items-center gap-3 w-full overflow-x-auto pb-1 scrollbar-hide"
              style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
            >
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setOffset(0);
                  }}
                  className={`min-h-12 flex items-center justify-center gap-2 px-6 rounded-full text-base tracking-wide font-bold whitespace-nowrap transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100 ${
                    activeTab === tab.id
                      ? "text-primary-foreground border-b-2 border-[var(--accent-primary)]"
                      : "bg-transparent text-[var(--text-secondary)] opacity-80 hover:opacity-100 hover:bg-[var(--glass-white)] border-b-2 border-transparent"
                  }`}
                  style={
                    activeTab === tab.id
                      ? { background: "var(--button-gradient)" }
                      : {}
                  }
                >
                  {tab.icon}
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Dropdowns — h-12 and text-base */}
            <div className="flex flex-nowrap overflow-x-auto gap-3 w-full pb-1 scrollbar-hide">
              <div className="relative min-w-[150px] flex-1">
                <select
                  value={selectedType}
                  onChange={(e) => {
                    setSelectedType(e.target.value);
                    setOffset(0);
                  }}
                  className="w-full h-12 rounded-xl px-4 pl-9 text-base outline-none appearance-none cursor-pointer font-medium bg-[var(--glass-white)] border border-[var(--border-pink)] text-[var(--text-primary)]"
                >
                  <option value="" className="bg-[#2d1020]">
                    كافة الأنواع
                  </option>
                  <option value="exam_mid" className="bg-[#2d1020]">
                    نصفي
                  </option>
                  <option value="exam_final" className="bg-[#2d1020]">
                    نهائي
                  </option>
                  <option value="summary" className="bg-[#2d1020]">
                    ملخص
                  </option>
                  <option value="curriculum" className="bg-[#2d1020]">
                    منهج
                  </option>
                </select>
                <ChevronDown className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 opacity-70 pointer-events-none" />
              </div>

              <div className="relative min-w-[150px] flex-1">
                <select
                  value={selectedYear}
                  onChange={(e) => {
                    setSelectedYear(e.target.value);
                    setOffset(0);
                  }}
                  className="w-full h-12 rounded-xl px-4 pl-9 text-base outline-none appearance-none cursor-pointer font-medium bg-[var(--glass-white)] border border-[var(--border-pink)] text-[var(--text-primary)]"
                >
                  <option value="" className="bg-[#2d1020]">
                    كافة السنين
                  </option>
                  {Array.from({ length: 6 }, (_, i) => 2020 + i).map((y) => (
                    <option key={y} value={y} className="bg-[#2d1020]">
                      {y}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 opacity-70 pointer-events-none" />
              </div>

              {activeTab === "all" && (
                <>
                  <div className="relative min-w-[160px] flex-1">
                    <select
                      value={selectedSubject}
                      onChange={(e) => {
                        setSelectedSubject(e.target.value);
                        setOffset(0);
                      }}
                      className="w-full h-12 rounded-xl px-4 pl-9 text-base outline-none appearance-none cursor-pointer font-medium bg-[var(--glass-white)] border border-[var(--border-pink)] text-[var(--text-primary)]"
                    >
                      <option value="" className="bg-[#2d1020]">
                        كافة المواد
                      </option>
                      {COURSES.map((c) => (
                        <option
                          key={c.code}
                          value={c.name}
                          className="bg-[#2d1020]"
                        >
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 opacity-70 pointer-events-none" />
                  </div>

                  <div className="relative min-w-[160px] flex-1">
                    <select
                      value={selectedDoctor}
                      onChange={(e) => {
                        setSelectedDoctor(e.target.value);
                        setOffset(0);
                      }}
                      className="w-full h-12 rounded-xl px-4 pl-9 text-base outline-none appearance-none cursor-pointer font-medium bg-[var(--glass-white)] border border-[var(--border-pink)] text-[var(--text-primary)]"
                    >
                      <option value="" className="bg-[#2d1020]">
                        كافة الدكاترة
                      </option>
                      {PROFESSORS.map((p) => (
                        <option key={p} value={p} className="bg-[#2d1020]">
                          {p}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 opacity-70 pointer-events-none" />
                  </div>
                </>
              )}
            </div>

            {/* Sort & View Options — 48×48px minimum controls */}
            <div className="flex flex-row justify-between items-center w-full gap-4 pt-1">
              <div
                className="flex items-center rounded-xl border overflow-hidden"
                style={{ borderColor: "var(--border-pink)" }}
              >
                <button
                  type="button"
                  aria-label="عرض شبكي"
                  onClick={() => setViewMode("grid")}
                  className={`size-12 min-h-12 min-w-12 flex items-center justify-center transition-colors ${
                    viewMode === "grid"
                      ? "bg-[var(--accent-primary)] text-white"
                      : "bg-[var(--glass-white)] text-[var(--text-muted)] hover:text-foreground"
                  }`}
                >
                  <LayoutGrid size={18} />
                </button>
                <button
                  type="button"
                  aria-label="عرض قائمة"
                  onClick={() => setViewMode("list")}
                  className={`size-12 min-h-12 min-w-12 flex items-center justify-center transition-colors ${
                    viewMode === "list"
                      ? "bg-[var(--accent-primary)] text-white"
                      : "bg-[var(--glass-white)] text-[var(--text-muted)] hover:text-foreground"
                  }`}
                >
                  <Menu size={18} />
                </button>
              </div>

              <div className="flex items-center gap-4">
                <div className="hidden sm:flex text-base font-medium items-center gap-1.5 text-muted-foreground">
                  <Folder className="w-4 h-4" />
                  {filteredFiles.length} ملف متوفر
                </div>
                <div className="relative">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="h-12 rounded-xl px-4 pl-9 text-base outline-none appearance-none cursor-pointer font-medium bg-[var(--glass-white)] border border-[var(--border-pink)] text-[var(--text-primary)]"
                  >
                    <option value="newest" className="bg-[#2d1020]">
                      الأحدث
                    </option>
                    <option value="oldest" className="bg-[#2d1020]">
                      الأقدم
                    </option>
                    <option value="most_downloaded" className="bg-[#2d1020]">
                      الأكثر تحميلاً
                    </option>
                    <option value="alphabetical" className="bg-[#2d1020]">
                      أبجدي (أ-ي)
                    </option>
                  </select>
                  <ArrowUpDown className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 opacity-70 pointer-events-none text-[var(--accent-primary)]" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Visible inline network activity indicator for filter/search/tab updates */}
        <AnimatePresence initial={false}>
          {isBackgroundRefreshing && (
            <m.div
              variants={notificationVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              role="status"
              aria-live="polite"
              className="mb-4 inline-flex items-center gap-2.5 px-4 py-2 rounded-full border text-sm font-bold"
              style={{
                backgroundColor: "var(--glass-white)",
                borderColor: "var(--border-pink)",
                color: "var(--text-primary)",
              }}
            >
              <Loader2 className="size-4 animate-spin text-[var(--accent-primary)]" />
              <span>جاري تحديث النتائج...</span>
            </m.div>
          )}
        </AnimatePresence>

        {/* Files Grid / Loading Skeletons / Clear Arabic Error / Empty State */}
        {isInitialLoading ? (
          <div
            aria-busy="true"
            aria-label="جاري تحميل الملفات"
            className={`grid ${
              viewMode === "grid"
                ? "grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]"
                : "grid-cols-1"
            } gap-4 lg:gap-6`}
          >
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="gita-card min-h-[220px] p-6 flex flex-col justify-between"
              >
                <div className="flex justify-between items-start">
                  <Skeleton className="w-20 h-8 rounded-full" />
                  <div className="flex gap-2">
                    <Skeleton className="size-12 rounded-2xl" />
                    <Skeleton className="size-12 rounded-full" />
                  </div>
                </div>
                <div className="space-y-3 my-6">
                  <Skeleton className="h-5 w-3/4 rounded-lg" />
                  <Skeleton className="h-4 w-1/2 rounded-lg" />
                </div>
                <div className="flex gap-2.5 mt-auto pt-3 border-t border-white/5">
                  <Skeleton className="size-12 rounded-full" />
                  <Skeleton className="size-12 rounded-full" />
                  <Skeleton className="size-12 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : activeError ? (
          <div
            role="alert"
            className="gita-card max-w-xl mx-auto my-12 p-8 text-center flex flex-col items-center gap-4 border"
            style={{ borderColor: "rgba(239,68,68,0.35)" }}
          >
            <div className="size-14 rounded-2xl bg-red-500/15 text-red-400 flex items-center justify-center">
              <AlertTriangle className="size-7" />
            </div>
            <h2
              className="text-xl font-black"
              style={{ color: "var(--text-primary)" }}
            >
              تعذر تحميل الملفات
            </h2>
            <p
              className="text-base font-medium leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              {formatArabicError(
                activeError,
                "تعذر الاتصال بالخادم لتحميل الملفات. يرجى التحقق من اتصال الإنترنت والمحاولة مرة أخرى."
              )}
            </p>
            <Button
              type="button"
              onClick={retryActiveQuery}
              className="h-12 px-6 rounded-xl font-bold text-base text-white flex items-center gap-2 border-none"
              style={{ background: "var(--button-gradient)" }}
            >
              <RefreshCw className="size-5" />
              إعادة المحاولة
            </Button>
          </div>
        ) : filteredFiles.length === 0 ? (
          <>
            <div className="hidden md:block">
              <EmptyState />
            </div>
            <div className="md:hidden flex flex-col items-center justify-center text-center mt-12 mb-12 px-4">
              <div className="relative w-[180px] h-[140px] mb-6">
                <div className="absolute inset-0 bg-[#ffd7a0] rounded-xl transform -rotate-6 shadow-lg border border-orange-200" />
                <div className="absolute inset-0 bg-[#ffb74d] rounded-xl shadow-xl flex items-center justify-center border border-orange-300">
                  <div className="absolute top-[-10px] right-4 bg-white/80 p-2 rounded transform rotate-12 shadow-sm border border-gray-100">
                    <FileText size={24} className="text-gray-400" />
                  </div>
                  <div className="absolute top-[-20px] left-8 bg-white/90 p-2 rounded transform -rotate-12 shadow-sm border border-gray-100">
                    <FileText size={32} className="text-gray-300" />
                  </div>
                </div>
              </div>
              <h2 className="text-2xl font-semibold text-foreground mb-2 tracking-tight">
                لا توجد ملفات حالياً
              </h2>
              <p className="text-base font-medium text-muted-foreground mb-6 leading-relaxed">
                كن أول من يشارك في بناء هذا الأرشيف!
                <br />
                لا توجد ملفات مطابقة في هذا القسم بعد.
              </p>
              <Button
                onClick={() => navigate("/upload")}
                className="w-full h-12 rounded-xl font-semibold"
              >
                رفع ملف الآن
              </Button>
            </div>
          </>
        ) : (
          <>
            <div
              className={`grid ${
                viewMode === "grid"
                  ? "grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]"
                  : "grid-cols-1"
              } gap-4 lg:gap-6`}
            >
              {filteredFiles.map((file: any, index: number) => {
                const isOwner =
                  file.uploadedByStudentID === user.studentDbId || user.isAdmin;
                const shouldStagger =
                  !prefersReduced && offset === 0 && index < 8;
                const isTogglingThisFav =
                  toggleFavoriteMutation.isPending &&
                  toggleFavoriteMutation.variables?.fileId === file.id;

                const cardContent = (
                  <>
                    {/* Top Actions */}
                    <div
                      className={`flex justify-between items-start ${
                        viewMode === "list" ? "flex-col gap-2 w-1/4" : "mb-2"
                      }`}
                    >
                      <div className="flex flex-col gap-2 items-start">
                        {isOwner && (
                          <div
                            className="mt-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {file.status === "pending" && (
                              <div className="px-2.5 py-1 rounded-full bg-orange-500/10 text-orange-400 border border-orange-500/20 text-xs font-bold flex items-center gap-1">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />{" "}
                                قيد المراجعة
                              </div>
                            )}
                            {file.status === "approved" && (
                              <div className="px-2.5 py-1 rounded-full bg-green-500/10 text-green-400 border border-green-500/20 text-xs font-bold flex items-center gap-1">
                                <CheckCircle className="w-3.5 h-3.5" /> منشور
                              </div>
                            )}
                            {file.status === "rejected" && (
                              <div className="group relative">
                                <div className="px-2.5 py-1 rounded-full bg-red-500/10 text-red-400 border border-red-500/20 text-xs font-bold flex items-center gap-1 cursor-help">
                                  <X className="w-3.5 h-3.5" /> مرفوض
                                </div>
                                <div className="hidden group-hover:block absolute top-full right-0 mt-1 w-48 p-2 bg-red-950/95 border border-red-500/50 rounded-lg text-xs text-white z-20 shadow-xl">
                                  <strong>سبب الرفض:</strong>{" "}
                                  {file.rejectionReason || "غير محدد"}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {(file.source === "professor" || file.uploaderRole === "professor") && (
                          <div
                            className="mt-1 flex flex-wrap items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div
                              className="px-2.5 py-1 rounded-full border text-xs font-black flex items-center gap-1"
                              style={{
                                backgroundColor: "var(--bg-secondary)",
                                borderColor: "var(--border-pink)",
                                color: "var(--accent-primary)",
                              }}
                              title="محتوى منشور من أستاذ المادة"
                            >
                              <GraduationCap className="w-3.5 h-3.5" />
                              {file.doctorDisplayBadge ||
                                (file.doctorName ? `د. ${file.doctorName}` : "د. أستاذ المادة")}
                            </div>
                            {file.kind === "video" && (
                              <div
                                className="px-2 py-0.5 rounded-full border text-[11px] font-bold flex items-center gap-1"
                                style={{
                                  backgroundColor: "var(--bg-secondary)",
                                  borderColor: "var(--border-pink)",
                                  color: "var(--text-primary)",
                                }}
                              >
                                <Video className="w-3 h-3" />
                                فيديو
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Card Top Buttons — 48×48px minimum */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label={
                            file.isFavorite
                              ? "إزالة من المفضلة"
                              : "إضافة إلى المفضلة"
                          }
                          disabled={isTogglingThisFav}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavoriteMutation.mutate({ fileId: file.id });
                          }}
                          className="size-12 min-h-12 min-w-12 rounded-2xl flex items-center justify-center border transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100 shrink-0"
                          style={{
                            color: file.isFavorite
                              ? "var(--accent-primary)"
                              : "var(--text-muted)",
                            backgroundColor: "var(--glass-white)",
                            borderColor: "var(--border-pink)",
                          }}
                        >
                          {isTogglingThisFav ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Heart
                              size={18}
                              className={file.isFavorite ? "fill-current" : ""}
                            />
                          )}
                        </button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              aria-label="خيارات الملف"
                              onClick={(e) => e.stopPropagation()}
                              className="size-12 min-h-12 min-w-12 flex items-center justify-center rounded-full border transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
                              style={{
                                color: "var(--text-muted)",
                                backgroundColor: "var(--glass-white)",
                                borderColor: "var(--border-pink)",
                              }}
                            >
                              <Menu size={18} />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="w-48 border"
                            style={{
                              backgroundColor: "var(--bg-cards)",
                              backdropFilter: "blur(24px)",
                              borderColor: "var(--border-pink)",
                              color: "var(--text-primary)",
                            }}
                          >
                            {isOwner && (
                              <DropdownMenuItem
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFileToEdit(file);
                                }}
                                className="flex items-center gap-2 cursor-pointer hover:bg-[var(--glass-white)] min-h-12 text-base"
                              >
                                <Pencil size={16} /> تعديل
                              </DropdownMenuItem>
                            )}
                            {isOwner ? (
                              <DropdownMenuItem
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFileToDelete(file.id);
                                }}
                                className="flex items-center gap-2 cursor-pointer text-red-400 hover:bg-[var(--glass-white)] min-h-12 text-base"
                              >
                                <Trash2 size={16} /> حذف
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFileToReport({
                                    id: file.id,
                                    fileName: file.fileName,
                                    subject: file.subject,
                                  });
                                }}
                                className="flex items-center gap-2 cursor-pointer hover:bg-[var(--glass-white)] min-h-12 text-base"
                                style={{ color: "var(--accent-primary)" }}
                              >
                                <Flag size={16} /> إبلاغ
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation();
                                setFileDetailsToShow(file);
                              }}
                              className="flex items-center gap-2 cursor-pointer hover:bg-[var(--glass-white)] min-h-12 text-base"
                            >
                              <CheckCircle size={16} /> التفاصيل
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>

                    {/* Middle Section */}
                    <div
                      className={`flex-1 flex flex-col justify-center ${
                        viewMode === "grid" ? "my-2" : "px-4"
                      }`}
                    >
                      <div className="flex justify-between items-start gap-2">
                        <h3
                          className="font-bold text-base md:text-lg leading-[1.6] line-clamp-2"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {file.subject}
                        </h3>
                        <div
                          className="px-2.5 py-1 rounded-md flex items-center gap-1 text-xs font-bold whitespace-nowrap"
                          style={{
                            backgroundColor: "var(--bg-secondary)",
                            color: "var(--accent-secondary)",
                          }}
                        >
                          {file.fileType === "exam_mid"
                            ? "نصفي"
                            : file.fileType === "exam_final"
                            ? "نهائي"
                            : file.fileType === "summary"
                            ? "ملخص"
                            : file.fileType === "curriculum"
                            ? "منهج"
                            : "ملف"}
                        </div>
                      </div>
                      <p
                        className="text-base font-medium mt-1 truncate"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {file.fileName}
                      </p>
                      <div className="flex items-center gap-3.5 mt-3">
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Heart size={14} className="opacity-90" />
                          <span>{file.favoritesCount || 0}</span>
                        </div>
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Download size={14} className="opacity-90" />
                          <span>{file.downloads || 0}</span>
                        </div>
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Eye size={14} className="opacity-90" />
                          <span>{file.views || 0}</span>
                        </div>
                        {!(file.source === "professor" || file.uploaderRole === "professor") && (
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <MessageCircle size={14} className="opacity-90" />
                            <span>{file.comments?.length || 0}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Bottom Actions — 48×48px touch targets */}
                    <div
                      className={`flex gap-2.5 ${
                        viewMode === "grid" ? "mt-auto border-t pt-4" : ""
                      }`}
                      style={{ borderColor: "var(--glass-white)" }}
                    >
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              aria-label={file.kind === "video" ? "مشاهدة المحاضرة" : "تحميل الملف"}
                              className="size-12 min-h-12 min-w-12 rounded-full flex items-center justify-center transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100 shadow-[0_4px_10px_rgba(0,0,0,0.1)]"
                              style={{
                                backgroundColor: "var(--glass-white)",
                                color: "var(--text-primary)",
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDownload(file.id, file.fileName, file);
                              }}
                            >
                              {file.kind === "video" ? <Play size={18} /> : <Download size={18} />}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent className="border-border bg-popover text-popover-foreground shadow-md text-xs">
                            {file.kind === "video" ? "مشاهدة" : "تحميل"}
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>

                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              aria-label="مشاركة الرابط"
                              className="size-12 min-h-12 min-w-12 rounded-full flex items-center justify-center transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100 shadow-[0_4px_10px_rgba(0,0,0,0.1)]"
                              style={{
                                backgroundColor: "var(--glass-white)",
                                color: "var(--text-primary)",
                              }}
                              onClick={async (e) => {
                                e.stopPropagation();
                                const slug = file.fileName
                                  .replace(/\.[^.]+$/, "")
                                  .trim()
                                  .replace(/[^\p{L}\p{N}]+/gu, "-")
                                  .replace(/^-|-$/g, "")
                                  .slice(0, 90) || "file";
                                const link = `${window.location.origin}/files?file=${file.id}-${encodeURIComponent(slug)}`;
                                try {
                                  await navigator.clipboard.writeText(link);
                                  toast.success("تم نسخ رابط الملف الخاص من المنصة");
                                } catch {
                                  toast.error("تعذّر نسخ الرابط. جرّب من موقع آمن أو انسخه من شريط العنوان.");
                                }
                              }}
                            >
                              <Share2 size={18} />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent className="border-border bg-popover text-popover-foreground shadow-md text-xs">
                            مشاركة
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>

                      {!(file.source === "professor" || file.uploaderRole === "professor") && (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                aria-label="التعليقات"
                                className="size-12 min-h-12 min-w-12 rounded-full flex items-center justify-center transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100 shadow-[0_4px_10px_rgba(0,0,0,0.1)]"
                                style={{
                                  backgroundColor: "var(--glass-white)",
                                  color: "var(--text-primary)",
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPreviewFile(file);
                                  incrementViewsMutation.mutate({ fileId: file.id });
                                }}
                              >
                                <MessageCircle size={18} />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent className="border-border bg-popover text-popover-foreground shadow-md text-xs">
                              التعليقات
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </div>
                  </>
                );

                const cardClassName = `gita-card flex ${
                  viewMode === "grid"
                    ? "flex-col min-h-[200px]"
                    : "flex-row items-center min-h-[100px]"
                } justify-between p-5 lg:p-6 relative group transition-transform duration-200 hover:-translate-y-1 motion-reduce:hover:translate-y-0 cursor-pointer`;

                const handleCardClick = () => {
                  setPreviewFile(file);
                  incrementViewsMutation.mutate({ fileId: file.id });
                };

                if (shouldStagger) {
                  return (
                    <m.article
                      key={file.id}
                      variants={slideVariants}
                      initial="hidden"
                      animate="visible"
                      transition={{
                        duration: MOTION_DURATION.base,
                        ease: MOTION_EASE,
                        delay: getStaggerDelay(index, prefersReduced),
                      }}
                      className={cardClassName}
                      style={{
                        direction: "rtl",
                        boxShadow: "0 4px 15px rgba(0,0,0,0.1)",
                      }}
                      onClick={handleCardClick}
                    >
                      {cardContent}
                    </m.article>
                  );
                }

                return (
                  <article
                    key={file.id}
                    className={cardClassName}
                    style={{
                      direction: "rtl",
                      boxShadow: "0 4px 15px rgba(0,0,0,0.1)",
                    }}
                    onClick={handleCardClick}
                  >
                    {cardContent}
                  </article>
                );
              })}
            </div>

            {/* Infinite Scroll Target */}
            {activeTab === "all" || activeTab === "current" ? (
              <div
                ref={observerTarget}
                className="flex justify-center mt-10 pb-8 w-full"
              >
                {filesQuery.isFetching ? (
                  <div
                    className="flex items-center gap-2"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <Loader2 className="animate-spin size-5" />
                    <span className="font-bold text-base">
                      جاري تحميل المزيد...
                    </span>
                  </div>
                ) : !canLoadMore && allFiles.length > 0 ? (
                  <div
                    className="font-bold text-base text-center"
                    style={{ color: "var(--text-muted)" }}
                  >
                    تم تحميل جميع الملفات
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        )}

        <FilePreviewModal
          isOpen={!!previewFile}
          onClose={closePreview}
          file={previewFile}
          onDownload={() => {
            if (previewFile) {
              handleDownload(previewFile.id, previewFile.fileName);
            }
          }}
        />

        <Footer />
      </div>

      {/* Mobile Floating Action Button (FAB) — single safe-area via --mobile-nav-height */}
      <div
        className="md:hidden fixed left-4 z-40"
        style={{ bottom: "calc(var(--mobile-nav-height) + 12px)" }}
      >
        <Button
          aria-label="رفع ملف جديد"
          onClick={() => navigate("/upload")}
          className="w-14 h-14 rounded-full shadow-md flex items-center justify-center"
          style={{
            background: "var(--button-gradient)",
            color: "white",
            border: "none",
          }}
        >
          <Plus size={28} strokeWidth={2.5} />
        </Button>
      </div>

      {/* Delete Confirmation Modal */}
      <Dialog
        open={fileToDelete !== null}
        onOpenChange={(open) => !open && setFileToDelete(null)}
      >
        <DialogContent
          className="backdrop-blur-3xl border rounded-[2.5rem] p-8 max-w-md"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-pink)",
          }}
          dir="rtl"
        >
          <DialogHeader className="items-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-red-500/10 text-red-500 flex items-center justify-center mb-3">
              <AlertTriangle size={32} />
            </div>
            <DialogTitle
              className="text-2xl font-black"
              style={{ color: "var(--text-primary)" }}
            >
              تأكيد الحذف النهائي
            </DialogTitle>
            <DialogDescription className="font-bold text-base py-3">
              هل أنت متأكد من حذف هذا الملف نهائياً؟ هذا الإجراء لا يمكن التراجع
              عنه وسيختفي الملف من الأرشيف تماماً.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-3 mt-2">
            <Button
              variant="ghost"
              onClick={() => setFileToDelete(null)}
              className="flex-1 h-12 rounded-2xl font-black text-base"
            >
              تراجع
            </Button>
            <Button
              disabled={deleteFileMutation.isPending}
              onClick={() =>
                deleteFileMutation.mutate({ fileId: fileToDelete! })
              }
              className="flex-[2] h-12 bg-red-600 hover:bg-red-700 text-white rounded-2xl font-black text-base shadow-xl shadow-red-500/20"
            >
              {deleteFileMutation.isPending ? (
                <Loader2 className="animate-spin" />
              ) : (
                "نعم، حذف الملف"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Modal */}
      <Dialog
        open={!!fileToEdit}
        onOpenChange={(open) => !open && setFileToEdit(null)}
      >
        <DialogContent
          className="max-w-md w-[95vw] rounded-[2rem] border p-6 backdrop-blur-xl"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-pink)",
          }}
          dir="rtl"
        >
          <DialogHeader className="p-0">
            <DialogTitle
              className="text-2xl font-black mb-1 flex items-center gap-3"
              style={{ color: "var(--text-primary)" }}
            >
              <Pencil className="h-6 w-6" />
              تعديل بيانات الملف
            </DialogTitle>
            <DialogDescription className="font-bold opacity-75 text-sm">
              قم بتحديث معلومات الملف لضمان دقة البيانات لزملائك.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-black text-muted-foreground px-1">
                اسم الملف
              </label>
              <Input
                value={fileToEdit?.fileName || ""}
                onChange={(e) =>
                  setFileToEdit({ ...fileToEdit, fileName: e.target.value })
                }
                className="h-12 rounded-xl font-bold bg-background/50 text-base"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-black text-muted-foreground px-1">
                  المادة
                </label>
                <select
                  value={fileToEdit?.subject || ""}
                  onChange={(e) =>
                    setFileToEdit({ ...fileToEdit, subject: e.target.value })
                  }
                  className="w-full h-12 bg-background/50 border border-border rounded-xl px-3 text-base font-bold outline-none"
                >
                  <option value="" className="text-slate-900 bg-white">
                    اختر المادة...
                  </option>
                  {COURSES.map((c) => (
                    <option
                      key={c.code}
                      value={`${c.code} - ${c.name}`}
                      className="text-slate-900 bg-white"
                    >
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-black text-muted-foreground px-1">
                  اسم الدكتور
                </label>
                <select
                  value={fileToEdit?.doctorName || ""}
                  onChange={(e) =>
                    setFileToEdit({
                      ...fileToEdit,
                      doctorName: e.target.value,
                    })
                  }
                  className="w-full h-12 bg-background/50 border border-border rounded-xl px-3 text-base font-bold outline-none"
                >
                  <option value="" className="text-slate-900 bg-white">
                    اختر الدكتور...
                  </option>
                  {PROFESSORS.map((d) => (
                    <option
                      key={d}
                      value={d}
                      className="text-slate-900 bg-white"
                    >
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-black text-muted-foreground px-1">
                  السنة
                </label>
                <Input
                  type="number"
                  value={fileToEdit?.year || ""}
                  onChange={(e) =>
                    setFileToEdit({
                      ...fileToEdit,
                      year: parseInt(e.target.value),
                    })
                  }
                  className="h-12 rounded-xl font-bold bg-background/50 text-base"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-black text-muted-foreground px-1">
                  نوع الملف
                </label>
                <select
                  value={fileToEdit?.fileType || ""}
                  onChange={(e) =>
                    setFileToEdit({ ...fileToEdit, fileType: e.target.value })
                  }
                  className="w-full h-12 bg-background/50 border border-border rounded-xl px-3 text-base font-bold outline-none"
                >
                  <option value="exam_mid" className="text-slate-900 bg-white">
                    نصفي
                  </option>
                  <option
                    value="exam_final"
                    className="text-slate-900 bg-white"
                  >
                    نهائي
                  </option>
                  <option value="summary" className="text-slate-900 bg-white">
                    ملخص
                  </option>
                  <option
                    value="curriculum"
                    className="text-slate-900 bg-white"
                  >
                    منهج
                  </option>
                </select>
              </div>
            </div>
          </div>

          <div className="pt-4 flex flex-col gap-2.5">
            <Button
              onClick={() =>
                editFileMutation.mutate({
                  fileId: fileToEdit.id,
                  fileName: fileToEdit.fileName,
                  subject: fileToEdit.subject,
                  doctorName: fileToEdit.doctorName,
                  year: fileToEdit.year,
                  fileType: fileToEdit.fileType,
                })
              }
              disabled={editFileMutation.isPending}
              className="w-full h-12 text-white font-black text-base rounded-xl shadow-md border-none"
              style={{ background: "var(--button-gradient)", color: "white" }}
            >
              {editFileMutation.isPending ? (
                <Loader2 className="animate-spin" />
              ) : (
                "حفظ التعديلات"
              )}
            </Button>
            <Button
              variant="ghost"
              onClick={() => setFileToEdit(null)}
              className="w-full h-12 font-bold text-base opacity-75 hover:opacity-100"
            >
              إلغاء
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* File Details Modal */}
      <Dialog
        open={fileDetailsToShow !== null}
        onOpenChange={(open) => !open && setFileDetailsToShow(null)}
      >
        <DialogContent
          className="max-w-md rounded-[2rem] p-6 border"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-pink)",
          }}
          dir="rtl"
        >
          <DialogHeader>
            <DialogTitle
              className="text-2xl font-black"
              style={{ color: "var(--text-primary)" }}
            >
              تفاصيل الملف
            </DialogTitle>
            <DialogDescription className="font-bold text-base">
              معلومات إضافية حول الملف المختار.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap gap-2 mt-4 justify-center">
            <div
              className="px-4 py-2 rounded-full text-sm font-black border"
              style={{
                backgroundColor: "var(--glass-white)",
                borderColor: "var(--border-pink)",
                color: "var(--text-primary)",
              }}
            >
              السنة: {fileDetailsToShow?.academicYear || "2024"}
            </div>
            <div
              className="px-4 py-2 rounded-full text-sm font-black border"
              style={{
                backgroundColor: "var(--glass-white)",
                borderColor: "var(--border-pink)",
                color: "var(--text-primary)",
              }}
            >
              التنزيلات: {fileDetailsToShow?.downloads || 0}
            </div>
            <div
              className="px-4 py-2 rounded-full text-sm font-black border"
              style={{
                backgroundColor: "var(--glass-white)",
                borderColor: "var(--border-pink)",
                color: "var(--text-primary)",
              }}
            >
              المشاهدات: {fileDetailsToShow?.views || 0}
            </div>
            {(fileDetailsToShow?.source === "professor" ||
              fileDetailsToShow?.uploaderRole === "professor") && (
              <div
                className="px-4 py-2 rounded-full text-sm font-black border"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-pink)",
                  color: "var(--accent-primary)",
                }}
              >
                {fileDetailsToShow?.doctorDisplayBadge ||
                  (fileDetailsToShow?.doctorName
                    ? `د. ${fileDetailsToShow.doctorName}`
                    : "د. أستاذ المادة")}
              </div>
            )}
          </div>

          <DialogFooter className="mt-6">
            <Button
              variant="ghost"
              onClick={() => setFileDetailsToShow(null)}
              className="w-full h-12 rounded-2xl font-black text-base"
            >
              إغلاق
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReportFileDialog
        file={fileToReport}
        onClose={() => setFileToReport(null)}
        onReported={() => filesQuery.refetch()}
      />

      <ProfessorNoteModal
        open={Boolean(notePopup)}
        fileId={notePopup?.fileId ?? null}
        doctorBadge={notePopup?.doctorBadge ?? null}
        note={notePopup?.note ?? null}
        version={notePopup?.version ?? 0}
        onClose={() => setNotePopup(null)}
      />
    </div>
  );
}
