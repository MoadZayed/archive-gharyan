import { Loader2, ShieldCheck } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { fadeVariants, m } from "@/lib/motion";

export default function PageLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen flex flex-col items-center justify-center bg-background relative overflow-hidden px-6"
    >
      <m.div
        variants={fadeVariants}
        initial="hidden"
        animate="visible"
        className="relative z-10 flex flex-col items-center gap-6 w-full max-w-sm"
      >
        <div className="relative flex items-center justify-center w-20 h-20 rounded-3xl bg-primary/10 text-primary">
          <ShieldCheck size={32} />
          <Loader2 className="absolute -bottom-2 -right-2 size-6 animate-spin motion-reduce:animate-none text-primary" />
        </div>

        <h2 className="text-lg font-black tracking-tight text-foreground">
          جاري تحضير المنصة...
        </h2>

        <div className="w-full space-y-2.5">
          <Skeleton className="h-4 w-3/4 mx-auto rounded-lg" />
          <Skeleton className="h-4 w-1/2 mx-auto rounded-lg" />
        </div>
      </m.div>
    </div>
  );
}
