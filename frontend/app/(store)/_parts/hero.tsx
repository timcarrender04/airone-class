"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

const POSTER = "/airone/airone-1-poster.jpg?v=2";
const FILM = "/airone/airone-1.mp4?v=2";

/**
 * The homepage film, full-bleed and otherwise empty. It plays on its own, and visitors who ask
 * for reduced motion keep the poster.
 */
export function Hero() {
  const ref = useRef<HTMLVideoElement>(null);
  // Drop the poster once frames are on screen. Leaving it set makes the loop flash the still.
  const [poster, setPoster] = useState(POSTER);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const start = () => {
      if (reduce.matches) {
        video.pause();
        return;
      }
      // Autoplay can still be refused (data saver, low power); the poster stays up if so.
      video.play().catch(() => {});
    };
    start();
    reduce.addEventListener("change", start);
    return () => reduce.removeEventListener("change", start);
  }, []);

  return (
    <section aria-label="Featured" className="relative h-[calc(100svh-114px)] min-h-[520px] overflow-hidden bg-[var(--lab-band)]">
      <Image src={POSTER} alt="" fill priority unoptimized sizes="100vw" className="object-cover object-[50%_40%]" />
      <video
        ref={ref}
        src={FILM}
        poster={poster || undefined}
        muted
        loop
        playsInline
        autoPlay
        preload="auto"
        aria-hidden
        onPlaying={() => setPoster("")}
        className="absolute inset-0 h-full w-full object-cover object-[50%_40%]"
      />
    </section>
  );
}
