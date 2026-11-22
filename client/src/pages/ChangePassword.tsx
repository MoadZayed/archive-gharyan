import { useState } from "react";
import { useLocation } from "wouter";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";
import { ShieldAlert, Loader2, Lock } from "lucide-react";
import { validatePasswordAgainstPolicy } from "@shared/authValidation";

export default function ChangePassword() {
  const [, navigate] = useLocation();
  const { user, login, refresh } = useAuth({ redirectOnUnauthenticated: true });
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const changeMutation = trpc.auth.changePassword.useMutation({
    onSuccess: async (data) => {
      if (data?.token) {
        await login(data.token);
      }
      toast.success("تم تعيين كلمة المرور الجديدة بنجاح");
      await refresh();
      if (user?.role === "professor") {
        navigate("/professor/dashboard", { replace: true });
      } else {
        navigate("/files", { replace: true });
      }
    },
    onError: (err) => {
      toast.error(err.message || "فشل تحديث كلمة المرور");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const passCheck = validatePasswordAgainstPolicy(newPassword, {
      studentID: user?.studentID,
      teacherUsername: (user as any)?.teacherUsername,
    });
    if (!passCheck.valid) {
      toast.error(passCheck.message);
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("كلمتا المرور غير متطابقتين");
      return;
    }
    changeMutation.mutate({ currentPassword, newPassword });
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
      dir="rtl"
    >
      <Card
        className="w-full max-w-md p-8 rounded-[2.5rem] border shadow-2xl"
        style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-pink)" }}
      >
        <div className="text-center mb-6 space-y-2">
          <div className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center bg-amber-500/15 text-amber-500">
            <ShieldAlert size={34} />
          </div>
          <h1 className="text-2xl font-black">تعيين كلمة مرور جديدة</h1>
          <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
            تم إصدار كلمة مرور مؤقتة لحسابك. يجب تعيين كلمة مرور شخصية جديدة قبل متابعة استخدام المنصة.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-black px-2" style={{ color: "var(--accent-secondary)" }}>
              كلمة المرور المؤقتة الحالية
            </label>
            <div className="relative">
              <Lock className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5 opacity-50" />
              <Input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="h-12 pr-12 rounded-2xl font-bold border"
                style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)", color: "var(--text-primary)" }}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-black px-2" style={{ color: "var(--accent-secondary)" }}>
              كلمة المرور الجديدة (8 أحرف على الأقل)
            </label>
            <Input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              className="h-12 rounded-2xl font-bold border"
              style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)", color: "var(--text-primary)" }}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-black px-2" style={{ color: "var(--accent-secondary)" }}>
              تأكيد كلمة المرور الجديدة
            </label>
            <Input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={8}
              className="h-12 rounded-2xl font-bold border"
              style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)", color: "var(--text-primary)" }}
              required
            />
          </div>

          <Button
            type="submit"
            disabled={changeMutation.isPending}
            className="w-full h-12 rounded-2xl font-black text-white border-none mt-2"
            style={{ background: "var(--button-gradient)" }}
          >
            {changeMutation.isPending ? <Loader2 className="animate-spin" /> : "حفظ كلمة المرور الجديدة"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
