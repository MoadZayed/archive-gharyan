import { Link } from "wouter";

export default function TermsConsent({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return <div className="flex items-start gap-3 text-sm leading-7" dir="rtl">
    <input id="terms-consent" type="checkbox" required checked={checked} onChange={e => onChange(e.target.checked)} className="mt-2 size-5 shrink-0 accent-primary" />
    <div><label htmlFor="terms-consent" className="cursor-pointer">أوافق على </label>
      <Link href="/terms" target="_blank" className="underline">شروط الاستخدام</Link> و<Link href="/privacy" target="_blank" className="underline">سياسة الخصوصية</Link>.
      <span className="block text-muted-foreground">الأرشيف للامتحانات اللي انتهت، والغش ممنوع.</span>
    </div>
  </div>;
}
