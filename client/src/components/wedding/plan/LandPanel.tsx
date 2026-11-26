/** @jsxRuntime automatic @jsxImportSource react */
/*
 * "Your land": the picture under the map, the property line, and the name
 * people use for their region. It is one line on a phone until you open it
 * (open the first time, while the land has no picture and no line). The tools
 * it starts, setting the scale and drawing the line, work on the map and have
 * their buttons beside it; this panel only starts them.
 */

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button, Card, Segmented } from "@/components/wedding/kit";
import { useWedding } from "@/components/wedding/store";
import { isPicture, shrinkPicture } from "@/components/wedding/picture";
import { areaWords, landArea } from "@shared/wedding/geometry";
import type { Plan } from "@shared/wedding/types";
import { DraftField } from "./fields";
import { sizeWords } from "./helpers";
import ShapePicker from "./ShapePicker";

const ACCEPT = "image/jpeg,image/png,image/webp";
const FADE_REST_MS = 500;

export interface LandPanelProps {
  plan: Plan;
  /** the land tool that is running, so its button can say so */
  running: "scale" | "boundary" | "walk" | null;
  wide: boolean;
  onStart: (tool: "scale" | "boundary" | "walk") => void;
  /** the fade while the slider is moving, so the map can show it; null when it rests */
  onFadePreview: (fade: number | null) => void;
  /** clearing the line while it is being edited */
  onCleared: () => void;
}

