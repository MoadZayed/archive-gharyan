import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Home, Compass, AlertCircle } from "lucide-react";

export default function NotFound() {
  const [, navigate] = useLocation();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5 py-12 text-foreground" dir="rtl">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-8 text-center shadow-sm sm:p-10">
        <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <AlertCircle size={28} strokeWidth={1.8} aria-hidden="true" />
        </div>

        <p className="mb-2 text-sm font-semibold text-muted-foreground">الصفحة المطلوبة غير متاحة</p>
        <h1 className="mb-4 text-5xl font-semibold tracking-tight text-foreground">
          404
        </h1>

        <p className="mx-auto mb-8 max-w-sm text-sm leading-7 text-muted-foreground">
          قد يكون الرابط قديماً أو مكتوباً بطريقة غير صحيحة. يمكنك الرجوع إلى الصفحة الرئيسية.
        </p>

        <div className="flex flex-col justify-center gap-3 sm:flex-row">
          <Button
            onClick={() => navigate("/")}
            className="h-12 rounded-xl px-6 font-semibold"
          >
            <Home className="ml-2 h-4 w-4" aria-hidden="true" /> الصفحة الرئيسية
          </Button>

          <Button
            variant="ghost"
            onClick={() => window.history.back()}
            className="h-12 rounded-xl px-6 font-medium text-muted-foreground"
          >
            <Compass className="ml-2 h-4 w-4" aria-hidden="true" /> الرجوع للصفحة السابقة
          </Button>
        </div>
      </div>
    </div>
  );
}
