import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "wouter";
import { useEffect, ReactNode } from "react";
import { Loader2, ShieldAlert } from "lucide-react";

interface AdminProtectedRouteProps {
  children: ReactNode;
}

export default function AdminProtectedRoute({ children }: AdminProtectedRouteProps) {
  const { user, loading } = useAuth();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!loading) {
      if (!user) {
        navigate("/admin-login", { replace: true });
      } else if (user.role !== 'admin' && !user.isAdmin) {
        if (user.role === 'moderator') {
          navigate("/moderator/panel", { replace: true });
        } else {
          navigate("/files", { replace: true });
        }
      }
    }
  }, [user, loading, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
          <p className="text-sm font-medium text-muted-foreground">جارٍ التحقق من صلاحيات الوصول...</p>
        </div>
      </div>
    );
  }

  if (!user || (user.role !== 'admin' && !user.isAdmin)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
        <div className="flex flex-col items-center gap-4 text-center p-8">
          <ShieldAlert className="h-12 w-12 text-destructive" aria-hidden="true" />
          <h1 className="text-2xl font-semibold">لا تملك صلاحية الدخول</h1>
          <p className="text-muted-foreground">هذه الصفحة مخصصة لإدارة النظام.</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
