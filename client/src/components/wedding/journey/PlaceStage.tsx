/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The "place" stage: finding the place. Four ways in (land you have, land
 * you borrow, land you are still looking for, a dream place), a small log of
 * the places you walk with what you felt in each, and "what the land tells
 * us": its size, climate and which way things lie. Those facts steer the
 * plant list, the pond and the windbreak on the next screen. When the size
 * or the top of the map changes, the gate is set again so the walk still
 * begins at a sensible edge. In a land design the same page is called "The
 * land" and speaks in the first person.
 */

import { useState } from "react";
import { Button, ButtonRow, Card, Chip, Empty, Field, Notice, Page, Segmented, Select, TextArea } from "@/components/wedding/kit";
import { COMPASS_OPTIONS } from "@/components/wedding/journey/parts";
import { useStage } from "@/components/wedding/nav";
import { useWedding } from "@/components/wedding/store";
import { LAND_COPY, STAGE_COPY } from "@shared/wedding/copy";
import { defaultGate } from "@shared/wedding/land";
import { LIMITS, type Climate, type Compass, type LandMode } from "@shared/wedding/types";

const MODES: { value: LandMode; label: string }[] = [
  { value: "have", label: "We have land" },
  { value: "borrowed", label: "Borrowed land" },
  { value: "looking", label: "Still looking" },
  { value: "dream", label: "Our dream place" },
];

const SIZES = [
  { value: "hectare", label: "One hectare", sub: "100 by 100 m. The books' ideal", w: 100, d: 100 },
  { value: "half", label: "Half a hectare", sub: "70 by 70 m", w: 70, d: 70 },
  { value: "garden", label: "A large garden", sub: "30 by 40 m", w: 30, d: 40 },
  { value: "yard", label: "A backyard", sub: "10 by 15 m", w: 10, d: 15 },
] as const;

const CLIMATES: { value: Climate; label: string; line: string }[] = [
  { value: "cold", label: "Cold", line: "Long winters and short summers, with deep frost." },
  { value: "temperate", label: "Temperate", line: "Four seasons, a frost in winter and warm summers." },
  { value: "mediterranean", label: "Mediterranean", line: "Hot dry summers and mild, wet winters." },
  { value: "subtropical", label: "Subtropical", line: "Hot, humid summers and winters with little or no frost." },
  { value: "tropical", label: "Tropical", line: "Warm all year, with a wet season and a dry one." },
  { value: "arid", label: "Dry", line: "Little rain, hot days and cool nights." },
];

const NOT_SURE = { value: "", label: "Not sure" };
const ZONES = [NOT_SURE, ...Array.from({ length: 13 }, (_, i) => ({ value: String(i + 1), label: `Zone ${i + 1}` }))];

