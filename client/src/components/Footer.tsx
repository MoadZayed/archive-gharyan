import { BRAND } from "@shared/brand";
import SupportLink from "./SupportLink";
import { Link } from "wouter";

export default function Footer() {
  return (
    <footer
      className="relative z-40 mx-auto mt-auto w-full border-t"
      style={{
        backgroundColor: "var(--bg-secondary)",
        borderColor: "var(--border-color)",
      }}
      dir="rtl"
    >
      <div className="max-w-7xl mx-auto px-4 py-8 md:px-8 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          {/* Brand Column */}
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <img src={BRAND.logo} alt="" className="w-8 h-8 shrink-0" />
              <span className="text-lg font-bold" style={{ color: "var(--text-primary)" }}>
                {BRAND.nameAr} — كلية تقنية المعلومات
              </span>
            </div>
            <p className="text-xs leading-relaxed max-w-sm" style={{ color: "var(--text-muted)" }}>
              الأرشيف الأكاديمي وفضاء المذاكرة لطلبة وأساتذة كلية تقنية المعلومات بجامعة غريان.
            </p>
          </div>

          {/* Student Quick Links */}
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
            <Link href="/" className="min-h-10 inline-flex items-center hover:text-primary transition-colors">
              الرئيسية
            </Link>
            <Link href="/study-now" className="min-h-10 inline-flex items-center hover:text-primary transition-colors">
              فضاء المذاكرة
            </Link>
            <Link href="/login" className="min-h-10 inline-flex items-center hover:text-primary transition-colors">
              تسجيل الدخول
            </Link>
            <Link href="/takedown" className="min-h-10 inline-flex items-center hover:text-primary transition-colors">
              طلب إزالة محتوى
            </Link>
          </div>

          {/* Legal & Support Links (preserves E2E selectors) */}
          <div className="flex flex-wrap items-center md:justify-end gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <Link href="/privacy" className="min-h-10 inline-flex items-center hover:text-foreground transition-colors">
              سياسة الخصوصية
            </Link>
            <Link href="/terms" className="min-h-12 inline-flex items-center underline hover:text-foreground transition-colors">
              شروط الاستخدام
            </Link>
            <SupportLink />
          </div>
        </div>

        <div
          className="pt-4 border-t flex flex-col sm:flex-row items-center justify-between gap-2 text-xs"
          style={{ borderColor: "var(--border-color)", color: "var(--text-muted)" }}
        >
          <p>{BRAND.nameAr} • جامعة غريان</p>
          <p>© 2026 جميع الحقوق محفوظة</p>
        </div>
      </div>
    </footer>
  );
}
