import { Route, Switch, useLocation } from "wouter";
import { lazy, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";

import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeProvider } from "./contexts/ThemeContext";
import { DataSaverProvider } from "./contexts/DataSaverContext";
import { PomodoroProvider } from "./contexts/PomodoroContext";
import InPlatformPomodoroDock from "./components/study/InPlatformPomodoroDock";
import ErrorBoundary from "./components/ErrorBoundary";
import { useAuth } from "./_core/hooks/useAuth";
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
import ServerWakeupBanner from "./components/ServerWakeupBanner";
import { getRobotsDirectiveForPath } from "@shared/robotsPolicy";

// Lazy Loaded Pages (keeps initial JS bundle lean)
const Home = lazy(() => import("./pages/Home"));
const Login = lazy(() => import("./pages/Login"));
const RoleSelector = lazy(() => import("./pages/RoleSelector"));
const Register = lazy(() => import("./pages/Register"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const ChangePassword = lazy(() => import("./pages/ChangePassword"));
const Library = lazy(() => import("./pages/Library"));
const SubjectPage = lazy(() => import("./pages/SubjectPage"));
const Files = lazy(() => import("./pages/Files"));
const Upload = lazy(() => import("./pages/Upload"));
const Profile = lazy(() => import("./pages/Profile"));
const Admin = lazy(() => import("./pages/Admin"));
const AdminLogin = lazy(() => import("./pages/AdminLogin"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const Leaderboard = lazy(() => import("./pages/Leaderboard"));
const Terms = lazy(() => import("./pages/Terms"));
const Contact = lazy(() => import("./pages/Contact"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const Takedown = lazy(() => import("./pages/Takedown"));
const Courses = lazy(() => import("./pages/Courses"));
const StudyNow = lazy(() => import("./pages/StudyNow"));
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

  useEffect(() => {
    const directive = getRobotsDirectiveForPath(location);
    let meta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "robots";
      meta.id = "gita-robots-meta";
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", directive);
  }, [location]);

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
            <Route path="/terms" component={Terms} />
            <Route path="/contact" component={Contact} />
            <Route path="/takedown" component={Takedown} />
            <Route path="/study-now" component={StudyNow} />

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
            <Route path="/library">
              <ProtectedRoute>
                <ErrorBoundary>
                  <Library />
                </ErrorBoundary>
              </ProtectedRoute>
            </Route>
            <Route path="/subject/:id">
              <ProtectedRoute>
                <ErrorBoundary>
                  <SubjectPage />
                </ErrorBoundary>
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
    document.documentElement.dir = "rtl";
    document.documentElement.lang = "ar";

    // Keep browser shortcuts and context-menu available for accessibility and normal navigation.
  }, [i18n.language]);

  return (
    <ErrorBoundary>
      <MotionProvider>
        <ThemeProvider>
          <DataSaverProvider>
            <PomodoroProvider>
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
              <ServerWakeupBanner />
              <Toaster />
              <AppContent />
                <InPlatformPomodoroDock />
                <MobileBottomNav />
                <WhatsAppButton />
              </TooltipProvider>
            </PomodoroProvider>
          </DataSaverProvider>
        </ThemeProvider>
      </MotionProvider>
    </ErrorBoundary>
  );
}

export default App;
