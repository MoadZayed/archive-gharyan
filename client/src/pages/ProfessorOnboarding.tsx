import { useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { PROFESSORS, COURSES } from "@/lib/academicData";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { Check, ChevronsUpDown, ArrowRight, Loader2, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

export default function ProfessorOnboarding() {
  const [, navigate] = useLocation();
  const { user, refresh, logout } = useAuth({ redirectOnUnauthenticated: true });
  useDocumentTitle("تهيئة حساب الأستاذ");

  const [selectedName, setSelectedName] = useState("");
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [openName, setOpenName] = useState(false);
  const [openSubjects, setOpenSubjects] = useState(false);

  const completeOnboardingMutation = trpc.professor.completeOnboarding.useMutation({
    onSuccess: async () => {
      toast.success("تم إعداد الحساب بنجاح!");
      await refresh();
      navigate("/professor/dashboard", { replace: true });
    },
    onError: (err) => {
      toast.error(err.message || "حدث خطأ ما");
    }
  });

  const handleLogout = async () => {
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      toast.error("حدث خطأ أثناء تسجيل الخروج");
    }
  };

  const handleComplete = () => {
    if (!selectedName) {
      toast.error("يرجى اختيار اسم الأستاذ");
      return;
    }
    if (selectedSubjects.length === 0) {
      toast.error("يرجى اختيار مادة واحدة على الأقل");
      return;
    }

    completeOnboardingMutation.mutate({
      professorName: selectedName,
      subjects: selectedSubjects,
    });
  };

  const toggleSubject = (subject: string) => {
    setSelectedSubjects(prev => 
      prev.includes(subject) 
        ? prev.filter(s => s !== subject)
        : [...prev, subject]
    );
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ backgroundColor: 'var(--bg-primary)' }} dir="rtl">
      <Button 
        variant="outline" 
        onClick={handleLogout}
        className="absolute top-4 left-4 bg-[var(--glass-white)] border-[var(--border-pink)] text-red-500 hover:bg-red-500/10 hover:text-red-600 rounded-xl font-bold gap-2 z-50"
      >
        <LogOut className="w-4 h-4" />
        خروج
      </Button>

      <Card className="w-full max-w-lg p-8 rounded-3xl bg-[var(--bg-cards)] border border-[var(--border-pink)] shadow-2xl relative z-10">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-black mb-2" style={{ color: 'var(--text-primary)' }}>تهيئة حساب الأستاذ</h1>
          <p style={{ color: 'var(--text-muted)' }} className="font-bold">يرجى اختيار اسمك والمواد التي تدرسها</p>
        </div>

        <div className="space-y-6">
          <div className="space-y-3">
            <label className="block text-[var(--text-primary)] font-bold text-lg">اختر اسم الأستاذ</label>
            <Popover open={openName} onOpenChange={setOpenName}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={openName}
                  className={cn(
                    "w-full justify-between min-h-[60px] text-lg rounded-xl font-bold bg-[var(--glass-white)] border-[var(--border-pink)] text-[var(--text-primary)] hover:bg-[var(--glass-white)]",
                    !selectedName && "text-[var(--text-muted)]"
                  )}
                >
                  {selectedName || "ابحث عن اسمك..."}
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[--radix-popover-trigger-width] p-0 rounded-xl border border-[var(--border-pink)] bg-[var(--bg-cards)] z-[100]">
                <Command className="bg-transparent">
                  <CommandInput placeholder="ابحث..." className="text-[var(--text-primary)]" />
                  <CommandList className="max-h-60 custom-scrollbar">
                    <CommandEmpty className="text-[var(--text-muted)] py-4 text-center">لا يوجد نتائج</CommandEmpty>
                    <CommandGroup>
                      {PROFESSORS.map((p) => (
                        <CommandItem
                          key={p}
                          value={p}
                          onSelect={(currentValue) => {
                            setSelectedName(currentValue);
                            setOpenName(false);
                          }}
                          className="text-[var(--text-primary)] cursor-pointer aria-selected:bg-primary/20"
                        >
                          <Check className={cn("mr-2 h-4 w-4 text-primary", selectedName === p ? "opacity-100" : "opacity-0")} />
                          {p}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          <div className="space-y-3">
            <label className="block text-[var(--text-primary)] font-bold text-lg">المواد التي تدرسها ({selectedSubjects.length})</label>
            <Popover open={openSubjects} onOpenChange={setOpenSubjects}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={openSubjects}
                  className="w-full justify-between min-h-[60px] text-lg rounded-xl font-bold bg-[var(--glass-white)] border-[var(--border-pink)] text-[var(--text-primary)] hover:bg-[var(--glass-white)]"
                >
                  {selectedSubjects.length > 0 ? `تم اختيار ${selectedSubjects.length} مواد` : "اختر المواد..."}
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[--radix-popover-trigger-width] p-0 rounded-xl border border-[var(--border-pink)] bg-[var(--bg-cards)] z-[100]">
                <Command className="bg-transparent">
                  <CommandInput placeholder="ابحث بكود أو اسم المادة..." className="text-[var(--text-primary)]" />
                  <CommandList className="max-h-60 custom-scrollbar">
                    <CommandEmpty className="text-[var(--text-muted)] py-4 text-center">لا يوجد نتائج</CommandEmpty>
                    <CommandGroup>
                      {COURSES.map((c) => {
                        const val = `${c.code} - ${c.name}`;
                        const isSelected = selectedSubjects.includes(val);
                        return (
                          <CommandItem
                            key={c.code}
                            value={val}
                            onSelect={() => toggleSubject(val)}
                            className="text-[var(--text-primary)] cursor-pointer aria-selected:bg-primary/20"
                          >
                            <div className={cn("mr-2 flex h-4 w-4 items-center justify-center rounded-sm border border-primary", isSelected ? "bg-primary text-white" : "opacity-50")}>
                              {isSelected && <Check className="h-3 w-3" />}
                            </div>
                            {val}
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          <Button 
            onClick={handleComplete}
            disabled={completeOnboardingMutation.isPending}
            className="w-full min-h-[60px] text-xl font-black rounded-xl text-white shadow-lg transition-transform hover:scale-[1.02] active:scale-[0.98]"
            style={{ background: 'var(--button-gradient)' }}
          >
            {completeOnboardingMutation.isPending ? <Loader2 className="animate-spin" /> : "إكمال وإرسال"}
            {!completeOnboardingMutation.isPending && <ArrowRight className="mr-2" />}
          </Button>
        </div>
      </Card>
    </div>
  );
}
