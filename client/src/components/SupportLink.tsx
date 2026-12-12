import { trpc } from "@/lib/trpc";

export default function SupportLink() {
  const query = trpc.launch.getSupport.useQuery(undefined, { staleTime: 60_000 });
  return <a href={query.data?.contact || "/contact"} className="inline-flex min-h-12 items-center underline" rel="noopener noreferrer">مشكلة أو اقتراح</a>;
}
