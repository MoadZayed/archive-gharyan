import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, Loader2, MessageSquare, RefreshCw, Send, User } from "lucide-react";
import { getStaggerDelay, m, MOTION_DURATION, MOTION_EASE, slideVariants, useReducedMotion } from "@/lib/motion";
import { formatArabicError } from "@/lib/utils";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { ar } from "date-fns/locale";

export default function CommentSection({ fileID }: { fileID: number }) {
  const [commentText, setCommentText] = useState("");
  const prefersReduced = Boolean(useReducedMotion());

  const commentsQuery = trpc.comments.list.useQuery({ fileId: fileID });
  const addCommentMutation = trpc.comments.create.useMutation({
    onSuccess: () => {
      setCommentText("");
      commentsQuery.refetch();
    },
    onError: (err) => {
      toast.error(
        formatArabicError(err, "تعذر إرسال التعليق حالياً، يرجى المحاولة مرة أخرى.")
      );
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) return;
    addCommentMutation.mutate({ fileId: fileID, content: trimmed });
  };

  return (
    <div className="mt-6 pt-6 border-t border-border/30" dir="rtl">
      <div className="flex items-center gap-2 mb-4 text-primary dark:text-white">
        <MessageSquare size={18} />
        <h4 className="text-sm font-black">التعليقات والمراجعات</h4>
      </div>

      {/* List Comments */}
      <div className="space-y-3 mb-5 max-h-64 overflow-y-auto pr-1 custom-scrollbar">
        {commentsQuery.isLoading ? (
          <div className="space-y-3 py-2" aria-busy="true">
            <Skeleton className="h-16 w-full rounded-2xl" />
            <Skeleton className="h-16 w-full rounded-2xl" />
          </div>
        ) : commentsQuery.isError ? (
          <div
            role="alert"
            className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-center space-y-2.5"
          >
            <div className="flex items-center justify-center gap-2 text-red-400 font-bold text-sm">
              <AlertTriangle className="size-4 shrink-0" />
              <span>
                {formatArabicError(
                  commentsQuery.error,
                  "تعذر تحميل التعليقات حالياً."
                )}
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => commentsQuery.refetch()}
              className="h-12 px-4 rounded-xl text-base font-bold"
            >
              <RefreshCw className="size-4" />
              إعادة المحاولة
            </Button>
          </div>
        ) : commentsQuery.data?.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-white/50 text-center py-4 font-bold">
            لا توجد تعليقات بعد، كن أول من يصحح أو يضيف معلومة.
          </p>
        ) : (
          commentsQuery.data?.map((comment, index) => {
            const inner = (
              <>
                <div className="flex justify-between items-start mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                      <User size={14} />
                    </div>
                    <span className="text-sm font-black text-foreground">
                      {comment.studentName}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground/75">
                    {formatDistanceToNow(new Date(comment.createdAt), {
                      addSuffix: true,
                      locale: ar,
                    })}
                  </span>
                </div>
                <p className="text-base text-slate-700 dark:text-white/85 leading-relaxed pr-8">
                  {comment.content}
                </p>
              </>
            );

            if (!prefersReduced && index < 8) {
              return (
                <m.div
                  key={comment.id}
                  variants={slideVariants}
                  initial="hidden"
                  animate="visible"
                  transition={{
                    duration: MOTION_DURATION.base,
                    ease: MOTION_EASE,
                    delay: getStaggerDelay(index, prefersReduced),
                  }}
                  className="bg-white/5 dark:bg-white/[0.03] border border-border/20 rounded-2xl p-4"
                >
                  {inner}
                </m.div>
              );
            }

            return (
              <div
                key={comment.id}
                className="bg-white/5 dark:bg-white/[0.03] border border-border/20 rounded-2xl p-4"
              >
                {inner}
              </div>
            );
          })
        )}
      </div>

      {/* Add Comment Form — h-12 input + 48×48px submit button */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <Input
          value={commentText}
          onChange={(e) => setCommentText(e.target.value)}
          placeholder="أضف تعليقاً أو تصحيحاً..."
          className="bg-background/50 border-border/50 h-12 flex-1 rounded-xl text-base"
          dir="rtl"
        />
        <Button
          type="submit"
          aria-label="إرسال التعليق"
          disabled={addCommentMutation.isPending || !commentText.trim()}
          size="icon"
          className="size-12 min-h-12 min-w-12 shrink-0 bg-primary/15 hover:bg-primary text-primary hover:text-white rounded-xl"
        >
          {addCommentMutation.isPending ? (
            <Loader2 className="animate-spin size-5" />
          ) : (
            <Send size={18} className="rotate-180" />
          )}
        </Button>
      </form>
    </div>
  );
}
