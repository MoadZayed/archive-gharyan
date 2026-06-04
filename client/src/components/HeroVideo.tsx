import React, { useState, useEffect, useRef } from "react";
import { Volume2, VolumeX } from "lucide-react";

export default function HeroVideo() {
  const [showText, setShowText] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);

  // 📱 تجربة الجوال: نظراً لأن بعض متصفحات الجوال تمنع الـ autoPlay، 
  // نُظهر النص احتياطياً بعد 4 ثوانٍ إذا لم ينتهِ الفيديو.
  useEffect(() => {
    const isMobile = typeof window !== "undefined" && window.innerWidth <= 768;
    let timeoutId: NodeJS.Timeout;

    if (isMobile) {
      timeoutId = setTimeout(() => {
        setShowText(true);
      }, 4000);
    }

    // تنظيف المؤقت
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);

  // 🎬 يظهر النص تلقائياً بمجرد وصول الفيديو لآخر إطار
  const handleVideoEnded = () => {
    setShowText(true);
  };

  // 🔊 زر التحكم بالصوت لتجربة أفضل (Accessibility)
  const toggleMute = () => {
    if (videoRef.current) {
      videoRef.current.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  return (
    <div
      className="relative w-full h-screen overflow-hidden bg-gradient-to-br from-slate-900 to-indigo-950"
      dir="rtl"
      role="img"
      aria-label="قسم ترحيبي يعرض بيئة دراسية ليلية"
    >
      {/* 
        🎬 فيديو الخلفية:
        يُشغل صامتاً مرة واحدة ولا يتكرر (لا يوجد loop).
        ملاحظة: هذا الرابط مؤقت لغرض الـ Placeholder.
      */}
      <video
        ref={videoRef}
        className="absolute top-0 left-0 w-full h-full object-cover z-0"
        src="/videos/hero-placeholder.mp4"
        autoPlay
        muted={isMuted}
        playsInline
        preload="metadata"
        onEnded={handleVideoEnded}
        aria-label="فيديو ترحيبي للمنصة"
        // poster="/assets/placeholder.jpg" // يُضاف لاحقاً
      />

      {/* 
        تظليل خفيف (Overlay) فوق الفيديو لضمان 
        وضوح النص الأبيض أياً كان سطوع الفيديو 
      */}
      <div className="absolute inset-0 bg-black/30 z-10 pointer-events-none"></div>

      {/* 
        ✍️ النص الترحيبي العربي المتراكب:
        يبدأ بشفافية 0 وإزاحة للأسفل، ثم يظهر بـ CSS Transition
      */}
      <div className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none px-4">
        <h1
          style={{ fontFamily: "'Cairo', 'Tajawal', sans-serif" }}
          className={`font-bold text-white text-center drop-shadow-xl tracking-wide
            text-4xl md:text-6xl
            transition-all duration-[800ms] ease-out
            ${showText ? "opacity-100 translate-y-0" : "opacity-0 translate-y-5"}
          `}
        >
          أرشيف كلية تقنية المعلومات يرحب بك
        </h1>
      </div>

      {/* 🎵 أداة وصول (Accessibility): زر التحكم بالصوت */}
      <button
        onClick={toggleMute}
        className="absolute bottom-6 left-6 z-20 p-3 bg-black/40 hover:bg-black/60 rounded-full text-white transition-colors backdrop-blur-sm"
        aria-label={isMuted ? "تشغيل الصوت" : "كتم الصوت"}
      >
        {isMuted ? <VolumeX size={24} /> : <Volume2 size={24} />}
      </button>
    </div>
  );
}
