import { FolderOpen, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocation } from "wouter";
import { fadeVariants, m } from "@/lib/motion";

interface EmptyStateProps {
  title?: string;
  description?: string;
  actionText?: string;
}

export default function EmptyState({
  title = "لا توجد ملفات في هذا القسم بعد",
  description = "كن أول من يساهم في بناء هذا الأرشيف وساعد زملائك!",
  actionText = "رفع ملف الآن",
}: EmptyStateProps) {
  const [, navigate] = useLocation();

  return (
    <m.div
      variants={fadeVariants}
      initial="hidden"
      animate="visible"
      className="flex flex-col items-center justify-center py-24 px-6 text-center"
    >
      <div className="relative mb-8">
        <div
          className="w-32 h-32 rounded-[2.5rem] flex items-center justify-center"
          style={{
            backgroundColor: "var(--bg-secondary)",
            color: "var(--accent-primary)",
          }}
        >
          <FolderOpen size={64} strokeWidth={1.5} />
        </div>
        <div
          className="absolute -top-2 -right-2 p-3 rounded-2xl shadow-xl"
          style={{ background: "var(--button-gradient)", color: "white" }}
        >
          <Sparkles size={20} />
        </div>
      </div>

      <h3
        className="text-2xl font-black mb-3"
        style={{ color: "var(--text-primary)" }}
      >
        {title}
      </h3>
      <p
        className="text-base font-bold max-w-sm mb-8 leading-relaxed"
        style={{ color: "var(--text-muted)" }}
      >
        {description}
      </p>

      <Button
        onClick={() => navigate("/upload")}
        className="h-14 px-10 rounded-2xl font-black text-lg shadow-2xl flex gap-3 border-none text-white"
        style={{ background: "var(--button-gradient)" }}
      >
        <Plus size={24} strokeWidth={3} />
        {actionText}
      </Button>
    </m.div>
  );
}
