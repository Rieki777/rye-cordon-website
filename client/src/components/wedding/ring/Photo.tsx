/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A photo in the journal. NotePhoto shows one that is kept with a note: a
 * placeholder the shape of the photo first, so nothing jumps, and the picture
 * itself only once it scrolls near the screen. The address it makes is given
 * back when the page goes. PhotoPicker lets a person choose a photo from the
 * phone's library or take one with its camera, makes it smaller, and sends
 * it, so the note can carry it. Screens never call fetch: both go through the
 * store.
 */

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/wedding/kit";
import { shrinkPicture } from "@/components/wedding/picture";
import { useWedding } from "@/components/wedding/store";
import type { Journal } from "@shared/wedding/types";
import { PHOTO } from "./photos";

type Kept = NonNullable<Journal["photo"]>;

/** Load one photo as an address once its box is near the screen. Null while it waits, or when it cannot be had. */
export function usePhotoUrl(id: string, eager = false) {
  const { photoUrl } = useWedding();
  const box = useRef<HTMLElement | null>(null);
  const [near, setNear] = useState(eager);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (near) return;
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const seen = new IntersectionObserver(
      (hits) => {
        if (hits.some((h) => h.isIntersecting)) {
          setNear(true);
          seen.disconnect();
        }
      },
      { rootMargin: "300px 0px" },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near) return;
    let gone = false;
    let made: string | null = null;
    setFailed(false);
    void photoUrl(id).then((u) => {
      if (gone) {
        if (u) URL.revokeObjectURL(u);
        return;
      }
      made = u;
      setUrl(u);
      if (!u) setFailed(true);
    });
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [near, id, photoUrl]);

  return { box, url, failed };
}

/** A photo kept with a note. `alt` says what it is for a screen reader. */
export function NotePhoto({ photo, alt, eager, className, tile }: { photo: Kept; alt: string; eager?: boolean; className?: string; tile?: boolean }) {
  const { box, url, failed } = usePhotoUrl(photo.id, eager);
  return (
    <figure
      ref={box}
      className={`wr-photo m-0 ${className ?? ""}`}
      style={{ aspectRatio: tile ? "4 / 3" : `${photo.w} / ${photo.h}`, maxHeight: tile ? undefined : "28rem", width: "100%", background: "#E4EDD6", borderRadius: 8, overflow: "hidden" }}
      data-photo={photo.id}
      data-w={photo.w}
      data-h={photo.h}
    >
      {url ? (
        <img src={url} alt={alt} width={photo.w} height={photo.h} style={{ display: "block", width: "100%", height: "100%", objectFit: tile ? "cover" : "contain" }} />
      ) : failed ? (
        <span className="wr-hint block p-3">This photo is not here to show just now.</span>
      ) : null}
    </figure>
  );
}

/** The camera button is offered where a camera is held in the hand: a touch screen. */
const handheld = () => {
  try {
    return typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
  } catch {
    return false;
  }
};

/**
 * Choose or take a photo for the note being written. `value` is the photo
 * once it is sent (or null), and `onChange` gives it up. A small preview of
 * what was chosen stays on this phone.
 */
export function PhotoPicker({ value, onChange, land }: { value: Kept | null; onChange: (p: Kept | null) => void; land?: boolean }) {
  const { addPhoto, error } = useWedding();
  const library = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState("");
  const [phone, setPhone] = useState(false);

  useEffect(() => setPhone(handheld()), []);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function take(file: File | undefined) {
    if (!file) return;
    setProblem("");
    setWorking(true);
    try {
      const small = await shrinkPicture(file, PHOTO.maxPx).catch(() => null);
      if (!small) {
        setProblem(PHOTO.notPicture);
        return;
      }
      const sent = await addPhoto(small);
      if (!sent) {
        setProblem(PHOTO.refused);
        return;
      }
      setPreview(URL.createObjectURL(small.blob));
      onChange(sent);
    } finally {
      setWorking(false);
    }
  }

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    void take(f);
  };
  const clear = () => {
    setPreview(null);
    setProblem("");
    onChange(null);
  };

  return (
    <div className="flex flex-col gap-2" data-photo-picker>
      <p className="wr-hint m-0">{land ? PHOTO.kindLand : PHOTO.kind}</p>
      {value && preview ? (
        <div className="flex items-center gap-3">
          <img src={preview} alt="The photo you chose" width={72} height={72} style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 8 }} />
          <Button variant="quiet" onClick={clear}>
            {PHOTO.remove}
          </Button>
        </div>
      ) : null}
      <div className="wr-btnrow !mt-0">
        <Button variant="outline" disabled={working} onClick={() => library.current?.click()}>
          {value ? PHOTO.change : PHOTO.library}
        </Button>
        {phone ? (
          <Button variant="outline" disabled={working} onClick={() => camera.current?.click()}>
            {PHOTO.camera}
          </Button>
        ) : null}
      </div>
      {/* the two real inputs stay out of sight; their buttons above carry the names */}
      <input ref={library} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" data-photo-library onChange={pick} />
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" data-photo-camera onChange={pick} />
      <p className="m-0 min-h-[1.4em]" role="status" aria-live="polite">
        {working ? PHOTO.sending : ""}
      </p>
      {problem ? (
        <p className="wr-error m-0" role="alert">
          {problem === PHOTO.refused && error === "full" ? PHOTO.full : problem}
        </p>
      ) : null}
    </div>
  );
}
