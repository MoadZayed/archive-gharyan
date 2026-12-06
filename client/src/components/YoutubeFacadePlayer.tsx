import { useState } from "react";
import { Play } from "lucide-react";
import {
  buildYoutubeNocookieEmbedUrl,
  buildYoutubeThumbnailUrl,
  isValidYoutubeId,
} from "@shared/professorPortal";

interface YoutubeFacadePlayerProps {
  youtubeId: string;
  title: string;
  onActivate?: () => void;
}

/**
 * Privacy-enhanced YouTube facade player:
 * - Shows ONLY the static thumbnail from `i.ytimg.com` + Play button initially.
 * - Never loads any `<iframe>` until the user explicitly clicks Play.
 * - Uses `youtube-nocookie.com/embed/ID?rel=0` with NO autoplay.
 */
export default function YoutubeFacadePlayer({
  youtubeId,
  title,
  onActivate,
}: YoutubeFacadePlayerProps) {
  const [activated, setActivated] = useState(false);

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

  return (
    <button
      type="button"
      onClick={() => {
        setActivated(true);
        onActivate?.();
      }}
      aria-label={`تشغيل المحاضرة المرئية: ${title}`}
      className="group relative w-full aspect-video rounded-2xl overflow-hidden border shadow-xl cursor-pointer block focus:outline-none focus:ring-2 focus:ring-primary"
      style={{
        backgroundColor: "var(--bg-secondary)",
        borderColor: "var(--border-pink)",
      }}
    >
      <img
        src={thumbUrl}
        alt={title}
        loading="lazy"
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
      <div
        className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 transition-opacity"
        style={{ backgroundColor: "rgba(0, 0, 0, 0.38)" }}
      >
        <div
          className="w-16 h-16 md:w-20 md:h-20 rounded-full flex items-center justify-center text-white shadow-2xl transition-transform duration-200 group-hover:scale-110"
          style={{ background: "var(--button-gradient)" }}
        >
          <Play className="w-8 h-8 fill-current ml-0.5" />
        </div>
        <span
          className="px-4 py-1.5 rounded-full text-xs md:text-sm font-black backdrop-blur-md border"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-pink)",
            color: "var(--text-primary)",
          }}
        >
          اضغط لتحميل مشغّل الفيديو
        </span>
      </div>
    </button>
  );
}
