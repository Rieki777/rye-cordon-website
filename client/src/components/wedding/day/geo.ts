/*
 * lane LOC. Where I am, on this phone only: the browser's location, asked
 * for only while a person has "Show where I am" switched on, and the way the
 * phone faces when the browser says. Readings live in this page's memory and
 * are dropped when the switch goes off or the page closes. No request ever
 * carries them. No em dashes.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Reading } from "@shared/wedding/walk";

export type HereStatus = "off" | "asking" | "on" | "denied" | "unavailable" | "error";

const OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 };

/** One plain line for a refusal or a failure, or "" when there is none. */
export function hereWords(s: HereStatus): string {
  if (s === "denied") return "Your phone said no to location for this page. You can allow it in the browser's site settings and switch this on again. The numbered stakes and the walk from the gate still show the way.";
  if (s === "unavailable") return "This browser cannot tell where you are. The numbered stakes and the walk from the gate still show the way.";
  if (s === "error") return "I could not get a reading just now. Try again in the open, away from walls and trees.";
  if (s === "asking") return "Waiting for your phone to find you. This can take a few seconds outside.";
  return "";
}

type OrientationEventish = Event & { alpha?: number | null; absolute?: boolean; webkitCompassHeading?: number };
type PermissionAsker = { requestPermission?: () => Promise<"granted" | "denied"> };

/**
 * Some phones (iPhones) ask before they share the compass. That question may
 * only be asked from a tap, so the switch calls this as it turns on. Quiet
 * when the phone does not ask.
 */
export async function askCompass(): Promise<void> {
  try {
    const D = (typeof window !== "undefined" ? (window as unknown as { DeviceOrientationEvent?: PermissionAsker }).DeviceOrientationEvent : undefined) as PermissionAsker | undefined;
    if (D && typeof D.requestPermission === "function") await D.requestPermission();
  } catch {
    /* a no is fine: the page says the way by compass instead */
  }
}

/** The way the phone faces, in degrees from north, while `on`; null when the phone does not say. */
export function useHeading(on: boolean): number | null {
  const [heading, setHeading] = useState<number | null>(null);
  useEffect(() => {
    if (!on || typeof window === "undefined") {
      setHeading(null);
      return;
    }
    let last = 0;
    const read = (e: OrientationEventish) => {
      let h: number | null = null;
      if (typeof e.webkitCompassHeading === "number" && Number.isFinite(e.webkitCompassHeading)) h = e.webkitCompassHeading;
      else if (e.absolute && typeof e.alpha === "number" && Number.isFinite(e.alpha)) h = (360 - e.alpha) % 360;
      if (h === null) return;
      const now = Date.now();
      // a few times a second is plenty for a person walking
      if (now - last < 250) return;
      last = now;
      setHeading(Math.round(h));
    };
    window.addEventListener("deviceorientationabsolute", read as EventListener);
    window.addEventListener("deviceorientation", read as EventListener);
    return () => {
      window.removeEventListener("deviceorientationabsolute", read as EventListener);
      window.removeEventListener("deviceorientation", read as EventListener);
    };
  }, [on]);
  return heading;
}

/**
 * The phone's location while `on`. Asked for only when `on` turns true, and
 * the watch is cleared the moment it turns false or the screen goes away.
 * Also gives the heading the location itself carries while walking.
 */
export function useHere(on: boolean): { status: HereStatus; reading: Reading | null; moving: number | null } {
  const [status, setStatus] = useState<HereStatus>("off");
  const [reading, setReading] = useState<Reading | null>(null);
  const [moving, setMoving] = useState<number | null>(null);
  const watch = useRef<number | null>(null);
  const clear = useCallback(() => {
    if (watch.current !== null && typeof navigator !== "undefined" && navigator.geolocation) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  }, []);
  useEffect(() => {
    if (!on) {
      clear();
      setReading(null);
      setMoving(null);
      setStatus("off");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("unavailable");
      return;
    }
    setStatus("asking");
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        setReading({ lat: p.coords.latitude, lon: p.coords.longitude, accuracyM: p.coords.accuracy });
        const h = p.coords.heading;
        setMoving(typeof h === "number" && Number.isFinite(h) && (p.coords.speed ?? 0) > 0.4 ? h : null);
        setStatus("on");
      },
      (e) => {
        if (e.code === 1) clear();
        setStatus(e.code === 1 ? "denied" : "error");
      },
      OPTIONS,
    );
    return clear;
  }, [on, clear]);
  return { status, reading, moving };
}
