/** @jsxRuntime automatic @jsxImportSource react */
/*
 * Walk the land: for people standing on their land with a phone. The map has
 * to be tied to the earth once (two spots you can find on both), and then a
 * dot shows where you stand and "Put it here" places what you chose from the
 * palette at the dot. The sums are in shared/wedding/walk.ts.
 *
 * Where you are is read from the browser's location only after you tap for
 * it, is held in memory while the tool is open, and is dropped when it
 * closes. It is never stored or sent. The one thing kept is the fit between
 * the map and the land, in this browser, for this design: a convenience for
 * this phone. When the people designing it choose "Let people see their own
 * dot on the map" (Share locations), the fit is also kept with the design,
 * and a phone that has none of its own uses that one.
 * The dot carries a soft ring for how sure the phone is and, where the
 * browser says which way the phone faces, a small pointer (lane LOC).
 */

import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Notice } from "@/components/wedding/kit";
import { MapViewContext, zoomStep } from "@/components/wedding/map/view";
import { PHONE_LINE, accuracyOnMap, accuracyWords, fitFromPairs, fitKey, fitOfLand, headingOnMap, parseFit, placeAtReading, toMap, tooCoarse, type Fit, type Pair, type Reading } from "@shared/wedding/walk";
import type { Compass, Land, Point } from "@shared/wedding/types";
import { Dot } from "@/components/wedding/map/where";
import { askCompass, useHeading } from "@/components/wedding/day/geo";
import { withThe } from "./helpers";

/* ---------------- keeping the fit on this phone ---------------- */

export function readFit(planId: string): Fit | null {
  try {
    return parseFit(window.localStorage.getItem(fitKey(planId)));
  } catch {
    return null;
  }
}
export function writeFit(planId: string, fit: Fit | null): boolean {
  try {
    if (fit) window.localStorage.setItem(fitKey(planId), JSON.stringify(fit));
    else window.localStorage.removeItem(fitKey(planId));
    return true;
  } catch {
    return false;
  }
}

/* ---------------- the browser's location ---------------- */

export type LocStatus = "off" | "asking" | "on" | "denied" | "unavailable" | "error";

const OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 };

const toReading = (p: GeolocationPosition): Reading => ({ lat: p.coords.latitude, lon: p.coords.longitude, accuracyM: p.coords.accuracy });

/** One words line for a refusal or a failure. */
export function locWords(s: LocStatus): string {
  if (s === "denied") return "Your phone said no to location for this page. You can allow it in the browser's site settings, then try again. Or tap the picture instead.";
  if (s === "unavailable") return "This browser cannot tell me where you are. Tapping the picture works everywhere.";
  if (s === "error") return "I could not get a reading just now. Try again in the open, away from walls and trees.";
  return "";
}

export interface TieState {
  /** the spots already tied */
  pairs: Pair[];
  /** a reading taken, waiting for its spot to be tapped on the map */
  waiting: Reading | null;
}

export interface WalkApi {
  fit: Fit | null;
  status: LocStatus;
  reading: Reading | null;
  tie: TieState | null;
  message: string;
  start: () => void;
  stop: () => void;
  startTie: () => void;
  cancelTie: () => void;
  standHere: () => void;
  /** a tap on the map: true when the walk tool used it */
  onTap: (p: Point) => boolean;
  forget: () => void;
  /** one reading, from the running watch or a single asking. Null when there is none. */
  readOnce: () => Promise<Reading | null>;
  overlay: ReactNode;
}

/**
 * The walk tool's state. Nothing is asked of the browser until `start` or
 * `readOnce` is called by a tap, and the watch ends with `stop` or when the
 * screen goes away.
 */
