import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import PublicHeader from "@/components/PublicHeader";
import Footer from "@/components/Footer";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { FileWarning, Loader2, MessageSquareHeart, RefreshCw, ShieldCheck } from "lucide-react";

export default function Contact() {
  useDocumentTitle("مشكلة أو اقتراح");
  const query = trpc.launch.getSupport.useQuery();

  return (
    <div
      className="min-h-screen flex flex-col overflow-x-hidden"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
      dir="rtl"
    >
      <PublicHeader />

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 md:px-8 py-8 md:py-12">
        <Card
          className="border shadow-sm rounded-3xl overflow-hidden"
          style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-color)" }}
        >
          <CardHeader
            className="p-6 sm:p-9 text-center border-b"
            style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-color)" }}
          >
            <div
              className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center mb-4 text-white shadow-md"
              style={{ background: "var(--button-gradient)" }}
            >
              <MessageSquareHeart className="w-7 h-7" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold mb-1">مشكلة أو اقتراح</h1>
            <p className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
              نسعد بملاحظات الطلبة وأعضاء هيئة التدريس لتحسين تجربة المنصة باستمرار
            </p>
          </CardHeader>

          <CardContent className="p-6 sm:p-9 space-y-6">
            <div
              className="p-5 rounded-2xl border text-center space-y-4"
              style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-color)" }}
            >
              {query.isLoading ? (
                <div role="status" className="inline-flex items-center gap-2 text-sm font-bold">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري تحميل وسيلة التواصل…</span>
                </div>
              ) : query.isError ? (
                <div className="space-y-3">
                  <p role="alert" className="text-sm font-bold text-red-500">
                    تعذّر تحميل وسيلة التواصل.
                  </p>
                  <button
                    type="button"
                    className="inline-flex min-h-12 items-center gap-2 px-4 rounded-xl border font-bold text-sm"
                    style={{ borderColor: "var(--border-color)" }}
                    onClick={() => query.refetch()}
                  >
                    <RefreshCw className="w-4 h-4" />
                    إعادة المحاولة
                  </button>
                </div>
              ) : query.data?.contact ? (
                <div className="space-y-3">
                  <p className="text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
                    يمكنك مراسلة إدارة المنصة مباشرة للإبلاغ عن مشكلة تقنية أو تقديم مقترح تطويري:
                  </p>
                  <a
                    className="inline-flex min-h-12 items-center justify-center rounded-2xl px-6 font-bold text-white shadow-sm"
                    style={{ background: "var(--button-gradient)" }}
                    href={query.data.contact}
                  >
                    تواصل مع إدارة المنصة
                  </a>
                </div>
              ) : (
                <p className="text-sm sm:text-base font-medium leading-relaxed">
                  وسيلة التواصل لم تُحدد بعد. تقدر تقدم{" "}
                  <Link className="underline font-bold" style={{ color: "var(--accent-primary)" }} href="/takedown">
                    طلب إزالة محتوى
                  </Link>{" "}
                  من النموذج الرسمي وستتم مراجعته مباشرة من الإدارة.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link
                href="/takedown"
                className="p-4 rounded-2xl border flex items-start gap-3 transition-colors hover:border-primary"
                style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-color)" }}
              >
                <FileWarning className="w-5 h-5 mt-0.5 shrink-0 text-[#00adef]" />
                <div>
                  <p className="text-sm font-bold">طلب إزالة محتوى</p>
                  <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                    للأساتذة وأصحاب الحقوق الأكاديمية
                  </p>
                </div>
              </Link>

              <Link
                href="/privacy"
                className="p-4 rounded-2xl border flex items-start gap-3 transition-colors hover:border-primary"
                style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-color)" }}
              >
                <ShieldCheck className="w-5 h-5 mt-0.5 shrink-0 text-[#0284c7]" />
                <div>
                  <p className="text-sm font-bold">الخصوصية والشروط</p>
                  <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                    اطّلع على سياسة حماية البيانات
                  </p>
                </div>
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>

      <Footer />
    </div>
  );
}
