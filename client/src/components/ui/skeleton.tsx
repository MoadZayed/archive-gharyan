import { cn } from "@/lib/utils";
import { m, fadeVariants, useReducedMotion } from "@/lib/motion";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return (
      <div
        data-slot="skeleton"
        className={cn("bg-white/10 rounded-md", className)}
        {...props}
      />
    );
  }

  return (
    <m.div
      data-slot="skeleton"
      initial="hidden"
      animate="visible"
      variants={fadeVariants}
      className={cn("bg-white/10 animate-pulse motion-reduce:animate-none rounded-md", className)}
      {...(props as any)}
    />
  );
}

export { Skeleton };