export default function PlaceStage() {
  const { view, act } = useWedding();
  const { href } = useStage();
  const isLand = view.plan.kind === "land";
  const copy = isLand ? LAND_COPY.place : STAGE_COPY.place;
  const land = view.plan.land;
  const hasDesign = view.plan.items.length > 0;

  const preset = SIZES.find((s) => s.w === land.widthM && s.d === land.depthM)?.value;
  const [ownOpen, setOwnOpen] = useState(false);
  const own = ownOpen || !preset;
  const [w, setW] = useState(String(land.widthM));
  const [d, setD] = useState(String(land.depthM));
  const [sizeError, setSizeError] = useState("");
  const [pending, setPending] = useState<{ w: number; d: number } | null>(null);
  const [newName, setNewName] = useState("");
  const [fresh, setFresh] = useState(0);

  const setSize = async (nw: number, nd: number) => {
    const next = { ...land, widthM: nw, depthM: nd };
    await act({ step: "land.set", widthM: nw, depthM: nd, gate: defaultGate(next) });
    setPending(null);
  };
  // shrinking land that already has a design moves plants inward, so ask first
  const askSize = (nw: number, nd: number) => {
    if (nw === land.widthM && nd === land.depthM) return;
    if (hasDesign && (nw < land.widthM || nd < land.depthM)) setPending({ w: nw, d: nd });
    else void setSize(nw, nd);
  };

  const applyOwn = () => {
    const nw = Number(w);
    const nd = Number(d);
    if (![nw, nd].every((n) => Number.isFinite(n) && n >= LIMITS.landMinM && n <= LIMITS.landMaxM)) {
      setSizeError(`Each side should be between ${LIMITS.landMinM} and ${LIMITS.landMaxM} meters.`);
      return;
    }
    setSizeError("");
    askSize(nw, nd);
  };

  const climate = CLIMATES.find((c) => c.value === land.climate);
  const dir = (v: string): Compass | null => (v ? (v as Compass) : null);

  return (
    <Page title={copy.title} lead={copy.lead} hand={copy.hand}>
      <Card className="mt-2">
        <Segmented
          label="Where are you with the land?"
          options={isLand ? MODES.map((m) => ({ ...m, label: LAND_COPY.modes[m.value] })) : MODES} value={land.mode}
          onChange={(mode) => void act({ step: "land.set", mode })}
        />
        {land.mode === "looking" || land.mode === "dream" ? (
          <p className="wr-hint mt-2">
            {isLand
              ? LAND_COPY.dreamHint
              : "The whole rite works on a place you are still dreaming of. Design it now as if you were standing on it, and carry the design to the land when you find it."}
          </p>
        ) : null}
      </Card>

      <section aria-labelledby="place-log" className="mt-8">
        <h2 id="place-log" className="m-0 text-[1.4rem] font-medium">
          {isLand ? LAND_COPY.walked : "The places we have walked"}
        </h2>
        <p className="wr-hand">{isLand ? LAND_COPY.walkedHand : "give the land a chance to call you both"}</p>
        {land.places.length === 0 ? (
          <Empty>{isLand ? LAND_COPY.noPlaces : "No places yet. Add the first one you walk, and write what you felt there."}</Empty>
        ) : (
          <ul className="m-0 list-none space-y-4 p-0">
            {land.places.map((p) => (
              <li key={p.id}>
                <Card tone={p.chosen ? "selected" : "plain"} as="div">
                  <div className="flex flex-wrap items-center gap-2">
                    {p.chosen ? <Chip tone="forest">The place</Chip> : null}
                  </div>
                  <Field
                    key={`n-${p.id}-${p.name}`}
                    label="Name"
                    defaultValue={p.name}
                    maxLength={LIMITS.name}
                    onBlur={(e) => {
                      const v = e.currentTarget.value.trim();
                      if (v && v !== p.name) void act({ step: "place.update", id: p.id, name: v });
                    }}
                  />
                  <TextArea
                    key={`t-${p.id}-${p.note ?? ""}`}
                    label={isLand ? "What I know about it" : "What we know about it"}
                    defaultValue={p.note ?? ""}
                    maxLength={LIMITS.note}
                    rows={2}
                    onBlur={(e) => {
                      const v = e.currentTarget.value.trim();
                      if (v !== (p.note ?? "")) void act({ step: "place.update", id: p.id, note: v });
                    }}
                  />
                  <TextArea
                    key={`f-${p.id}-${p.felt ?? ""}`}
                    label={isLand ? LAND_COPY.felt : "What we felt there"}
                    className="[&_textarea]:!text-[1.45rem] [&_textarea]:!leading-tight [&_textarea]:![font-family:var(--wr-hand)] [&_textarea]:!text-[var(--wr-river-deep)]"
                    defaultValue={p.felt ?? ""}
                    maxLength={LIMITS.note}
                    rows={2}
                    onBlur={(e) => {
                      const v = e.currentTarget.value.trim();
                      if (v !== (p.felt ?? "")) void act({ step: "place.update", id: p.id, felt: v });
                    }}
                  />
                  <ButtonRow className="mt-3">
                    {p.chosen ? (
                      <Button variant="outline" onClick={() => void act({ step: "place.choose", id: null })}>
                        Not this one after all
                      </Button>
                    ) : (
                      <Button onClick={() => void act({ step: "place.choose", id: p.id })}>This is the place</Button>
                    )}
                    <Button variant="quiet" onClick={() => void act({ step: "place.remove", id: p.id })}>
                      Remove {p.name}
                    </Button>
                  </ButtonRow>
                </Card>
              </li>
            ))}
          </ul>
        )}

        <form
          className="mt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const name = newName.trim();
            if (!name) return;
            const r = await act({ step: "place.add", name });
            if (r) {
              setNewName("");
              setFresh((n) => n + 1);
            }
          }}
        >
          <Field key={fresh} label="Add a place" hint="The south meadow, a grandmother's back field, a hill you dream of." value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={LIMITS.name} />
          <ButtonRow className="mt-2">
            <Button type="submit" variant="outline" disabled={!newName.trim()}>
              Add this place
            </Button>
          </ButtonRow>
        </form>
      </section>

      <section aria-labelledby="land-tells" className="mt-10">
        <h2 id="land-tells" className="m-0 text-[1.4rem] font-medium">
          {isLand ? "What the land tells me" : "What the land tells us"}
        </h2>
        <p className="wr-hint mt-1">These facts steer the plant list, the pond and the windbreak. You can change them any time.</p>

        <Card className="mt-3">
          <Segmented
            label="Size"
            options={[
              ...SIZES.map((s) => ({ value: s.value as string, label: s.label, sub: s.sub })),
              { value: "own", label: "Our own size", sub: `${land.widthM} by ${land.depthM} m` },
            ]}
            value={own ? "own" : preset}
            onChange={(v) => {
              if (v === "own") {
                setOwnOpen(true);
                setW(String(land.widthM));
                setD(String(land.depthM));
                return;
              }
              setOwnOpen(false);
              setPending(null);
              const s = SIZES.find((x) => x.value === v)!;
              askSize(s.w, s.d);
            }}
          />
          {own ? (
            <div className="mt-2">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Width in meters" type="number" inputMode="decimal" min={LIMITS.landMinM} max={LIMITS.landMaxM} value={w} onChange={(e) => setW(e.target.value)} />
                <Field label="Depth in meters" type="number" inputMode="decimal" min={LIMITS.landMinM} max={LIMITS.landMaxM} value={d} onChange={(e) => setD(e.target.value)} />
              </div>
              {sizeError ? (
                <p className="wr-error mt-2" role="alert">
                  {sizeError}
                </p>
              ) : null}
              <ButtonRow className="mt-3">
                <Button variant="outline" onClick={applyOwn}>
                  Use this size
                </Button>
              </ButtonRow>
            </div>
          ) : null}
          {pending ? (
            <Notice tone="ask" title="Smaller land">
              <p className="m-0">
                You already have a design. On {pending.w} by {pending.d} meters, plants that fall outside move inward to stay on the land. Nothing is lost, but some may now stand close together.
              </p>
              <ButtonRow className="mt-2">
                <Button onClick={() => void setSize(pending.w, pending.d)}>Make it smaller</Button>
                <Button variant="quiet" onClick={() => setPending(null)}>
                  Keep it as it is
                </Button>
              </ButtonRow>
            </Notice>
          ) : null}
        </Card>

        <Card className="mt-4">
          <Segmented
            label="Which half of the world"
            options={[
              { value: "N", label: "Northern" },
              { value: "S", label: "Southern" },
            ]}
            value={land.hemisphere}
            onChange={(hemisphere) => void act({ step: "land.set", hemisphere })}
          />
          <Select
            label="Climate"
            hint={climate?.line}
            value={land.climate}
            onChange={(e) => void act({ step: "land.set", climate: e.target.value as Climate })}
            options={CLIMATES.map((c) => ({ value: c.value, label: c.label }))}
          />
          <Select
            label="Hardiness zone, if you know it"
            value={land.zone ? String(land.zone) : ""}
            onChange={(e) => void act({ step: "land.set", zone: e.target.value ? Number(e.target.value) : null })}
            options={ZONES}
          />
        </Card>

        <Card className="mt-4">
          <Select
            label="Which way is up on your map"
            hint="Pick the compass direction you want at the top of the page. North is usual."
            value={land.upIs}
            onChange={(e) => {
              const upIs = e.target.value as Compass;
              void act({ step: "land.set", upIs, gate: defaultGate({ ...land, upIs }) });
            }}
            options={COMPASS_OPTIONS}
          />
          <Select
            label="The slope faces"
            value={land.slopeFaces ?? ""}
            onChange={(e) => void act({ step: "land.set", slopeFaces: dir(e.target.value) })}
            options={[NOT_SURE, ...COMPASS_OPTIONS]}
          />
          <Select
            label="Water runs toward"
            value={land.waterRunsTo ?? ""}
            onChange={(e) => void act({ step: "land.set", waterRunsTo: dir(e.target.value) })}
            options={[NOT_SURE, ...COMPASS_OPTIONS]}
          />
          <Select
            label="The wind comes from"
            value={land.windFrom ?? ""}
            onChange={(e) => void act({ step: "land.set", windFrom: dir(e.target.value) })}
            options={[NOT_SURE, ...COMPASS_OPTIONS]}
          />
        </Card>
      </section>

      <ButtonRow className="mt-8">
        <Button href={href("design")} size="large">
          On to the design
        </Button>
      </ButtonRow>
    </Page>
  );
}
