// A file's fingerprint (M1 1.1): SHA-256 of its first and last MiB, its size
// and its lastModified, so re-picking the same 4 GB clip after a closed tab
// finds its upload in a second, without reading the whole file. WebCrypto, so
// it runs the same in Safari and in Node (the tests).

export const FINGERPRINT_SLICE = 1024 * 1024;

/** A File, or anything shaped like one. */
export type Fingerprintable = { size: number; lastModified: number; slice(start?: number, end?: number): Blob };

const hex = (buf: ArrayBuffer): string => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function fingerprint(file: Fingerprintable): Promise<string> {
  const head = new Uint8Array(await file.slice(0, FINGERPRINT_SLICE).arrayBuffer());
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - FINGERPRINT_SLICE), file.size).arrayBuffer());
  const meta = new TextEncoder().encode(`:${file.size}:${file.lastModified}`);
  const all = new Uint8Array(head.length + tail.length + meta.length);
  all.set(head, 0);
  all.set(tail, head.length);
  all.set(meta, head.length + tail.length);
  return hex(await crypto.subtle.digest("SHA-256", all));
}
