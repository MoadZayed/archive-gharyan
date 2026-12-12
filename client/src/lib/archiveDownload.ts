import { toast } from "sonner";
import { buildApiUrl } from "./apiBase";
import { getToken } from "./trpc";

export async function downloadArchiveFile(fileId: number, fileName: string) {
  try {
    const token = getToken();
    if (!token) throw new Error("Missing session");
    const response = await fetch(buildApiUrl(`/api/files/download/${fileId}`), {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "error",
    });
    if (!response.ok) throw new Error("Download unavailable");
    const isLink = response.headers.get("content-type")?.includes("application/json");
    const url = isLink ? new URL((await response.json()).url) : null;
    if (url && url.protocol !== "https:") throw new Error("Invalid download URL");
    const href = url?.href ?? URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = href;
    link.download = fileName;
    link.rel = "noreferrer";
    document.body.append(link);
    link.click();
    link.remove();
    if (!url) setTimeout(() => URL.revokeObjectURL(href), 30_000);
  } catch {
    toast.error("تعذّر تنزيل الملف، حاول مرة ثانية.");
  }
}