export default function LandPanel({ plan, running, wide, onStart, onFadePreview, onCleared }: LandPanelProps) {
  const { act, setGround } = useWedding();
  const land = plan.land;
  const image = land.image;
  const [open, setOpen] = useState(() => wide || (!land.image && !land.boundary));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [asking, setAsking] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  // the screen can widen after the first look: a wide panel is always open
  useEffect(() => {
    if (wide) setOpen(true);
  }, [wide]);

  // whatever changed the picture (this browser, or the other person), an old refusal no longer applies
  const imageId = image?.id;
  const firstImage = useRef(true);
  useEffect(() => {
    if (firstImage.current) {
      firstImage.current = false;
      return;
    }
    setProblem("");
  }, [imageId]);

  // a drawn line gives the land its own shape, so its size is said as room, not as a box
  const summary = land.boundary ? areaWords(landArea(land)) : `${sizeWords(land)}, ${areaWords(landArea(land))}`;

  const pick = async (f: File | undefined) => {
    if (file.current) file.current.value = "";
    if (!f) return;
    setProblem("");
    if (!isPicture(f)) {
      setProblem("That does not look like a picture. A JPEG, PNG or WebP file works.");
      return;
    }
    setBusy(true);
    try {
      const pic = await shrinkPicture(f);
      const ok = await setGround(pic);
      // a picture that went in settles any earlier refusal
      setProblem(ok ? "" : "I could not add that picture just now. Please try again.");
    } catch {
      setProblem("I could not open that file as a picture. A screenshot or a JPEG usually works.");
    } finally {
      setBusy(false);
    }
  };

  const picker = (label: string, outline = true) => (
    <label className={`wr-btn ${outline ? "wr-btn-outline" : "wr-btn-solid"} relative cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--wr-forest)]`}>
      {busy ? "Adding your picture" : label}
      <input ref={file} type="file" accept={ACCEPT} disabled={busy} className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => void pick(e.target.files?.[0])} />
    </label>
  );

  return (
    <Card as="section" aria-labelledby="land-head" className="flex flex-col gap-2 !p-3">
      <h2 id="land-head" className="wr-eyebrow m-0">
        Your land
      </h2>
      <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 text-left" aria-expanded={open} aria-controls="land-body" aria-labelledby="land-head land-sum" onClick={() => setOpen((v) => !v)}>
        <span id="land-sum" className="min-w-0 text-[15px] text-[var(--wr-soft)]">
          {summary}
        </span>
        <ChevronDown aria-hidden className={`h-5 w-5 flex-none transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open ? (
        <div id="land-body" className="mt-1 flex flex-col gap-4">
          {/* the shape */}
          <ShapePicker plan={plan} wide={wide} onDrawOwn={() => onStart("boundary")} />

          {/* the picture */}
          <div className="flex flex-col gap-2">
            <h3 className="wr-eyebrow m-0">A picture under the map</h3>
            {!image ? (
              <>
                <p className="m-0 text-[15px] text-[var(--wr-soft)]">
                  Draw over a real place. An aerial screenshot, a drone photo, a survey or a sketch all work. Use a picture taken from straight above if you can.
                </p>
                <div>{picker("Add a picture", false)}</div>
              </>
            ) : (
              <>
                <p className="m-0 text-[15px] text-[var(--wr-soft)]">{image.scaled ? "Your picture is in place and its scale is set." : "Your picture is in place. Its scale is a guess until you set it."}</p>
                <FadeSlider key={image.id} value={image.fade} onPreview={onFadePreview} />
                <div className="wr-btnrow">
                  <Button variant={image.scaled ? "outline" : "solid"} aria-pressed={running === "scale"} onClick={() => onStart("scale")}>
                    Set the scale
                  </Button>
                  {picker("Use a different picture")}
                </div>
                {asking ? (
                  <div className="flex flex-col gap-2">
                    <p className="m-0">Remove the picture? Your design stays as it is.</p>
                    <div className="wr-btnrow">
                      <Button
                        onClick={async () => {
                          setAsking(false);
                          await act({ step: "land.set", image: null });
                        }}
                      >
                        Yes, remove it
                      </Button>
                      <Button variant="quiet" onClick={() => setAsking(false)}>
                        Keep it
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <Button variant="quiet" onClick={() => setAsking(true)}>
                      Remove the picture
                    </Button>
                  </div>
                )}
              </>
            )}
            {problem ? (
              <p className="wr-error m-0" role="alert">
                {problem}
              </p>
            ) : null}
          </div>

          {/* the property line */}
          <div className="flex flex-col gap-2">
            <h3 className="wr-eyebrow m-0">The property line</h3>
            <p className="m-0 text-[15px] text-[var(--wr-soft)]">
              {land.boundary ? `Your land is ${areaWords(landArea(land))} inside the line.` : "Tap each corner of your land in turn, and the map will know its size."}
            </p>
            {land.boundary ? (
              <Segmented
                label="How the line is drawn"
                value={land.boundarySoft ? "soft" : "true"}
                onChange={(v) => void act({ step: "land.set", boundarySoft: v === "soft" })}
                options={[
                  { value: "soft", label: "Draw my line as a flowing curve" },
                  { value: "true", label: "Draw my line with its true corners" },
                ]}
              />
            ) : null}
            <div className="wr-btnrow">
              <Button variant={land.boundary ? "outline" : "solid"} aria-pressed={running === "boundary"} onClick={() => onStart("boundary")}>
                {land.boundary ? "Edit the line" : "Draw the property line"}
              </Button>
              {land.boundary ? (
                <Button
                  variant="quiet"
                  onClick={async () => {
                    const r = await act({ step: "land.set", boundary: null });
                    if (r) onCleared();
                  }}
                >
                  Clear the line
                </Button>
              ) : null}
            </div>
          </div>

          {/* walking it */}
          <div className="flex flex-col gap-2">
            <h3 className="wr-eyebrow m-0">Walk the land</h3>
            <p className="m-0 text-[15px] text-[var(--wr-soft)]">
              Standing on your land with your phone? Tie the map to the land at two spots, then walk and tap "here" to place a tree where you stand. I ask for your location only when you tap for it.
            </p>
            <div>
              <Button variant="outline" aria-pressed={running === "walk"} onClick={() => onStart("walk")}>
                Walk the land
              </Button>
            </div>
          </div>

          <DraftField
            label="Your bioregion or ecoregion, if you know it"
            hint="The name people use for the place you live in, such as Cascadia or the Pannonian basin."
            value={land.ecoregion ?? ""}
            maxLength={80}
            onSave={(v) => void act({ step: "land.set", ecoregion: v ? v : null })}
          />
        </div>
      ) : null}
    </Card>
  );
}

/** How strongly the picture shows. The map follows the slider; one change is sent when it rests. */
function FadeSlider({ value, onPreview }: { value: number; onPreview: (fade: number | null) => void }) {
  const { act } = useWedding();
  const [v, setV] = useState(value);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(v);
  latest.current = v;
  const sent = useRef(value);
  const typing = useRef(false);

  useEffect(() => {
    if (!typing.current) setV(value);
    sent.current = value;
  }, [value]);

  const send = async () => {
    window.clearTimeout(timer.current);
    typing.current = false;
    const fade = latest.current;
    if (Math.abs(fade - sent.current) > 0.001) {
      sent.current = fade;
      await act({ step: "land.set", image: { fade } });
    }
    onPreview(null);
  };
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      onPreview(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <div className="flex flex-col gap-1">
      <label className="wr-label" htmlFor="picture-fade">
        How strongly the picture shows
      </label>
      <input
        id="picture-fade"
        type="range"
        min={10}
        max={100}
        step={5}
        value={Math.round(v * 100)}
        className="h-11 w-full accent-[var(--wr-forest)]"
        onChange={(e) => {
          typing.current = true;
          const next = Number(e.target.value) / 100;
          setV(next);
          latest.current = next;
          onPreview(next);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => void send(), FADE_REST_MS);
        }}
        onPointerUp={() => void send()}
        onBlur={() => void send()}
      />
    </div>
  );
}
