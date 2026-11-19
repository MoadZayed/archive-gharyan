import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2, Plus, Copy, Trash2, CheckCircle } from "lucide-react";
import { motion } from "framer-motion";

export default function AdminInvitesTab() {
  const [inviteCount, setInviteCount] = useState<number>(1);
  const invitesQuery = trpc.admin.listAllInvites.useQuery();
  
  const generateMutation = trpc.admin.generateInvites.useMutation({
    onSuccess: (data) => {
      toast.success(`تم إنشاء ${data.codes.length} كود جديد بنجاح`);
      invitesQuery.refetch();
    },
    onError: (err) => toast.error(err.message)
  });

  const revokeMutation = trpc.admin.revokeInvite.useMutation({
    onSuccess: () => {
      toast.success("تم إبطال الكود بنجاح");
      invitesQuery.refetch();
    },
    onError: (err) => toast.error(err.message)
  });

  const handleGenerate = () => {
    generateMutation.mutate({ count: inviteCount });
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("تم نسخ الكود");
  };

  return (
    <div className="space-y-6">
      <Card className="p-8 backdrop-blur-3xl rounded-[3rem] border" style={{ backgroundColor: 'var(--bg-cards)', borderColor: 'var(--border-pink)' }}>
        <h2 className="text-2xl font-black mb-6 text-primary">إنشاء أكواد دعوة للأساتذة</h2>
        <div className="flex items-center gap-4 max-w-md">
          <input 
            type="number" 
            min="1" 
            max="100" 
            value={inviteCount}
            onChange={(e) => setInviteCount(Number(e.target.value))}
            className="w-24 px-4 py-3 bg-background/50 border border-border rounded-xl font-bold"
          />
          <Button 
            onClick={handleGenerate} 
            disabled={generateMutation.isPending}
            className="flex-1 rounded-xl h-[50px] font-bold gap-2 btn-rgb text-white"
          >
            {generateMutation.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            إنشاء أكواد جديدة
          </Button>
        </div>
      </Card>

      <Card className="p-8 backdrop-blur-3xl rounded-[3rem] border" style={{ backgroundColor: 'var(--bg-cards)', borderColor: 'var(--border-pink)' }}>
        <h2 className="text-2xl font-black mb-6 text-primary">الأكواد الحالية</h2>
        
        {invitesQuery.isLoading ? (
          <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary w-8 h-8" /></div>
        ) : invitesQuery.data?.length === 0 ? (
          <div className="text-center py-20 text-muted-foreground font-bold">لا توجد أكواد دعوة حالياً</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {invitesQuery.data?.map(invite => (
              <motion.div key={invite.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                <Card className="p-6 rounded-2xl border flex flex-col gap-4 bg-background/30 hover:bg-background/50 transition-colors">
                  <div className="flex justify-between items-start">
                    <div>
                      <code className="text-lg font-mono font-black text-primary bg-primary/10 px-3 py-1 rounded-lg">
                        {invite.code}
                      </code>
                      <div className="mt-3 flex items-center gap-2">
                        {invite.status === 'active' ? (
                          <span className="text-xs font-bold text-emerald-500 bg-emerald-500/10 px-2 py-1 rounded-md">متاح للاستخدام</span>
                        ) : invite.status === 'used' ? (
                          <span className="text-xs font-bold text-blue-500 bg-blue-500/10 px-2 py-1 rounded-md">مُستخدم</span>
                        ) : (
                          <span className="text-xs font-bold text-red-500 bg-red-500/10 px-2 py-1 rounded-md">مُلغى</span>
                        )}
                      </div>
                    </div>
                    {invite.status === 'active' && (
                      <div className="flex gap-2">
                        <Button variant="ghost" size="icon" onClick={() => copyToClipboard(invite.code)} className="h-8 w-8 rounded-lg hover:bg-primary/10 hover:text-primary">
                          <Copy size={16} />
                        </Button>
                        <Button variant="ghost" size="icon" disabled={revokeMutation.isPending} onClick={() => revokeMutation.mutate({ id: invite.id })} className="h-8 w-8 rounded-lg hover:bg-red-500/10 hover:text-red-500 text-red-400">
                          <Trash2 size={16} />
                        </Button>
                      </div>
                    )}
                  </div>
                  {invite.status === 'used' && invite.studentName && (
                    <div className="text-sm font-bold text-muted-foreground bg-white/5 p-3 rounded-xl flex items-center gap-2">
                      <CheckCircle size={16} className="text-blue-500" />
                      استُخدم بواسطة: <span className="text-foreground">{invite.studentName}</span>
                    </div>
                  )}
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
