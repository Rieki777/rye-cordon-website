/*
 * ParallaxPage: Shared layout component for pages with full-height
 * scrolling background images. Supports single or multi-section backgrounds
 * that tile vertically for seamless coverage. Background moves at configurable
 * scroll speed. Disabled on mobile for performance (static bg instead).
 */

import { useEffect, useRef, useState, type ReactNode } from "react";

interface ParallaxPageProps {
  /** Single background image URL (legacy) */
  bgImage?: string;
  /** Array of background image URLs that tile vertically top to bottom */
  bgImages?: string[];
  children: ReactNode;
  /** Parallax speed multiplier. 0 = static, 0.5 = half scroll speed. Default 0.4 */
  speed?: number;
  /** Optional overlay gradient */
  overlay?: string;
  /** Bottom color to fill any remaining space below the last bg section */
  bottomColor?: string;
}

export default function ParallaxPage({
  bgImage,
  bgImages,
  children,
  speed = 0.4,
  overlay = "rgba(255,255,255,0.08)",
  bottomColor = "#1a1a0e",
}: ParallaxPageProps) {
  const bgRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);

  // Resolve to array of images
  // phones get the 900px copy of our own backgrounds
  const pick = (u: string) => (isMobile && u.startsWith("/images/bg/") ? u.replace(/\.webp$/, "-sm.webp") : u);
  const images = (bgImages && bgImages.length > 0 ? bgImages : bgImage ? [bgImage] : []).map(pick);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  useEffect(() => {
    if (isMobile) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (prefersReduced) return;

    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          if (bgRef.current) {
            const scrolled = window.pageYOffset;
            bgRef.current.style.transform = `translate3d(0, ${
              -(scrolled * speed)
            }px, 0)`;
          }
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [isMobile, speed]);

  if (images.length === 0) {
    return (
      <div className="relative min-h-screen">
        <div className="relative z-10">{children}</div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative min-h-screen">
      {/* Background container: fixed position behind content */}
      <div className="fixed inset-0 -z-10 overflow-hidden" data-painting style={{ background: bottomColor }}>
        <div
          ref={bgRef}
          className="absolute top-0 left-0 w-full will-change-transform"
          style={{
            height: images.length > 1
              ? `${images.length * 100}vh`
              : isMobile ? "100%" : "250%",
          }}
        >
          {images.length === 1 ? (
            <div
              className="absolute inset-0"
              style={{
                backgroundImage: `url(${images[0]})`,
                backgroundSize: "cover",
                backgroundPosition: "top center",
                backgroundRepeat: "no-repeat",
              }}
            />
          ) : (
            images.map((img, idx) => (
              <div
                key={idx}
                className="absolute left-0 w-full"
                style={{
                  top: `${(idx / images.length) * 100}%`,
                  height: `${(1 / images.length) * 100 + 2}%`,
                  backgroundImage: `url(${img})`,
                  backgroundSize: "cover",
                  backgroundPosition: idx === 0 ? "top center" : idx === images.length - 1 ? "bottom center" : "center center",
                  backgroundRepeat: "no-repeat",
                }}
              >
                {idx > 0 && (
                  <div
                    className="absolute top-0 left-0 w-full"
                    style={{
                      height: "15%",
                      background: "linear-gradient(to bottom, rgba(0,0,0,0.15), transparent)",
                    }}
                  />
                )}
              </div>
            ))
          )}
        </div>
        {/* Subtle overlay for readability */}
        <div
          className="absolute inset-0"
          style={{ background: overlay }}
        />
      </div>

      {/* Scrolling content - TRANSPARENT so background shows through */}
      <div className="relative z-10">{children}</div>
    </div>
  );
}
