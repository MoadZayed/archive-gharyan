import { useState } from "react";
import { motion } from "framer-motion";
import { useLocation } from "wouter";
import { GraduationCap, BookOpen } from "lucide-react";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function RoleSelector() {
  const [, navigate] = useLocation();
  const [selectedRole, setSelectedRole] = useState<"student" | "professor" | null>(null);
  const [isFlipping, setIsFlipping] = useState(false);

  useDocumentTitle("من أنت؟");

  const handleRoleSelection = (role: "student" | "professor") => {
    setSelectedRole(role);
    setIsFlipping(true);
    
    // Wait for animation to finish before navigating
    setTimeout(() => {
      navigate(`/register?role=${role}`);
    }, 400);
  };

  return (
    <div 
      className="min-h-screen flex flex-col items-center justify-center relative overflow-hidden"
      style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
      dir="rtl"
    >
      <div className="three-background-fallback" />

      <div className="fixed left-4 z-[100]" style={{ top: 'calc(16px + var(--sat))' }}>
        <ThemeToggle />
      </div>

      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 text-center mb-12"
      >
        <h1 className="text-4xl md:text-5xl font-black mb-4 dark:text-white">من أنت؟</h1>
        <p className="text-muted-foreground text-lg font-bold">يرجى تحديد دورك في المنصة للبدء</p>
      </motion.div>

      <div className="relative z-10 flex flex-col md:flex-row gap-6 md:gap-8 px-4 w-full max-w-4xl justify-center items-center perspective-1000">
        <motion.button
          onClick={() => handleRoleSelection("student")}
          whileHover={{ y: -8, scale: 1.02 }}
          animate={isFlipping && selectedRole === "student" ? { rotateY: 90, opacity: 0 } : isFlipping && selectedRole !== "student" ? { opacity: 0, scale: 0.9 } : { rotateY: 0, opacity: 1 }}
          transition={{ duration: 0.4 }}
          className="relative group w-full md:w-72 p-8 rounded-3xl bg-card border-2 shadow-xl hover:shadow-2xl transition-all flex flex-col items-center gap-4 cursor-pointer"
          style={{ borderColor: 'var(--border-pink)' }}
        >
          <div className="p-5 rounded-2xl bg-primary/10 text-primary">
            <GraduationCap size={48} />
          </div>
          <h2 className="text-2xl font-black dark:text-white">طالب</h2>
          <p className="text-muted-foreground font-bold text-sm">لديك رقم قيد جامعي</p>
          <div className="absolute inset-0 rounded-3xl bg-primary/5 opacity-0 group-hover:opacity-100 transition-opacity" />
        </motion.button>

        <motion.button
          onClick={() => handleRoleSelection("professor")}
          whileHover={{ y: -8, scale: 1.02 }}
          animate={isFlipping && selectedRole === "professor" ? { rotateY: 90, opacity: 0 } : isFlipping && selectedRole !== "professor" ? { opacity: 0, scale: 0.9 } : { rotateY: 0, opacity: 1 }}
          transition={{ duration: 0.4 }}
          className="relative group w-full md:w-72 p-8 rounded-3xl bg-card border-2 shadow-xl hover:shadow-2xl transition-all flex flex-col items-center gap-4 cursor-pointer"
          style={{ borderColor: 'var(--border-pink)' }}
        >
          <div className="p-5 rounded-2xl bg-blue-500/10 text-blue-500">
            <img src="/professor-icon.png" alt="أستاذ" className="w-12 h-12 object-contain drop-shadow-md" />
          </div>
          <h2 className="text-2xl font-black dark:text-white">أستاذ</h2>
          <p className="text-muted-foreground font-bold text-sm">عضو هيئة التدريس</p>
          <div className="absolute inset-0 rounded-3xl bg-blue-500/5 opacity-0 group-hover:opacity-100 transition-opacity" />
        </motion.button>
      </div>
    </div>
  );
}
