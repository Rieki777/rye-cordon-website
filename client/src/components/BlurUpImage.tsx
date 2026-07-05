/*
 * BlurUpImage: loads images with a blur-up transition.
 * Shows a blurred placeholder that sharpens when the full image loads.
 * Uses native loading="lazy" for viewport-based loading.
 */

import { useState, useRef, useEffect } from "react";

interface BlurUpImageProps {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
}

export default function BlurUpImage({ src, alt, className = "", style }: BlurUpImageProps) {
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    // If image is already cached/loaded
    if (imgRef.current?.complete && imgRef.current?.naturalHeight > 0) {
      setLoaded(true);
    }
  }, []);

  return (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      loading="lazy"
      onLoad={() => setLoaded(true)}
      className={`blur-up ${loaded ? "loaded" : ""} ${className}`}
      style={style}
    />
  );
}
