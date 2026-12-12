import { BRAND } from "@shared/brand";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { motion } from "framer-motion";
import { ChevronRight, ShieldCheck, Database, Cpu, Cookie, UserCheck, Mail, FileWarning } from "lucide-react";
import SupportLink from "@/components/SupportLink";
import Logo from "@/components/Logo";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

export default function PrivacyPolicy() {
  const [, navigate] = useLocation();
  useDocumentTitle("سياسة الخصوصية");

  return (
    <div className="min-h-screen p-6 md:p-12 transition-colors duration-1000" style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }} dir="rtl">
      {/* Background Orbs */}
      <div 
        className="fixed top-[-10%] left-[-10%] w-[60%] h-[60%] rounded-full blur-[120px] pointer-events-none opacity-20"
        style={{ backgroundColor: 'var(--accent-primary)' }}
      />
      <div 
        className="fixed bottom-[-10%] right-[-10%] w-[60%] h-[60%] rounded-full blur-[120px] pointer-events-none opacity-20"
        style={{ backgroundColor: 'var(--accent-secondary)' }}
      />

      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-4xl mx-auto relative z-10"
      >
        <div className="flex flex-wrap gap-4 justify-between items-center mb-8">
          <Logo />
          <Button 
            variant="outline" 
            onClick={() => navigate("/")}
            className="rounded-2xl gap-2 font-black border-white/20 backdrop-blur-xl hover:bg-[rgba(66,109,114,0.1)] transition-colors"
            style={{ color: 'var(--text-primary)' }}
          >
            <ChevronRight />
            العودة للرئيسية
          </Button>
        </div>

        <Card className="backdrop-blur-3xl border shadow-2xl rounded-[3rem] overflow-hidden" style={{ backgroundColor: 'var(--bg-cards)', borderColor: 'var(--border-pink)' }}>
          <CardHeader className="p-5 sm:p-10 text-center" style={{ backgroundColor: 'rgba(66,109,114,0.05)' }}>
            <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center mb-6 shadow-[0_10px_30px_rgba(66,109,114,0.3)]" style={{ background: 'var(--button-gradient)', color: 'white' }}>
              <ShieldCheck size={32} />
            </div>
            <h1 className="text-3xl sm:text-4xl font-black" style={{ color: 'var(--text-primary)' }}>
              سياسة الخصوصية
            </h1>
            <p className="mt-4 font-bold text-lg" style={{ color: 'var(--accent-primary)' }}>
              {BRAND.nameAr} — كلية تقنية المعلومات غريان
            </p>
          </CardHeader>

          <CardContent className="p-5 sm:p-10 md:p-16 space-y-12">
            <section className="space-y-4">
              <div className="flex items-center gap-3 mb-2">
                <UserCheck style={{ color: 'var(--accent-primary)' }} />
                <h3 className="text-xl font-black" style={{ color: 'var(--text-primary)' }}>المقدمة</h3>
              </div>
              <p className="leading-relaxed font-bold" style={{ color: 'var(--text-muted)' }}>
                خصوصيتك وبياناتك الأكاديمية هي جوهر اهتمامنا. نحن نلتزم بحماية المعلومات الشخصية التي تشاركها معنا وتوفير بيئة تعليمية آمنة ومنظمة.
              </p>
            </section>

            <Separator style={{ backgroundColor: 'var(--glass-white)' }} />

            <section className="space-y-4">
              <div className="flex items-center gap-3 mb-2">
                <Database style={{ color: 'var(--accent-primary)' }} />
                <h3 className="text-xl font-black" style={{ color: 'var(--text-primary)' }}>جمع المعلومات</h3>
              </div>
              <p className="leading-relaxed font-bold" style={{ color: 'var(--text-muted)' }}>
                نعالج رقم القيد والاسم والبريد لإدارة الحسابات، ومعلومات الاستخدام اللازمة للمكتبة وسجل الإدارة. عند اختيار الدخول عبر Google، نستعمل معرّف حساب Google والبريد والاسم لربط الحساب. إذا فعّلت الإدارة سجل الطلاب في Google Sheets، تُرسل إليه بيانات التسجيل المخصصة للسجل.
              </p>
            </section>

            <Separator style={{ backgroundColor: 'var(--glass-white)' }} />

            <section className="space-y-4">
              <div className="flex items-center gap-3 mb-2">
                <Cpu style={{ color: 'var(--accent-primary)' }} />
                <h3 className="text-xl font-black" style={{ color: 'var(--text-primary)' }}>الذكاء الاصطناعي والمعالجة</h3>
              </div>
              <div className="p-6 rounded-2xl border" style={{ backgroundColor: 'rgba(66,109,114,0.05)', borderColor: 'var(--border-pink)' }}>
                <p className="leading-relaxed font-bold" style={{ color: 'var(--text-muted)' }}>
                  تُحفظ الملفات في مخزن Backblaze B2 الخاص عند ربطه. يمكن استخدام تحليل آلي لاستخراج بيانات الأرشفة، وقد تتم المعالجة قبل اعتماد الملف للنشر.
                  <br />
                  <span className="text-sm mt-2 block italic opacity-80">
                    عند تفعيل خدمة التحليل قد يُرسل محتوى الملف إلى مزوّد الخدمة الخارجي. لا ترفع معلومات شخصية حساسة أو محتوى لا تملك إذناً بمشاركته.
                  </span>
                </p>
              </div>
            </section>

            <Separator style={{ backgroundColor: 'var(--glass-white)' }} />

            <section className="space-y-4">
              <div className="flex items-center gap-3 mb-2">
                <Cookie style={{ color: 'var(--accent-primary)' }} />
                <h3 className="text-xl font-black" style={{ color: 'var(--text-primary)' }}>ملفات الارتباط (Cookies)</h3>
              </div>
              <p className="leading-relaxed font-bold" style={{ color: 'var(--text-muted)' }}>
                نحن نستخدم تقنيات التأمين الحديثة (JWT) فقط للحفاظ على أمان جلستك والتعرف على هويتك داخل المنصة. لا نستخدم أي ملفات ارتباط تتبعية أو تسويقية تابعة لجهات خارجية.
              </p>
            </section>

            <Separator style={{ backgroundColor: 'var(--glass-white)' }} />

            <section className="space-y-4">
              <div className="flex items-center gap-3 mb-2">
                <ShieldCheck style={{ color: 'var(--accent-primary)' }} />
                <h3 className="text-xl font-black" style={{ color: 'var(--text-primary)' }}>حماية البيانات وحقوقك</h3>
              </div>
              <p className="leading-relaxed font-bold" style={{ color: 'var(--text-muted)' }}>
                نستخدم صلاحيات الوصول وتجزئة كلمات المرور لحماية الحسابات. يمكنك التواصل مع الإدارة لطلب تصحيح بياناتك أو حذفها. تخضع إزالة المساهمات للمراجعة وحقوق أصحاب المحتوى، وقد تُحفظ سجلات الإدارة اللازمة لتتبع الإجراءات.
              </p>
            </section>

            <Separator style={{ backgroundColor: 'var(--glass-white)' }} />

            <section className="space-y-4">
              <div className="flex items-center gap-3 mb-2">
                <FileWarning style={{ color: 'var(--accent-primary)' }} />
                <h3 className="text-xl font-black" style={{ color: 'var(--text-primary)' }}>حقوق النشر وطلبات إزالة المحتوى</h3>
              </div>
              <p className="leading-relaxed font-bold" style={{ color: 'var(--text-muted)' }}>
                تلتزم المنصة بنشر المواد التعليمية والامتحانات المنتهية للأغراض الأكاديمية فقط مع احترام حقوق أعضاء هيئة التدريس والكلية. يحق لأي أستاذ مادة أو جهة مخوّلة أو صاحب حقوق طلب إزالة أي ملف أو مادة عبر نموذج طلب الإزالة المخصص، وتتم مراجعته ومعالجته من الإدارة بأولوية قصوى.
              </p>
              <div>
                <Button
                  variant="outline"
                  onClick={() => navigate("/takedown")}
                  className="rounded-2xl font-black gap-2 border"
                  style={{ borderColor: 'var(--border-pink)', color: 'var(--accent-primary)' }}
                >
                  <FileWarning size={18} />
                  تقديم طلب إزالة محتوى (/takedown)
                </Button>
              </div>
            </section>

            <div className="p-8 rounded-[2rem] text-center border-2 border-dashed" style={{ backgroundColor: 'rgba(66,109,114,0.02)', borderColor: 'var(--border-pink)' }}>
              <div className="flex justify-center gap-2 mb-4">
                <Mail style={{ color: 'var(--accent-primary)' }} size={20} />
                <h4 className="font-black" style={{ color: 'var(--text-primary)' }}>تواصل معنا</h4>
              </div>
              <p className="font-bold" style={{ color: 'var(--text-muted)' }}>
                لأي استفسارات بخصوص الخصوصية، تواصل مع إدارة المنصة
                <br />
                (كلية تقنية المعلومات - غريان)
              </p>
              <SupportLink />
            </div>
          </CardContent>
        </Card>

        <div className="mt-12 text-center">
           <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: 'var(--text-muted)' }}>
             {BRAND.nameAr} • 2026
           </p>
        </div>
      </motion.div>
    </div>
  );
}
