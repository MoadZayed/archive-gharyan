import { MessageCircle } from "lucide-react";
import { Link } from "wouter";

export default function MainFooter() {
  return (
    <footer className="relative z-10 mx-auto max-w-7xl border-t border-border px-6 pb-10 pt-10 text-center text-muted-foreground">
      <div className="mb-8 flex flex-wrap justify-center gap-x-8 gap-y-4 text-sm">
        <Link href="/privacy" className="hover:text-foreground">سياسة الخصوصية</Link>
        <Link href="/" className="hover:text-foreground">الرئيسية</Link>
      </div>
      
      <div className="flex justify-center gap-6 mb-8">
        <a 
          href="https://wa.me/218930959763" 
          target="_blank" 
          rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-xl border border-border bg-card px-5 py-3 text-foreground hover:bg-muted"
          aria-label="التواصل مع الدعم عبر واتساب"
        >
          <MessageCircle size={20} />
          <span className="text-sm font-medium">الدعم عبر واتساب</span>
        </a>
      </div>

      <p className="text-xs text-muted-foreground">
        © 2026 الأرشيف الأكاديمي — كلية تقنية المعلومات
      </p>
    </footer>
  );
}
