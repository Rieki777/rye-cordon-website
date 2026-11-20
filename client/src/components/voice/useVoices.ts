/*
 * Rye's narrations for the character cards, loaded once per page view.
 */

import { useEffect, useState } from "react";

export type Voice = { url: string; mime: string; seconds: number; at: string };
export type Voices = Record<string, Voice>;

let cache: Promise<Voices> | null = null;
const listeners = new Set<(v: Voices) => void>();

export function loadVoices(fresh = false): Promise<Voices> {
  if (!cache || fresh) {
    cache = fetch("/api/voices", fresh ? { cache: "no-store" } : undefined)
      .then((r) => (r.ok ? r.json() : { voices: {} }))
      .then((j: { voices?: Voices }) => j.voices ?? {})
      .catch(() => ({}));
    cache.then((v) => listeners.forEach((fn) => fn(v)));
  }
  return cache;
}

export function useVoices() {
  const [voices, setVoices] = useState<Voices>({});
  useEffect(() => {
    let live = true;
    const on = (v: Voices) => live && setVoices(v);
    listeners.add(on);
    loadVoices().then(on);
    return () => {
      live = false;
      listeners.delete(on);
    };
  }, []);
  return voices;
}
