import { BRAND } from "@shared/brand";
import { Bell } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatDistanceToNow } from "date-fns";
import { ar } from "date-fns/locale";

export default function NotificationBell() {
  const utils = trpc.useUtils();
  const { data: notifications, isLoading } = trpc.notifications.getUnreadNotifications.useQuery();
  const markAllAsRead = trpc.notifications.markAllAsRead.useMutation({
    onSuccess: () => {
      utils.notifications.getUnreadNotifications.invalidate();
    },
  });

  const acceptAiProposal = trpc.files.acceptAiProposal.useMutation({
    onSuccess: () => {
      utils.notifications.getUnreadNotifications.invalidate();
    }
  });

  const unreadCount = notifications?.length || 0;

  const handleOpenChange = (open: boolean) => {
    if (open && unreadCount > 0) {
      markAllAsRead.mutate();
    }
  };

  return (
    <Popover onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`الإشعارات${unreadCount > 0 ? `، ${unreadCount} غير مقروءة` : ""}`} aria-haspopup="dialog" className="relative hover:bg-accent/50 transition-all rounded-full h-10 w-10">
          <Bell className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white shadow-lg animate-in zoom-in">
              {unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[90vw] sm:w-[400px] md:w-[450px] p-0 rounded-2xl shadow-2xl border-border bg-card/95 backdrop-blur-xl overflow-hidden">
        <div className="p-4 border-b bg-muted/30">
          <h3 className="font-black text-sm uppercase tracking-widest text-primary flex items-center gap-2">
            <Bell className="h-4 w-4" /> الإشعارات
          </h3>
        </div>
        <ScrollArea className="h-[350px]">
          {notifications && notifications.length > 0 ? (
            <div className="flex flex-col">
              {notifications.map((n) => {
                const isProposal = n.message.startsWith('[AI_PROPOSAL]|');
                let fileId = '', fileName = '', proposalText = '', textMessage = n.message;
                if (isProposal) {
                  const parts = n.message.split('|');
                  fileId = parts[1];
                  fileName = parts[2];
                  proposalText = parts.slice(3).join('|');
                  textMessage = `اقتراح للذكاء الاصطناعي لملف "${fileName}":\n${proposalText}`;
                }
                
                return (
                  <div key={n.id} className="p-4 border-b last:border-0 hover:bg-muted/50 transition-colors group">
                    <p className="text-sm md:text-base font-black text-foreground leading-relaxed mb-2 whitespace-pre-wrap">{textMessage}</p>
                    {isProposal && (
                      <div className="flex gap-2 mt-3 mb-3">
                         <Button size="sm" className="font-bold" onClick={(e) => { e.stopPropagation(); acceptAiProposal.mutate({ fileId: Number(fileId), notificationId: n.id, proposal: proposalText }); }}>اعتماد وتطبيق الاقتراح</Button>
                      </div>
                    )}
                    <p className="text-[10px] md:text-xs text-muted-foreground font-bold mt-1">
                      {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true, locale: ar })}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-[300px] text-center p-8">
              <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mb-4">
                <Bell className="h-8 w-8 text-muted-foreground/40" />
              </div>
              <p className="text-sm font-black text-muted-foreground">لا توجد إشعارات جديدة</p>
            </div>
          )}
        </ScrollArea>
        {notifications && notifications.length > 0 && (
          <div className="p-2 border-t bg-muted/10 text-center">
            <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">{BRAND.nameAr}</p>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
