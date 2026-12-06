import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Loader2, MessageSquare, Send, User, Trash2, Reply } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ar } from "date-fns/locale";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";

export default function CommentsSection({ fileId, uploaderId }: { fileId: number, uploaderId: number }) {
  const { user } = useAuth();
  const currentUserId = user?.studentDbId ?? user?.id ?? -1;
  const isUploader = currentUserId === uploaderId;
  const isAdmin = Boolean(user?.isAdmin || user?.role === "admin");
  const isModerator = user?.role === "moderator" || user?.isModerator === true;
  const canModerateDelete = isAdmin || isModerator;

  const [commentText, setCommentText] = useState("");
  const [replyText, setReplyText] = useState("");
  const [replyingTo, setReplyingTo] = useState<number | null>(null);

  const utils = trpc.useUtils();
  const commentsQuery = trpc.comments.list.useQuery({ fileId });

  const createMutation = trpc.comments.create.useMutation({
    onSuccess: () => {
      setCommentText("");
      utils.comments.list.invalidate({ fileId });
      toast.success("تم إضافة تعليقك");
    },
    onError: (err) => toast.error(err.message)
  });

  const replyMutation = trpc.comments.reply.useMutation({
    onSuccess: () => {
      setReplyText("");
      setReplyingTo(null);
      utils.comments.list.invalidate({ fileId });
    },
    onError: (err) => toast.error(err.message)
  });

  const deleteMutation = trpc.comments.delete.useMutation({
    onSuccess: () => {
      utils.comments.list.invalidate({ fileId });
      toast.success("تم الحذف بنجاح");
    },
    onError: (err) => toast.error(err.message)
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || commentText.length > 500) return;
    createMutation.mutate({ fileId, content: commentText });
  };

  const handleReply = (e: React.FormEvent, commentId: number) => {
    e.preventDefault();
    if (!replyText.trim() || replyText.length > 500) return;
    replyMutation.mutate({ commentId, content: replyText });
  };

  const totalComments = commentsQuery.data 
    ? commentsQuery.data.reduce((acc: number, curr: any) => acc + 1 + (curr.replies?.length || 0), 0)
    : 0;

  return (
    <div className="mt-8 pt-6 border-t" style={{ borderColor: 'var(--border-pink)' }}>
      <div className="flex items-center gap-2 mb-6" style={{ color: 'var(--text-primary)' }}>
        <MessageSquare size={18} />
        <h4 className="font-black text-lg">التعليقات ({totalComments})</h4>
      </div>

      {commentsQuery.isLoading ? (
        <div className="flex justify-center p-6"><Loader2 className="animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="space-y-4 mb-6 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
          {commentsQuery.data?.length === 0 && (
            <p className="text-center text-sm font-bold opacity-60" style={{ color: 'var(--text-muted)' }}>لا توجد تعليقات بعد.</p>
          )}

          {commentsQuery.data?.map((comment: any) => (
            <div key={comment.id} className="p-4 rounded-2xl border bg-background/50" style={{ borderColor: 'var(--border-pink)' }}>
              {/* Main Comment */}
              <div className="flex justify-between items-start mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center bg-primary/10 text-primary">
                    <User size={14} />
                  </div>
                  <span className="font-black text-sm" style={{ color: 'var(--text-primary)' }}>{comment.studentName}</span>
                </div>
                <span className="text-xs opacity-60" style={{ color: 'var(--text-muted)' }}>
                  {formatDistanceToNow(new Date(comment.createdAt), { addSuffix: true, locale: ar })}
                </span>
              </div>

              <p className={`text-sm leading-relaxed pr-10 ${comment.isDeleted ? 'opacity-50 italic' : ''}`} style={{ color: 'var(--text-primary)' }}>
                {comment.content}
              </p>

              <div className="flex gap-4 pr-10 mt-2">
                {(comment.studentId === currentUserId || canModerateDelete) && !comment.isDeleted && (
                  <button 
                    onClick={() => deleteMutation.mutate({ commentId: comment.id })}
                    disabled={deleteMutation.isPending}
                    className="text-xs font-bold text-red-500 hover:opacity-80 flex items-center gap-1 min-h-[44px]"
                  >
                    <Trash2 size={12} /> حذف
                  </button>
                )}
                {isUploader && !comment.isDeleted && (
                  <button 
                    onClick={() => setReplyingTo(replyingTo === comment.id ? null : comment.id)}
                    className="text-xs font-bold hover:opacity-80 flex items-center gap-1 min-h-[44px]"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    <Reply size={12} /> رد
                  </button>
                )}
              </div>

              {/* Reply Input */}
              {replyingTo === comment.id && (
                <form onSubmit={(e) => handleReply(e, comment.id)} className="mt-3 pr-10">
                  <div className="relative">
                    <textarea
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value.slice(0, 500))}
                      placeholder="اكتب ردك هنا..."
                      className="w-full bg-background border rounded-xl p-3 text-sm min-h-[48px] resize-none pr-12 focus:outline-none"
                      style={{ borderColor: 'var(--border-pink)', color: 'var(--text-primary)' }}
                    />
                    <Button
                      type="submit"
                      disabled={replyMutation.isPending || !replyText.trim()}
                      className="absolute left-2 bottom-2 h-8 w-8 p-0 rounded-lg"
                      style={{ background: 'var(--button-gradient)', color: 'white' }}
                    >
                      {replyMutation.isPending ? <Loader2 className="animate-spin h-4 w-4" /> : <Send size={14} className="rotate-180" />}
                    </Button>
                  </div>
                  <span className="text-[10px] opacity-60 mt-1 block" style={{ color: 'var(--text-muted)' }}>{replyText.length}/500</span>
                </form>
              )}

              {/* Replies */}
              {comment.replies && comment.replies.length > 0 && (
                <div className="mt-4 pr-6 space-y-3 border-r-2" style={{ borderColor: 'var(--border-pink)' }}>
                  {comment.replies.map((reply: any) => (
                    <div key={reply.id} className="p-3 rounded-xl bg-background border" style={{ borderColor: 'rgba(66,109,114,0.1)' }}>
                      <div className="flex justify-between items-start mb-1">
                        <span className="font-black text-xs flex items-center gap-1" style={{ color: 'var(--text-primary)' }}>
                          <User size={10} /> {reply.studentName}
                        </span>
                        <span className="text-[10px] opacity-60" style={{ color: 'var(--text-muted)' }}>
                          {formatDistanceToNow(new Date(reply.createdAt), { addSuffix: true, locale: ar })}
                        </span>
                      </div>
                      <p className={`text-xs leading-relaxed ${reply.isDeleted ? 'opacity-50 italic' : ''}`} style={{ color: 'var(--text-primary)' }}>
                        {reply.content}
                      </p>
                      {(reply.studentId === currentUserId || canModerateDelete) && !reply.isDeleted && (
                        <button 
                          onClick={() => deleteMutation.mutate({ commentId: reply.id })}
                          disabled={deleteMutation.isPending}
                          className="text-[10px] font-bold text-red-500 hover:opacity-80 mt-1 min-h-[44px]"
                        >
                          حذف
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Main Comment Input */}
      <form onSubmit={handleCreate} className="relative mt-4">
        <textarea
          value={commentText}
          onChange={(e) => setCommentText(e.target.value.slice(0, 500))}
          placeholder="اكتب تعليقاً..."
          className="w-full bg-background border rounded-2xl p-4 text-sm min-h-[48px] resize-none pr-14 focus:outline-none"
          style={{ borderColor: 'var(--border-pink)', color: 'var(--text-primary)' }}
        />
        <Button
          type="submit"
          disabled={createMutation.isPending || !commentText.trim()}
          className="absolute left-2 bottom-2 h-10 px-4 rounded-xl font-bold flex gap-2"
          style={{ background: 'var(--button-gradient)', color: 'white' }}
        >
          {createMutation.isPending ? <Loader2 className="animate-spin h-4 w-4" /> : <Send size={16} className="rotate-180" />}
          إرسال
        </Button>
        <span className="text-[10px] opacity-60 mt-1 block absolute -bottom-5 right-2" style={{ color: 'var(--text-muted)' }}>
          {commentText.length}/500
        </span>
      </form>
    </div>
  );
}