export function useWalk(planId: string, land: Pick<Land, "widthM" | "depthM"> & { fit?: Land["fit"]; upIs?: Compass }): WalkApi {
  const [fit, setFit] = useState<Fit | null>(null);
  const [status, setStatus] = useState<LocStatus>("off");
  const [reading, setReading] = useState<Reading | null>(null);
  const [tie, setTie] = useState<TieState | null>(null);
  const [message, setMessage] = useState("");
  const watch = useRef<number | null>(null);
  const latest = useRef<Reading | null>(null);
  const tieRef = useRef<TieState | null>(null);
  tieRef.current = tie;

  // this phone's own fit first; else the one the design keeps, when its people chose to keep it
  const keptKey = land.fit ? `${land.fit.lat0},${land.fit.lon0},${land.fit.mx},${land.fit.my},${land.fit.k},${land.fit.theta}` : "";
  useEffect(() => {
    setFit(readFit(planId) ?? fitOfLand(land.fit));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId, keptKey]);

  const stop = useCallback(() => {
    if (watch.current !== null && typeof navigator !== "undefined" && navigator.geolocation) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    latest.current = null;
    setReading(null);
    setTie((t) => (t ? { ...t, waiting: null } : t));
    setStatus("off");
  }, []);
  useEffect(() => () => stop(), [stop]);

  const fail = (code: number) => setStatus(code === 1 ? "denied" : "error");

  const start = useCallback(() => {
    if (watch.current !== null) return;
    // some phones ask before they share the compass, and only from a tap
    void askCompass();
    if (typeof navigator === "undefined" || !navigator.geolocation) return setStatus("unavailable");
    setStatus("asking");
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        const r = toReading(p);
        latest.current = r;
        setReading(r);
        setStatus("on");
      },
      (e) => {
        if (e.code === 1 && watch.current !== null) {
          navigator.geolocation.clearWatch(watch.current);
          watch.current = null;
        }
        fail(e.code);
      },
      OPTIONS,
    );
  }, []);

  const readOnce = useCallback(
    (): Promise<Reading | null> =>
      new Promise((resolve) => {
        if (latest.current) return resolve(latest.current);
        if (typeof navigator === "undefined" || !navigator.geolocation) {
          setStatus("unavailable");
          return resolve(null);
        }
        navigator.geolocation.getCurrentPosition(
          (p) => resolve(toReading(p)),
          (e) => {
            fail(e.code);
            resolve(null);
          },
          OPTIONS,
        );
      }),
    [],
  );

  const startTie = useCallback(() => {
    setTie({ pairs: [], waiting: null });
    setMessage("");
  }, []);
  const cancelTie = useCallback(() => {
    setTie(null);
    setMessage("");
  }, []);

  const standHere = useCallback(() => {
    const r = latest.current;
    if (!r) return setMessage("I do not have a reading yet. Give it a moment, outside, and try again.");
    setTie((t) => (t ? { ...t, waiting: r } : t));
    setMessage("Now tap that same spot on the map.");
  }, []);

  const onTap = useCallback(
    (p: Point): boolean => {
      const t = tieRef.current;
      if (!t) return false;
      if (!t.waiting) {
        setMessage("First tap I am standing here, then tap that spot on the map.");
        return true;
      }
      const pairs = [...t.pairs, { reading: t.waiting, map: p }];
      if (pairs.length < 2) {
        setTie({ pairs, waiting: null });
        setMessage("The first spot is tied. Walk to a second spot, at least 20 meters away, that you can also find on the map.");
        return true;
      }
      const res = fitFromPairs(pairs[0], pairs[1]);
      if (!res.ok) {
        // too close or the same place on the map: keep the first spot and take another. A scale that does not fit starts over.
        setTie(res.reason === "bad-scale" || res.reason === "bad-reading" ? { pairs: [], waiting: null } : { pairs: [pairs[0]], waiting: null });
        setMessage(res.message);
        return true;
      }
      writeFit(planId, res.fit);
      setFit(res.fit);
      setTie(null);
      setMessage(`The map is tied to the land. ${res.worstAccuracyM !== null && res.worstAccuracyM > 15 ? "Your readings were rough, so the dot may sit a little off. You can tie it again in a clearer spot." : "You can walk now."}`);
      return true;
    },
    [planId],
  );

  const forget = useCallback(() => {
    writeFit(planId, null);
    setFit(fitOfLand(land.fit));
    setTie(null);
    setMessage("I forgot how the map lines up with the land on this phone.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId, keptKey]);

  const heading = useHeading(status === "on");
  const marks = tie ? tie.pairs.map((p) => p.map) : [];
  const facing = heading !== null ? headingOnMap(heading, land.upIs ?? "N") : null;
  const overlay = <WalkOverlay fit={fit} reading={reading} marks={marks} landW={land.widthM} facing={facing} />;

  return { fit, status, reading, tie, message, start, stop, startTie, cancelTie, standHere, onTap, forget, readOnce, overlay };
}

/* ---------------- what the map shows ---------------- */

/** The dot where you stand, its ring for the reading's accuracy, and the spots already tied. */
function WalkOverlay({ fit, reading, marks, landW, facing }: { fit: Fit | null; reading: Reading | null; marks: Point[]; landW: number; facing: number | null }) {
  const { zoom } = useContext(MapViewContext);
  const unit = (landW * 0.022) / zoomStep(zoom);
  const dot = fit && reading ? toMap(fit, reading) : null;
  const ring = fit && reading && typeof reading.accuracyM === "number" ? accuracyOnMap(fit, reading.accuracyM) : 0;
  return (
    <g pointerEvents="none">
      {marks.map((m, i) => (
        <g key={i}>
          <circle cx={m.x} cy={m.y} r={unit * 0.9} fill="#FFF4C9" stroke="#1F4A4A" strokeWidth={unit * 0.2} />
          <text x={m.x} y={m.y + unit * 0.4} textAnchor="middle" fontSize={unit * 1.2} fontWeight={700} fill="#1F4A4A">
            {i + 1}
          </text>
        </g>
      ))}
      {dot ? <Dot at={dot} ring={ring} facing={facing} unit={unit * 0.7} /> : null}
    </g>
  );
}

/* ---------------- the buttons under the map ---------------- */

export interface WalkControlsProps {
  walk: WalkApi;
  land: Pick<Land, "widthM" | "depthM">;
  /** what "Put it here" would place, in words, or null when nothing is chosen from the palette */
  chosen: string | null;
  onPut: () => void;
  onDone: () => void;
}

export function WalkControls({ walk, land, chosen, onPut, onDone }: WalkControlsProps) {
  const { fit, status, reading, tie, message } = walk;
  const live = status === "on";
  const refusal = locWords(status);
  const acc = reading?.accuracyM;
  const coarse = live && tooCoarse(acc, land);

  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 font-semibold">Walk the land</p>

      {status === "off" || status === "denied" || status === "unavailable" || status === "error" ? (
        <>
          <p className="m-0 text-[15px] text-[var(--wr-soft)]">
            I ask where you are only to show you as a dot on this map. It stays in this page while this tool is open, and I never save it or send it anywhere.
          </p>
          {refusal ? (
            <p className="wr-error m-0" role="alert">
              {refusal}
            </p>
          ) : null}
          <div className="wr-btnrow">
            <Button onClick={walk.start}>Use my location</Button>
            <Button variant="quiet" onClick={onDone}>
              Close
            </Button>
          </div>
        </>
      ) : null}

      {status === "asking" ? <p className="m-0 text-[15px] text-[var(--wr-soft)]">Waiting for your phone to find you. This can take a few seconds outside.</p> : null}

      {live ? (
        <>
          <p className="m-0 text-[15px] text-[var(--wr-river-deep)]">
            {accuracyWords(acc)}.
          </p>
          <p className="m-0 text-[13px] text-[var(--wr-soft)]">{PHONE_LINE}</p>
          {coarse ? (
            <Notice tone="care" title={false}>
              Your phone is only sure of where you are to within about {Math.round(acc ?? 0)} meters, and that is a big part of this land. Tapping the picture will be more exact here.
            </Notice>
          ) : null}
        </>
      ) : null}

      {live && !fit && !tie ? (
        <>
          <p className="m-0 text-[15px]">The map does not know where it is on the earth yet. Tie it to the land once: stand at a spot you can also find on the map, like a corner of the property line or the gate.</p>
          <div className="wr-btnrow">
            <Button onClick={walk.startTie}>Tie the map to the land</Button>
            <Button variant="quiet" onClick={onDone}>
              Close
            </Button>
          </div>
        </>
      ) : null}

      {live && tie ? (
        <>
          <p className="m-0 text-[15px]">
            Spot {Math.min(2, tie.pairs.length + 1)} of 2.{" "}
            {tie.waiting ? "Tap that same spot on the map." : tie.pairs.length ? "Stand at a second spot, at least 20 meters from the first, then tap I am standing here." : "Stand at a spot you can find on the map, then tap I am standing here."}
          </p>
          <div className="wr-btnrow">
            <Button onClick={walk.standHere} disabled={!!tie.waiting}>
              I am standing here
            </Button>
            <Button variant="quiet" onClick={walk.cancelTie}>
              Cancel
            </Button>
          </div>
          <p className="m-0 text-[13px] text-[var(--wr-soft)]">I keep how the map lines up with the land on this phone, for this design. It goes into the design only if you choose to let people see their own dot, in Share locations.</p>
        </>
      ) : null}

      {live && fit && !tie ? (
        <>
          <p className="m-0 text-[15px]">{chosen ? `Ready to place ${withThe(chosen)}. Stand in its spot and tap Put it here.` : "Choose a plant or a place from the palette, then stand in its spot and tap Put it here."}</p>
          <div className="wr-btnrow">
            <Button onClick={onPut} disabled={!chosen}>
              Put it here
            </Button>
            <Button variant="quiet" onClick={walk.startTie}>
              Tie the map again
            </Button>
            <Button variant="quiet" onClick={onDone}>
              Done walking
            </Button>
          </div>
        </>
      ) : null}

      {message ? (
        <p className="m-0 text-[15px] text-[var(--wr-river-deep)]" role="status" aria-live="polite">
          {message}
        </p>
      ) : null}
    </div>
  );
}

/** Whether "Put it here" has somewhere to put it: the reading, tied and on the land. */
export function whereToPut(walk: Pick<WalkApi, "fit" | "reading">, land: Pick<Land, "widthM" | "depthM">) {
  if (!walk.fit || !walk.reading) return { ok: false as const, message: "I do not have a reading yet." };
  return placeAtReading(walk.fit, walk.reading, land);
}
