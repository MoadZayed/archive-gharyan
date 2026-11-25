import { Route, Switch, useLocation } from "wouter";
import { lazy, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ThemeProvider } from "./contexts/ThemeContext";
import ErrorBoundary from "./components/ErrorBoundary";
import { useAuth } from "./_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { formatArabicError } from "@/lib/utils";
import {
  AnimatePresence,
  MotionProvider,
  PageTransition,
  m,
  notificationVariants,
} from "@/lib/motion";
import "./lib/i18n";

import ProtectedRoute from "./components/ProtectedRoute";
import AdminProtectedRoute from "./components/AdminProtectedRoute";
import ModeratorProtectedRoute from "./components/ModeratorProtectedRoute";
import MobileBottomNav from "./components/MobileBottomNav";
import WhatsAppButton from "./components/WhatsAppButton";

// Lazy Loaded Pages (keeps initial JS bundle lean)
const Home = lazy(() => import("./pages/Home"));
const Login = lazy(() => import("./pages/Login"));
const RoleSelector = lazy(() => import("./pages/RoleSelector"));
const Register = lazy(() => import("./pages/Register"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const ChangePassword = lazy(() => import("./pages/ChangePassword"));
const Files = lazy(() => import("./pages/Files"));
const Upload = lazy(() => import("./pages/Upload"));
const Profile = lazy(() => import("./pages/Profile"));
const Admin = lazy(() => import("./pages/Admin"));
const AdminLogin = lazy(() => import("./pages/AdminLogin"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const Leaderboard = lazy(() => import("./pages/Leaderboard"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const Courses = lazy(() => import("./pages/Courses"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const ModeratorPanel = lazy(() => import("./pages/ModeratorPanel"));

const ProfessorOnboarding = lazy(() => import("./pages/ProfessorOnboarding"));
const ProfessorDashboard = lazy(() => import("./pages/ProfessorDashboard"));
const ProfessorUpload = lazy(() => import("./pages/ProfessorUpload"));
const ProfessorFiles = lazy(() => import("./pages/ProfessorFiles"));

function RouteSkeletonFallback() {
  return (
    <div className="min-h-[70vh] w-full max-w-5xl mx-auto px-4 py-10 space-y-6" dir="rtl" aria-busy="true" aria-label="جاري التحميل">
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-12 w-44 rounded-2xl" />
        <Skeleton className="h-12 w-12 rounded-2xl" />
      </div>
      <Skeleton className="h-12 w-full rounded-2xl" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
        {Array.from({ length: 6 }).map((_, idx) => (
          <Skeleton key={idx} className="h-48 w-full rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

function Router() {
  const { user, loading, refresh } = useAuth();
  const [location, navigate] = useLocation();
  const [showSemesterModal, setShowSemesterModal] = useState(false);

  const checkSemesterMutation = trpc.auth.checkSemesterStatus.useMutation({
    onSuccess: () => {
      setShowSemesterModal(false);
      refresh();
    },
    onError: (err) => {
      toast.error(formatArabicError(err));
    },
  });

  const resetCoursesMutation = trpc.auth.resetMyCourses.useMutation({
    onSuccess: () => {
      setShowSemesterModal(false);
      refresh();
      navigate("/onboarding", { replace: true });
    },
    onError: (err) => {
      toast.error(formatArabicError(err));
    },
  });

  useEffect(() => {
    if (loading || !user) return;

    if (!user.isAdmin && user.coursesUpdatedAt) {
      const thirtyDays = 30 * 24 * 60 * 60 * 1000;
      const timePassed = Date.now() - new Date(user.coursesUpdatedAt).getTime();
      const hasCourses = user.enrolledCourses && user.enrolledCourses.length > 0;

      if (timePassed > thirtyDays && hasCourses) {
        setShowSemesterModal(true);
      }
    }
  }, [user, loading, location, navigate, refresh]);

  return (
    <>
      <Suspense fallback={<RouteSkeletonFallback />}>
        <PageTransition routeKey={location}>
          <Switch>
            <Route path="/" component={Home} />
            <Route path="/login" component={Login} />
            <Route path="/choose-role" component={RoleSelector} />
            <Route path="/admin-login" component={AdminLogin} />
            <Route path="/forgot-password" component={ForgotPassword} />
            <Route path="/reset-password" component={ResetPassword} />
            <Route path="/change-password" component={ChangePassword} />
            <Route path="/register" component={Register} />
            <Route path="/privacy" component={PrivacyPolicy} />

            <Route path="/onboarding">
              <ProtectedRoute>
                <Onboarding />
              </ProtectedRoute>
            </Route>
            <Route path="/my-subjects">
              <ProtectedRoute>
                <Onboarding />
              </ProtectedRoute>
            </Route>
            <Route path="/files">
              <ProtectedRoute>
                <ErrorBoundary>
                  <Files />
                </ErrorBoundary>
              </ProtectedRoute>
            </Route>
            <Route path="/upload">
              <ProtectedRoute>
                <ErrorBoundary>
                  <Upload />
                </ErrorBoundary>
              </ProtectedRoute>
            </Route>
            <Route path="/profile">
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            </Route>
            <Route path="/leaderboard">
              <ProtectedRoute>
                <Leaderboard />
              </ProtectedRoute>
            </Route>
            <Route path="/courses">
              <ProtectedRoute>
                <Courses />
              </ProtectedRoute>
            </Route>

            <Route path="/professor/onboarding">
              <ProtectedRoute>
                <ProfessorOnboarding />
              </ProtectedRoute>
            </Route>
            <Route path="/professor/dashboard">
              <ProtectedRoute>
                <ProfessorDashboard />
              </ProtectedRoute>
            </Route>
            <Route path="/professor/upload">
              <ProtectedRoute>
                <ProfessorUpload />
              </ProtectedRoute>
            </Route>
            <Route path="/professor/files">
              <ProtectedRoute>
                <ProfessorFiles />
              </ProtectedRoute>
            </Route>

            <Route path="/admin">
              <AdminProtectedRoute>
                <ErrorBoundary>
                  <Admin />
                </ErrorBoundary>
              </AdminProtectedRoute>
            </Route>
            <Route path="/moderator/panel">
              <ModeratorProtectedRoute>
                <ModeratorPanel />
              </ModeratorProtectedRoute>
            </Route>
            <Route component={NotFound} />
          </Switch>
        </PageTransition>
      </Suspense>

      <Dialog open={showSemesterModal} onOpenChange={() => {}}>
        <DialogContent className="max-w-md bg-card/95 backdrop-blur-2xl border-border rounded-[2.5rem] p-8 outline-none" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-2xl font-black text-center mb-3 text-primary">
              فحص الفصل الدراسي
            </DialogTitle>
            <DialogDescription className="text-center text-base font-bold text-muted-foreground leading-relaxed">
              لقد مر أكثر من 30 يوماً منذ آخر تحديث لموادك. هل ما زلت في نفس الفصل الدراسي أم بدأت فصلاً جديداً؟
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 mt-6">
            <Button
              onClick={() => checkSemesterMutation.mutate()}
              disabled={checkSemesterMutation.isPending || resetCoursesMutation.isPending}
              variant="outline"
              className="h-12 rounded-2xl font-black border-border hover:bg-muted/50"
            >
              {checkSemesterMutation.isPending ? <Loader2 className="animate-spin" /> : "ما زلت في نفس الفصل الدراسي"}
            </Button>
            <Button
              onClick={() => resetCoursesMutation.mutate()}
              disabled={resetCoursesMutation.isPending || checkSemesterMutation.isPending}
              className="h-12 bg-primary text-primary-foreground rounded-2xl font-black text-base shadow-xl shadow-primary/20"
            >
              {resetCoursesMutation.isPending ? <Loader2 className="animate-spin" /> : "بدأت فصلاً جديداً (تصفير المواد)"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function AppContent() {
  return (
    <main
      className="min-h-screen pt-[var(--safe-top)] pb-[calc(var(--mobile-nav-height)+1rem)] md:pb-0 relative text-base"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
    >
      <Router />
    </main>
  );
}

function App() {
  const { i18n } = useTranslation();
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    const dir = i18n.language === "ar" ? "rtl" : "ltr";
    document.documentElement.dir = dir;
    document.documentElement.lang = i18n.language;

    const handleContextMenu = (e: MouseEvent) => e.preventDefault();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey && (e.key === "c" || e.key === "u" || e.key === "s" || e.key === "a" || e.key === "p")) ||
        e.key === "F12"
      ) {
        e.preventDefault();
      }
    };

    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [i18n.language]);

  return (
    <ErrorBoundary>
      <MotionProvider>
        <ThemeProvider>
          <TooltipProvider>
            <AnimatePresence>
              {!isOnline && (
                <m.div
                  key="offline-banner"
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  variants={notificationVariants}
                  role="status"
                  aria-live="polite"
                  className="fixed top-0 left-0 right-0 z-[9999] bg-red-600 text-white text-center py-2.5 px-4 pt-[calc(0.5rem+var(--safe-top))] text-base font-bold shadow-lg"
                >
                  لا يوجد اتصال بالإنترنت — بعض الميزات غير متاحة حالياً
                </m.div>
              )}
            </AnimatePresence>
            <Toaster />
            <AppContent />
            <MobileBottomNav />
            <WhatsAppButton />
          </TooltipProvider>
        </ThemeProvider>
      </MotionProvider>
    </ErrorBoundary>
  );
}

export default App;
