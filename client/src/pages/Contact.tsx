import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import Footer from "@/components/Footer";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

export default function Contact() {
  useDocumentTitle("مشكلة أو اقتراح");
  const query = trpc.launch.getSupport.useQuery();
  return <div className="min-h-screen bg-background text-foreground px-4 py-10" dir="rtl">
    <section className="max-w-xl mx-auto space-y-6">
      <Link href="/" className="inline-flex min-h-12 items-center underline">الرئيسية</Link>
      <h1 className="text-2xl font-bold">مشكلة أو اقتراح</h1>
      {query.isLoading ? <p role="status">جاري تحميل وسيلة التواصل…</p> : query.isError ?
        <div><p role="alert">تعذّر تحميل وسيلة التواصل.</p><button className="min-h-12 underline" onClick={() => query.refetch()}>إعادة المحاولة</button></div> : query.data?.contact ?
        <a className="inline-flex min-h-12 items-center rounded-xl bg-primary text-primary-foreground px-5" href={query.data.contact}>تواصل مع إدارة المنصة</a> :
        <p>وسيلة التواصل لم تُحدد بعد. تقدر تقدم <Link className="underline" href="/takedown">طلب إزالة محتوى</Link> من النموذج.</p>}
    </section><Footer />
  </div>;
}
