import { ShieldCheck } from "lucide-react";

export default function Footer() {
  return (
    <footer className="relative z-40 w-full px-4 md:px-6 pb-6 mt-auto" dir="rtl">
      <div
        className="backdrop-blur-2xl border rounded-3xl md:rounded-full p-3 px-6 md:p-4 md:px-10 shadow-xl flex flex-col md:flex-row items-center justify-between gap-4 md:gap-6 overflow-hidden relative"
        style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-pink)" }}
      >
        <div className="flex items-center gap-4 order-1">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center shadow-md shrink-0"
            style={{ background: "var(--button-gradient)", color: "white" }}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="text-right" dir="ltr">
            <p
              className="text-[10px] font-black uppercase tracking-widest leading-none mb-1 text-right"
              style={{ color: "var(--text-muted)" }}
            >
              Digital Infrastructure by
            </p>
            <p
              className="text-sm font-black tracking-tighter leading-none text-right"
              style={{ color: "var(--accent-primary)" }}
            >
              MOAD.ZAYED
            </p>
          </div>
        </div>

        <div
          dir="ltr"
          className="text-xs font-bold uppercase tracking-[0.15em] order-3 md:order-2 text-center"
          style={{ color: "var(--text-muted)" }}
        >
          All Rights Reserved - Copyright © 2026
        </div>

        <button
          type="button"
          dir="ltr"
          onClick={() => {
            window.location.href = "/admin-login";
          }}
          className="min-h-12 min-w-12 px-3 inline-flex items-center justify-center text-xs font-bold uppercase tracking-[0.2em] order-2 md:order-3 opacity-60 hover:opacity-100 active:scale-[0.98] motion-reduce:active:scale-100 transition-[transform,opacity] duration-150 cursor-pointer"
          style={{ color: "var(--text-muted)" }}
        >
          Academic Archive Portal System v1.0
        </button>
      </div>
    </footer>
  );
}
