import { useState } from "react";
import { Image as ImageIcon, Play, WifiOff } from "lucide-react";
import {
  buildYoutubeNocookieEmbedUrl,
  buildYoutubeThumbnailUrl,
  isValidYoutubeId,
} from "@shared/professorPortal";
import { useDataSaver } from "@/contexts/DataSaverContext";

interface YoutubeFacadePlayerProps {
  youtubeId: string;
  title: string;
  onActivate?: () => void;
}

/**
 * Privacy-enhanced & Data-Saver-aware YouTube facade player:
 * - Normal mode: Shows static thumbnail from `i.ytimg.com` + Play button (lazy-loaded).
 * - Data-Saver mode (`وضع توفير البيانات`): Defers even the external thumbnail image until requested (`صور مصغرة مؤجلة`),
 *   keeping network usage at 0 bytes until explicit interaction!
 * - Never loads any `<iframe>` until the user explicitly clicks Play (`youtube-nocookie.com/embed/ID?rel=0`, no autoplay).
 */
export default function YoutubeFacadePlayer({
  youtubeId,
  title,
  onActivate,
}: YoutubeFacadePlayerProps) {
  const { dataSaverEnabled } = useDataSaver();
  const [activated, setActivated] = useState(false);
  const [thumbnailRevealed, setThumbnailRevealed] = useState(false);

  if (!isValidYoutubeId(youtubeId)) {
    return (
      <div
        className="w-full aspect-video rounded-2xl border flex items-center justify-center p-6 text-center font-bold"
        style={{
          backgroundColor: "var(--bg-secondary)",
          borderColor: "var(--border-pink)",
          color: "var(--text-muted)",
        }}
      >
        معرّف الفيديو غير صالح للعرض
      </div>
    );
  }

  const thumbUrl = buildYoutubeThumbnailUrl(youtubeId);
  const embedUrl = buildYoutubeNocookieEmbedUrl(youtubeId);

  if (activated) {
    return (
      <div
        className="w-full aspect-video rounded-2xl overflow-hidden border shadow-xl"
        style={{
          backgroundColor: "var(--bg-cards)",
          borderColor: "var(--border-pink)",
        }}
      >
        <iframe
          src={embedUrl}
          title={title}
          className="w-full h-full border-0"
          allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      </div>
    );
  }

  const shouldDeferThumbnail = dataSaverEnabled && !thumbnailRevealed;

  return (
    <div
      className="relative w-full aspect-video rounded-2xl overflow-hidden border shadow-xl flex flex-col items-center justify-center"
      style={{
        backgroundColor: "var(--bg-secondary)",
        borderColor: "var(--border-pink)",
      }}
    >
      {!shouldDeferThumbnail && (
        <img
          src={thumbUrl}
          alt={title}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}

      <div
        className="relative z-10 w-full h-full flex flex-col items-center justify-center gap-3 p-4 text-center"
        style={{
          backgroundColor: shouldDeferThumbnail
            ? "transparent"
            : "rgba(0, 0, 0, 0.38)",
        }}
      >
        {shouldDeferThumbnail && (
          <span
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-pink)",
              color: "var(--text-muted)",
            }}
          >
            <WifiOff className="w-3.5 h-3.5" />
            وضع توفير البيانات مفعّل — الصورة المصغرة مؤجلة
          </span>
        )}

        <button
          type="button"
          onClick={() => {
            setActivated(true);
            onActivate?.();
          }}
          aria-label={`تشغيل المحاضرة المرئية: ${title}`}
          className="inline-flex items-center gap-2.5 px-5 py-3 rounded-2xl font-black text-sm md:text-base text-white shadow-lg transition-transform active:scale-95 cursor-pointer"
          style={{ background: "var(--button-gradient)" }}
        >
          <Play className="w-5 h-5 fill-current" />
          <span>تشغيل المحاضرة المرئية</span>
        </button>

        {shouldDeferThumbnail ? (
          <button
            type="button"
            onClick={() => setThumbnailRevealed(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-pink)",
              color: "var(--text-primary)",
            }}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            عرض الصورة المصغرة فقط
          </button>
        ) : (
          <span
            className="px-3.5 py-1 rounded-full text-xs font-bold backdrop-blur-md border"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-pink)",
              color: "var(--text-primary)",
            }}
          >
            لا يبدأ استهلاك الفيديو إلا عند الضغط
          </span>
        )}
      </div>
    </div>
  );
}
