/*
 * Making a ground picture ready to send: any photo, survey or sketch a person
 * picks is drawn onto a canvas no larger than `maxPx` on its long side and
 * saved as a JPEG. Drawing it fresh also drops everything hidden inside the
 * file (where and when it was taken), so only the picture itself is stored.
 */

export interface Picture {
  blob: Blob;
  w: number;
  h: number;
}

const TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Whether the browser can read this file as a ground picture. */
export const isPicture = (file: File) => TYPES.includes(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);

async function load(file: Blob): Promise<{ draw: CanvasImageSource; w: number; h: number; done: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { draw: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
    } catch {
      /* fall through to an <img> */
    }
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  await img.decode();
  return { draw: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
}

/**
 * Shrink a picked file to at most `maxPx` on its long side. Tries a lower
 * quality when the result is still heavier than `maxBytes`. Throws when the
 * file is not a picture the browser can read.
 */
export async function shrinkPicture(file: Blob, maxPx = 2400, maxBytes = 4_500_000): Promise<Picture> {
  const src = await load(file);
  try {
    if (!src.w || !src.h) throw new Error("empty picture");
    const k = Math.min(1, maxPx / Math.max(src.w, src.h));
    const w = Math.max(16, Math.round(src.w * k));
    const h = Math.max(16, Math.round(src.h * k));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("no canvas");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, h);
    g.drawImage(src.draw, 0, 0, w, h);
    for (const q of [0.86, 0.72, 0.58, 0.44]) {
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", q));
      if (blob && blob.size <= maxBytes) return { blob, w, h };
    }
    throw new Error("picture too heavy");
  } finally {
    src.done();
  }
}
