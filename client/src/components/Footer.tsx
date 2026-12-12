import { BRAND } from "@shared/brand";
import SupportLink from "./SupportLink";
import { Link } from "wouter";

export default function Footer() {
  return (
    <footer className="relative z-40 mx-auto mt-auto w-full max-w-7xl px-4 pb-6 md:px-6" dir="rtl">
      <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-2 py-5 text-sm text-muted-foreground sm:flex-row">
        <p>{BRAND.nameAr} — كلية تقنية المعلومات</p>
        <Link href="/privacy" className="min-h-10 inline-flex items-center hover:text-foreground">سياسة الخصوصية</Link>
        <Link href="/terms" className="min-h-12 inline-flex items-center underline">شروط الاستخدام</Link>
        <SupportLink />
        <p className="text-xs">© 2026</p>
      </div>
    </footer>
  );
}
