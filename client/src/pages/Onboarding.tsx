import { BRAND } from "@shared/brand";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { 
  CheckCircle, 
  BookOpen, 
  ChevronRight, 
  GraduationCap,
  Loader2,
  X,
  ArrowRight,
  LogOut
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";

import { COURSES_BY_SEMESTER } from "@/lib/academicData";

function parseEnrolledCourses(raw: unknown): string[] {
  if (!raw) return [];
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  } catch {
    return [];
  }
}

export default function Onboarding() {
  const [location, navigate] = useLocation();
  const { user, refresh, logout } = useAuth({ redirectOnUnauthenticated: true });
  
  const [selectedCourses, setSelectedCourses] = useState<string[]>(() =>
    parseEnrolledCourses(user?.enrolledCourses)
  );
  const [activeSemester, setActiveSemester] = useState(COURSES_BY_SEMESTER[0].semester);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isResetOpen, setIsResetOpen] = useState(false);

  useEffect(() => {
    setSelectedCourses(parseEnrolledCourses(user?.enrolledCourses));
  }, [user?.enrolledCourses]);

  const validCourseLabels = useMemo(() => {
    const set = new Set<string>();
    for (const group of COURSES_BY_SEMESTER) {
      for (const course of group.courses) {
        set.add(`${course.code} - ${course.name}`);
      }
    }
    return set;
  }, []);

  const selectedCountBySemester = useMemo(() => {
    const map = new Map<string, number>();
    for (const group of COURSES_BY_SEMESTER) {
      let count = 0;
      for (const course of group.courses) {
        if (selectedCourses.includes(`${course.code} - ${course.name}`)) {
          count += 1;
        }
      }
      map.set(group.semester, count);
    }
    return map;
  }, [selectedCourses]);

  const saveMutation = trpc.students.completeOnboarding.useMutation({
    onSuccess: async () => {
      toast.success("تم تحديث موادك بنجاح! جاري توجيهك إلى مكتبتك...");
      // Use window.location.href for a full reload to ensure global state (onboardingCompleted) is updated
      setTimeout(() => {
        window.location.href = "/library";
      }, 1500);
    },
    onError: (err) => {
      toast.error(err.message);
    }
  });

  const resetMutation = trpc.auth.resetSemester.useMutation({
    onSuccess: async () => {
      await refresh();
      setSelectedCourses([]);
      setIsResetOpen(false);
      toast.success("تم تصفير الفصل الدراسي بنجاح. يمكنك الآن اختيار مواد جديدة.");
      navigate("/onboarding", { replace: true });
    },
    onError: (err) => {
      toast.error(err.message);
    }
  });

  const toggleCourse = (course: string) => {
    // ... same as before
    if (selectedCourses.includes(course)) {
      setSelectedCourses(selectedCourses.filter(c => c !== course));
    } else {
      if (selectedCourses.length >= 6) {
        toast.error("لقد وصلت للحد الأقصى (6 مواد)");
        return;
      }
      setSelectedCourses([...selectedCourses, course]);
    }
  };

  const handleConfirmSave = () => {
    if (selectedCourses.length === 0) {
      toast.error("يرجى اختيار مادة واحدة على الأقل");
      return;
    }
    saveMutation.mutate({ enrolledCourses: JSON.stringify(selectedCourses) });
  };

  if (!user) return null;

  const isOnboarding = location === "/onboarding";

  return (
    <div dir="rtl" className="min-h-screen font-sans relative overflow-x-clip transition-colors duration-500" style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      {/* Background Decorations */}
      <div className="fixed top-[-10%] left-[-10%] w-[50vw] h-[50vw] rounded-full blur-[120px] pointer-events-none" style={{ backgroundColor: 'var(--accent-primary)', opacity: 0.08 }} />
      <div className="fixed bottom-[-10%] right-[-10%] w-[50vw] h-[50vw] rounded-full blur-[120px] pointer-events-none" style={{ backgroundColor: 'var(--accent-secondary)', opacity: 0.08 }} />

      {/* Fixed Top Bar: Navigation + Pinned Semester Tabs (always visible while scrolling) */}
      <div className="fixed top-0 left-0 right-0 z-50 backdrop-blur-md border-b shadow-sm" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-color)', opacity: 0.97 }}>
        <div className="max-w-7xl mx-auto px-4 md:px-6 pt-3 pb-2 flex flex-col gap-2.5">
          {/* Top Row: Logo and Buttons */}
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center gap-3">
              <GraduationCap className="h-6 w-6" style={{ color: 'var(--accent-primary)' }} />
              <span className="font-semibold text-lg tracking-tight hidden sm:inline-block" style={{ color: 'var(--text-primary)' }}>{BRAND.nameAr} <span style={{ color: 'var(--accent-primary)' }}>{BRAND.tagline}</span></span>
            </div>
            
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("/library")}
                className="font-semibold gap-2 transition-colors h-9"
                style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
              >
                <ArrowRight className="h-4 w-4" />
                <span className="hidden xs:inline">العودة لمكتبتي</span>
                <span className="xs:hidden">رجوع</span>
              </Button>
              
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => logout()} 
                className="font-semibold gap-2 h-9 hover:bg-[var(--bg-secondary)]"
                style={{ backgroundColor: 'var(--bg-cards)', borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden xs:inline">خروج</span>
              </Button>
              
              <Button 
                onClick={handleConfirmSave} 
                disabled={saveMutation.isPending || selectedCourses.length === 0} 
                size="sm" 
                className="font-semibold gap-2 shadow-sm transition-all active:scale-95 border-none h-9 disabled:opacity-50"
                style={{ background: 'var(--button-gradient)', color: 'white' }}
              >
                {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                حفظ
              </Button>
            </div>
          </div>

          {/* Pinned Semester Tabs: full RTL horizontal scroll so الفصل الأول is never clipped and always stays visible */}
          <div
            dir="rtl"
            className="w-full overflow-x-auto overflow-y-hidden pb-1.5"
            style={{ scrollbarWidth: 'thin', scrollbarColor: 'var(--accent-primary) transparent' }}
          >
            <div className="flex flex-nowrap items-center gap-2 w-max mx-auto px-1">
              {COURSES_BY_SEMESTER.map((group) => {
                const isActive = activeSemester === group.semester;
                const selectedInSemester = selectedCountBySemester.get(group.semester) || 0;
                return (
                  <button
                    key={group.semester}
                    type="button"
                    onClick={() => setActiveSemester(group.semester)}
                    className="px-4 py-2 rounded-xl font-semibold text-xs transition-all whitespace-nowrap shrink-0 border flex items-center gap-2"
                    style={{
                      backgroundColor: isActive ? 'var(--accent-primary)' : 'var(--bg-cards)',
                      borderColor: isActive ? 'var(--accent-primary)' : 'var(--border-color)',
                      color: isActive ? '#ffffff' : 'var(--text-primary)',
                    }}
                  >
                    <span>{group.semester}</span>
                    {selectedInSemester > 0 && (
                      <span
                        className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-[11px] font-bold"
                        style={{
                          backgroundColor: isActive ? 'rgba(255,255,255,0.22)' : 'var(--bg-secondary)',
                          color: isActive ? '#ffffff' : 'var(--accent-primary)',
                        }}
                      >
                        {selectedInSemester}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-6 pt-32 md:pt-36 pb-48 relative z-10 flex flex-col">
        <header className="text-center mb-10">
          {!user.onboardingCompleted && (
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} 
              className="text-sm font-semibold mb-4 inline-block px-4 py-1.5 rounded-full border"
              style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-color)', color: 'var(--accent-primary)' }}
            >
              اختر موادك الدراسية للمتابعة إلى المنصة
            </motion.div>
          )}
          <motion.div 
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="inline-flex items-center gap-2.5 px-5 py-2 rounded-full border text-xs font-semibold mb-5"
            style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
          >
            <GraduationCap className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} />
            {isOnboarding ? "بداية فصل دراسي جديد" : "إدارة المواد الدراسية"}
          </motion.div>
          <motion.h1 
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.1 }}
            className="text-2xl md:text-5xl font-bold mb-3 tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {isOnboarding ? (
              <>
                <span style={{ color: 'var(--text-primary)' }}>{BRAND.nameAr} </span>
                <span style={{ color: 'var(--accent-primary)' }}>{BRAND.tagline}</span>
              </>
            ) : (
              <span>قائمة موادك</span>
            )}
          </motion.h1>
          <motion.p 
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="text-base md:text-lg font-medium max-w-2xl mx-auto"
            style={{ color: 'var(--text-muted)' }}
          >
            {isOnboarding 
              ? "يرجى اختيار موادك لهذا الفصل (بحد أقصى 6 مواد) لتتمكن من الوصول للأرشيف الأكاديمي"
              : "يمكنك إضافة أو حذف المواد التي تدرسها في هذا الفصل الدراسي"}
          </motion.p>
        </header>

        {isOnboarding && (
          <div className="flex items-center justify-between gap-4 mb-10 w-full max-w-lg mx-auto p-5 rounded-2xl border bg-card shadow-sm" style={{ borderColor: 'var(--border-color)' }}>
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>مظهر المنصة</h3>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>ألوان هادئة موحدة للطلاب والطالبات</p>
            </div>
            <ThemeToggle />
          </div>
        )}

        <div>
          <AnimatePresence mode="wait">
            <motion.div
              key={activeSemester}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4"
            >
              {COURSES_BY_SEMESTER.find(g => g.semester === activeSemester)?.courses.map((course, idx) => {
                const courseFull = `${course.code} - ${course.name}`;
                const isSelected = selectedCourses.includes(courseFull);
                const isLimitReached = selectedCourses.length >= 6 && !isSelected;

                return (
                  <motion.div
                    key={course.code}
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: idx * 0.03 }}
                  >
                    <button
                      type="button"
                      onClick={() => toggleCourse(courseFull)}
                      disabled={isLimitReached}
                      className="w-full h-32 rounded-[1.5rem] border transition-all duration-200 flex flex-col items-center justify-center gap-2 p-4 relative group"
                      style={{
                        backgroundColor: isSelected ? 'var(--accent-primary)' : 'var(--bg-cards)',
                        borderColor: isSelected ? 'var(--accent-primary)' : 'var(--border-color)',
                        color: 'var(--text-primary)',
                        opacity: isLimitReached ? 0.45 : 1,
                        boxShadow: isSelected ? '0 8px 22px rgba(15,23,42,0.12)' : 'none'
                      }}
                    >
                      <div className="p-2 rounded-xl transition-colors" style={{ backgroundColor: isSelected ? 'rgba(255,255,255,0.2)' : 'var(--bg-secondary)' }}>
                        <BookOpen className="h-5 w-5" style={{ color: isSelected ? 'white' : 'var(--text-primary)' }} />
                      </div>
                      <div className="flex flex-col gap-1 text-center">
                        <span className="text-[10px] font-semibold opacity-70" style={{ color: isSelected ? 'white' : 'var(--text-muted)' }}>
                          {course.code}
                        </span>
                        <span className="text-xs font-semibold leading-tight" style={{ color: isSelected ? 'white' : 'var(--text-primary)' }}>
                          {course.name}
                        </span>
                      </div>
                      {isSelected && (
                        <motion.div 
                          initial={{ scale: 0 }} 
                          animate={{ scale: 1 }} 
                          className="absolute -top-2 -right-2 bg-white rounded-full p-1 shadow-md border"
                          style={{ color: 'var(--accent-primary)', borderColor: 'var(--border-color)' }}
                        >
                          <CheckCircle size={14} />
                        </motion.div>
                      )}
                    </button>
                  </motion.div>
                );
              })}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Footer Actions */}
        <div className="fixed bottom-0 left-0 right-0 p-3 md:p-6 z-40">
          <div className="max-w-7xl mx-auto flex flex-col gap-3 backdrop-blur-3xl border p-4 md:p-5 rounded-[1.5rem] md:rounded-[2rem] shadow-[0_14px_40px_rgba(15,23,42,0.12)]" style={{ backgroundColor: 'var(--bg-cards)', borderColor: 'var(--border-color)' }}>
            <div className="flex items-center gap-2 overflow-x-auto overflow-y-hidden pb-2 border-b" style={{ borderColor: 'var(--border-color)', scrollbarWidth: 'thin' }}>
              <span className="text-[11px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>المواد المختارة:</span>
              {selectedCourses.length > 0 ? (
                selectedCourses.map((course) => {
                  const isKnownCourse = validCourseLabels.has(course);
                  return (
                    <button
                      key={`footer-${course}`}
                      type="button"
                      onClick={() => toggleCourse(course)}
                      title="انقر لإزالة المادة"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border whitespace-nowrap shrink-0 transition-colors hover:opacity-80"
                      style={{
                        backgroundColor: isKnownCourse ? 'var(--bg-secondary)' : 'var(--bg-cards)',
                        borderColor: isKnownCourse ? 'var(--border-color)' : 'var(--accent-primary)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <span>{course}</span>
                      {!isKnownCourse && <span className="text-[10px] opacity-75">(تسمية قديمة)</span>}
                      <X className="h-3 w-3" style={{ color: 'var(--accent-primary)' }} />
                    </button>
                  );
                })
              ) : (
                <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>لم يتم اختيار أي مواد بعد</span>
              )}
            </div>

            <div className="flex flex-col md:flex-row items-center justify-between gap-3 md:gap-6">
              <div className="flex items-center justify-between w-full md:w-auto gap-5">
                <div className="flex flex-row md:flex-col items-center md:items-start gap-2 md:gap-0">
                  <span className="text-[11px] font-semibold mb-0.5" style={{ color: 'var(--text-muted)' }}>عدد المواد المختارة</span>
                  <div className="flex items-center gap-1">
                    <span className="text-2xl md:text-3xl font-bold" style={{ color: 'var(--accent-primary)' }}>{selectedCourses.length}</span>
                    <span className="font-semibold text-base md:text-lg" style={{ color: 'var(--text-primary)' }}>/ 6</span>
                  </div>
                </div>

                {!isOnboarding && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsResetOpen(true)}
                    className="font-semibold text-xs rounded-xl px-4 h-10 border transition-colors hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--bg-secondary)',
                      color: 'var(--text-primary)',
                      borderColor: 'var(--border-color)',
                    }}
                  >
                    إنهاء الفصل الدراسي
                  </Button>
                )}
              </div>

              <Button
                type="button"
                onClick={() => setIsConfirmOpen(true)}
                disabled={selectedCourses.length === 0 || saveMutation.isPending}
                className="h-12 md:h-13 px-6 md:px-10 w-full md:w-auto font-semibold text-base rounded-xl md:rounded-2xl shadow-sm flex gap-2.5 transition-all hover:opacity-95 active:scale-95 justify-center border-none disabled:opacity-50"
                style={{ background: 'var(--button-gradient)', color: 'white' }}
              >
                {isOnboarding ? "اعتماد المواد" : "حفظ التغييرات"}
                {saveMutation.isPending ? <Loader2 className="animate-spin h-5 w-5" /> : <ChevronRight className="rotate-180 h-5 w-5" />}
              </Button>
            </div>
          </div>
        </div>
      </main>

      {/* Confirmation Modal */}
      <Dialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <DialogContent dir="rtl" className="max-w-xl backdrop-blur-3xl border rounded-[2rem] p-8" style={{ backgroundColor: 'var(--bg-cards)', borderColor: 'var(--border-color)' }}>
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold text-center mb-3" style={{ color: 'var(--text-primary)' }}>هل أنت متأكد من اختيارك؟</DialogTitle>
            <DialogDescription className="text-center font-medium leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              بمجرد التأكيد سيتم تحديث قائمة موادك الدراسية ويمكنك العودة لتعديلها في أي وقت من خلال صفحة قائمة موادك
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-2xl p-5 my-6 border" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-color)' }}>
            <h4 className="text-xs font-semibold mb-3 flex items-center gap-2" style={{ color: 'var(--accent-primary)' }}>
              <BookOpen size={14} />
              قائمة موادك المختارة ({selectedCourses.length}):
            </h4>
            <div className="flex flex-wrap gap-2">
              {selectedCourses.map(course => (
                <span key={course} className="px-3.5 py-1.5 border rounded-xl text-xs font-semibold" style={{ backgroundColor: 'var(--bg-cards)', borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}>
                  {course}
                </span>
              ))}
            </div>
          </div>

          <DialogFooter className="gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsConfirmOpen(false)}
              className="flex-1 h-12 rounded-xl font-semibold"
              style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
            >
              تعديل الاختيارات
            </Button>
            <Button
              type="button"
              onClick={handleConfirmSave}
              disabled={saveMutation.isPending}
              className="flex-[2] h-12 rounded-xl font-semibold text-base border-none"
              style={{ background: 'var(--button-gradient)', color: 'white' }}
            >
              {saveMutation.isPending ? <Loader2 className="animate-spin" /> : "نعم، تأكيد المواد"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Semester Modal */}
      <Dialog open={isResetOpen} onOpenChange={setIsResetOpen}>
        <DialogContent dir="rtl" className="max-w-md backdrop-blur-3xl border rounded-[2rem] p-8" style={{ backgroundColor: 'var(--bg-cards)', borderColor: 'var(--border-color)' }}>
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-center mb-3" style={{ color: 'var(--text-primary)' }}>هل أتممت الفصل الدراسي؟</DialogTitle>
            <DialogDescription className="text-center font-medium leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              سيؤدي هذا الإجراء إلى تفريغ قائمة موادك الحالية وإعادتك لاختيار المواد ولن يحذف ملفاتك المرفوعة مسبقاً
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-row-reverse gap-3 mt-6 justify-center">
            <Button
              type="button"
              onClick={() => resetMutation.mutate()}
              disabled={resetMutation.isPending}
              className="h-10 rounded-xl font-semibold text-sm px-6 border-none hover:opacity-90 transition-opacity"
              style={{ background: 'var(--button-gradient)', color: 'white' }}
            >
              {resetMutation.isPending ? <Loader2 className="animate-spin h-4 w-4" /> : "نعم"}
            </Button>
            <Button
              type="button"
              onClick={() => setIsResetOpen(false)}
              variant="outline"
              className="h-10 rounded-xl font-semibold text-sm px-6 transition-colors border"
              style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
            >
              لا
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
