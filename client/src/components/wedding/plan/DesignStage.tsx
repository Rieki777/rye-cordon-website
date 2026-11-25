/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The design: the master plan canvas where a couple draws their land
 * together. A palette on the left, the map in the middle with the season and
 * the years under it, and on the right the selected item, the quiet notes
 * from the land and the conversation. On a phone the map comes first, then
 * the two controls, and the item's details rise in a sheet. The same plan is
 * also a list, so everything the map can do can be done without tapping land.
 *
 * Every change is one small step through `act`, so two people can work at
 * once without overwriting each other. Nothing here calls fetch.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Notice, Page, Segmented, Sheet } from "@/components/wedding/kit";
import { TROUBLE, usePace, useWedding } from "@/components/wedding/store";
import { STAGE_COPY } from "@shared/wedding/copy";
import { booksLayout, landNotes, plantCounts, plantsFor } from "@shared/wedding/land";
import type { ItemRole, Land, Note, Point, Season, Years } from "@shared/wedding/types";
import EditorMap, { type Tool } from "./EditorMap";
import ItemPanel from "./ItemPanel";
import ListView from "./ListView";
import { LandNotes, NoteComposer, Talking } from "./Notes";
import Palette from "./Palette";
import {
  areaItem,
  childItem,
  choiceName,
  giftItem,
  isPlantChoice,
  onLand as clampPoint,
  paletteFor,
  placeItem,
  rowItem,
  singleItem,
  whoIsHere,
  type Choice,
} from "./helpers";
import { useMedia, useNow } from "./hooks";

const SEASONS: { value: Season; label: string }[] = [
  { value: "spring", label: "Spring" },
  { value: "summer", label: "Summer" },
  { value: "autumn", label: "Autumn" },
  { value: "winter", label: "Winter" },
];
const YEARS: { value: string; label: string; ariaLabel: string }[] = [
  { value: "0", label: "Day one", ariaLabel: "Day one" },
  { value: "5", label: "5", ariaLabel: "5 years" },
  { value: "20", label: "20", ariaLabel: "20 years" },
  { value: "50", label: "50", ariaLabel: "50 years" },
  { value: "150", label: "150", ariaLabel: "150 years" },
];
const TOOLS: { value: Tool; label: string }[] = [
  { value: "select", label: "Select" },
  { value: "place", label: "Place" },
  { value: "row", label: "A row" },
  { value: "area", label: "An area" },
  { value: "child", label: "A child's tree" },
  { value: "talk", label: "Talk about this" },
];

const CLIMATE_WORD: Record<Land["climate"], string> = { cold: "cold north", temperate: "temperate", mediterranean: "Mediterranean", subtropical: "subtropical", tropical: "tropical", arid: "dry" };

function landSummary(land: Land): string {
  const size = land.widthM === 100 && land.depthM === 100 ? "one hectare" : `${land.widthM} by ${land.depthM} meters`;
  return `${size}, ${CLIMATE_WORD[land.climate]}${land.zone ? `, zone ${land.zone}` : ""}`;
}

/** A tiny flag kept in this browser: this wedding chose bare land. */
const bareKey = (id: string) => `wr-bare-${id}`;
function readBare(id: string): boolean {
  try {
    return window.localStorage.getItem(bareKey(id)) === "1";
  } catch {
    return false;
  }
}
function writeBare(id: string, on: boolean) {
  try {
    if (on) window.localStorage.setItem(bareKey(id), "1");
    else window.localStorage.removeItem(bareKey(id));
  } catch {
    /* private browsing: the choice just is not remembered */
  }
}

/* ---------------- the line that says who is working beside you ---------------- */

function Here() {
  const { view } = useWedding();
  const now = useNow(5000);
  const line = view.seat ? whoIsHere(view.plan, view.seat, now) : null;
  return (
    <p className="m-0 min-h-6 text-sm text-[var(--wr-river-deep)]" role="status" aria-live="polite">
      {line}
    </p>
  );
}

/* ---------------- starting ---------------- */

function Starting({ onBare }: { onBare: () => void }) {
  const { view, act } = useWedding();
  const c = STAGE_COPY.design;
  return (
    <Page title={c.title} lead={c.lead} hand={c.hand}>
      <div className="grid gap-4 md:grid-cols-2">
        <Card as="section" aria-labelledby="start-books" className="flex flex-col gap-3">
          <h2 id="start-books" className="m-0 text-xl font-medium">
            Start from the layout in the books
          </h2>
          <p className="m-0 text-[var(--wr-soft)]">A living fence around the edge, forest across most of it, a pond, the house and garden, the family tree at the heart and the wedding mound. Scaled to your land. Move anything.</p>
          <div>
            <Button size="large" onClick={() => void act({ step: "item.addMany", items: booksLayout(view.plan.land) })}>
              Start from the layout in the books
            </Button>
          </div>
        </Card>
        <Card as="section" aria-labelledby="start-bare" className="flex flex-col gap-3">
          <h2 id="start-bare" className="m-0 text-xl font-medium">
            Start with bare land
          </h2>
          <p className="m-0 text-[var(--wr-soft)]">An empty map. Place each tree, row and place yourselves.</p>
          <div>
            <Button size="large" variant="outline" onClick={onBare}>
              Start with bare land
            </Button>
          </div>
        </Card>
      </div>
    </Page>
  );
}

/* ---------------- the stage ---------------- */

export default function DesignStage() {
  const { view, act, error, clearError } = useWedding();
  usePace(4000);
  const plan = view.plan;
  const seat = view.seat ?? "a";
  const wide = useMedia("(min-width: 1024px)", true);

  const [bare, setBare] = useState(false);
  useEffect(() => setBare(readBare(plan.id)), [plan.id]);

  const [mode, setMode] = useState<"map" | "list">("map");
  const [tool, setTool] = useState<Tool>("select");
  const [choice, setChoice] = useState<Choice | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [season, setSeason] = useState<Season>("spring");
  const [years, setYears] = useState<Years>(20);
  const [rowStart, setRowStart] = useState<Point | null>(null);
  const [childName, setChildName] = useState("");
  const [draft, setDraft] = useState<{ at: Point; itemId?: string } | null>(null);
  const [details, setDetails] = useState(false);
  const [asking, setAsking] = useState(false);
  const [refusedReset, setRefusedReset] = useState(false);
  const [said, setSaid] = useState("");
  const mapTop = useRef<HTMLDivElement>(null);

  const began = plan.items.length > 0 || bare;
  const selected = selectedId ? plan.items.find((i) => i.id === selectedId) : undefined;

  const groups = useMemo(() => paletteFor(plan.land), [plan.land]);
  const notes = useMemo(() => landNotes(plan), [plan]);
  const counts = useMemo(() => plantCounts(plan), [plan]);
  const pins = useMemo(
    () => [
      ...plan.notes.filter((n) => !n.agreedAt).map((n) => ({ id: `note-${n.id}`, at: n.at, kind: "note" as const, label: n.text })),
      ...plan.elders.suggestions.filter((s) => !s.decided).map((s) => ({ id: `elder-${s.id}`, at: s.at, kind: "suggestion" as const, label: s.name })),
    ],
    [plan.notes, plan.elders.suggestions],
  );
  const taken = useMemo(() => {
    const t: Record<string, number> = {};
    for (const c of view.circle.claims) if (!c.pending) t[c.itemId] = (t[c.itemId] ?? 0) + c.qty;
    return t;
  }, [view.circle.claims]);

  // the freshest values, so the map's handlers can stay the same function between renders
  const live = useRef({ tool, choice, plan, rowStart, childName, act });
  live.current = { tool, choice, plan, rowStart, childName, act };

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
  }, []);

  const addItem = useCallback(async (item: ReturnType<typeof singleItem>) => {
    if (!item) return null;
    const r = await live.current.act({ step: "item.add", item });
    if (r?.id) setSelectedId(r.id);
    return r;
  }, []);

  const onMapLand = useCallback(
    async (raw: Point) => {
      const { tool: t, choice: c, plan: p, rowStart: rs, childName: cn } = live.current;
      const at = clampPoint(raw, p.land);
      if (t === "select") return setSelectedId(null);
      if (t === "talk") return setDraft({ at });
      if (!c) return setSaid("Choose something from the palette first.");
      if (t === "place") {
        if (c.kind === "gift") return;
        const item = c.kind === "place" ? placeItem(c.role, at, p) : singleItem(c, at, p);
        const r = await addItem(item);
        if (r) setSaid(`Placed ${item?.label ?? "it"}. Its details are beside the map.`);
        return;
      }
      if (!isPlantChoice(c)) return setSaid("Rows and areas are for plants. Choose a plant first.");
      if (t === "row") {
        if (!rs) {
          setRowStart(at);
          return setSaid("Now tap where the row ends.");
        }
        const r = await addItem(rowItem(c, rs, at, p));
        if (r) setRowStart(null);
        return;
      }
      if (t === "area") {
        await addItem(areaItem(c, at, p));
        return;
      }
      if (t === "child") {
        const tree = c.kind === "plant" && plantsFor("child-tree", p.land).some((x) => x.id === c.plantId) ? c : { kind: "plant" as const, role: "child-tree" as ItemRole, plantId: plantsFor("child-tree", p.land)[0]?.id ?? "" };
        const r = await addItem(childItem(tree, cn, at, p));
        if (r) setChildName("");
      }
    },
    [addItem],
  );

  const onMapItem = useCallback((id: string) => {
    const { tool: t, plan: p } = live.current;
    if (t === "talk") {
      const it = p.items.find((i) => i.id === id);
      if (it?.at) setDraft({ at: it.at, itemId: id });
      return;
    }
    setSelectedId(id);
  }, []);

  const onMove = useCallback((id: string, to: { at: Point; row?: Point }) => live.current.act({ step: "item.update", id, patch: to }), []);

  const chooseTool = (t: Tool) => {
    setTool(t);
    setRowStart(null);
    setSaid("");
  };
  const choose = (c: Choice) => {
    setChoice(c);
    if (tool === "select" || tool === "talk") setTool("place");
    else if ((tool === "row" || tool === "area" || tool === "child") && !isPlantChoice(c)) setTool("place");
    setRowStart(null);
    setSaid("");
  };
  const gift = async (role: ItemRole) => {
    const r = await act({ step: "item.add", item: giftItem(role) });
    if (r?.id) {
      setSelectedId(r.id);
      if (!wide) setDetails(true);
      setSaid(`Added ${choiceName({ kind: "gift", role }).toLowerCase()}. It has no spot on the land.`);
    }
  };
  const openDetails = (id: string) => {
    setSelectedId(id);
    if (!wide) setDetails(true);
  };
  const showNote = (n: Note) => {
    if (n.itemId) setSelectedId(n.itemId);
    setMode("map");
    mapTop.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const startOver = async () => {
    const r = await act({ step: "items.replace", items: [] });
    setAsking(false);
    if (r) {
      setRefusedReset(false);
      setSelectedId(null);
      writeBare(plan.id, false);
      setBare(false);
    } else setRefusedReset(true);
  };

  if (!began) {
    return (
      <Starting
        onBare={() => {
          writeBare(plan.id, true);
          setBare(true);
        }}
      />
    );
  }

  /* ---------- hints ---------- */

  const what = choice ? choiceName(choice).toLowerCase() : null;
  const hint =
    tool === "select"
      ? "Tap something on the land. Drag it to move it, or use the arrow keys, and Shift for bigger steps."
      : tool === "talk"
        ? "Tap the land or a tree to pin a note."
        : !choice
          ? "Choose a plant or a place from the palette."
          : tool === "place"
            ? `Tap the land to place the ${what}.`
            : tool === "row"
              ? rowStart
                ? "Tap where the row ends."
                : `Tap where the row of ${what} starts.`
              : tool === "area"
                ? `Tap the middle of the area of ${what}. You can set its size after.`
                : `Tap the land to plant a tree for a child.`;

  /* ---------- the pieces ---------- */

  const tools = (cols: string) => (
    <div role="group" aria-label="Tools" className={`grid gap-2 ${cols}`}>
      {TOOLS.map((t) => (
        <button key={t.value} type="button" className="wr-seg-btn" aria-pressed={tool === t.value} onClick={() => chooseTool(t.value)}>
          {t.label}
        </button>
      ))}
    </div>
  );

  const toolNotes = (
    <div className="flex flex-col gap-2">
      <p className="m-0 min-h-6 text-sm text-[var(--wr-soft)]" aria-live="polite">
        {said || hint}
      </p>
      {tool === "child" ? (
        <div className="flex flex-col gap-1">
          <label className="wr-label" htmlFor="child-name">
            The child's name, if they have one
          </label>
          <input id="child-name" className="wr-input" value={childName} maxLength={80} autoComplete="off" onChange={(e) => setChildName(e.target.value)} />
        </div>
      ) : null}
      {rowStart ? (
        <div>
          <Button variant="quiet" onClick={() => setRowStart(null)}>
            Cancel this row
          </Button>
        </div>
      ) : null}
    </div>
  );

  const controls = (
    <div className="grid gap-3 md:grid-cols-[1fr_1.25fr]">
      <Segmented label="Season" value={season} onChange={setSeason} options={SEASONS} className="[&_.wr-seg-row]:w-full [&_.wr-seg-row]:flex-nowrap [&_.wr-seg-btn]:flex-1 [&_.wr-seg-btn]:px-1" />
      <Segmented label="Years from the wedding" value={String(years)} onChange={(v) => setYears(Number(v) as Years)} options={YEARS} className="[&_.wr-seg-row]:w-full [&_.wr-seg-row]:flex-nowrap [&_.wr-seg-btn]:flex-1 [&_.wr-seg-btn]:px-1" />
    </div>
  );

  const map = (
    <div ref={mapTop} className="scroll-mt-4">
      <EditorMap
        plan={plan}
        season={season}
        years={years}
        selectedId={selected ? selected.id : null}
        tool={tool}
        pins={pins}
        rowStart={rowStart}
        draftAt={draft?.at ?? null}
        onItem={onMapItem}
        onLand={onMapLand}
        onMove={onMove}
        label={`Map of the land, ${plan.land.widthM} by ${plan.land.depthM} meters. ${plan.items.length} items. The list view has the same plan.`}
      />
    </div>
  );

  const panel = selected ? (
    <ItemPanel
      key={selected.id}
      item={selected}
      plan={plan}
      seat={seat}
      years={years}
      notes={notes}
      taken={taken[selected.id] ?? 0}
      onGone={() => {
        setSelectedId(null);
        setDetails(false);
      }}
      onSelect={(id) => setSelectedId(id)}
    />
  ) : (
    <Card as="section" aria-labelledby="sel-empty">
      <h2 id="sel-empty" className="wr-eyebrow m-0">
        Selected
      </h2>
      <p className="m-0 mt-1 text-[15px] text-[var(--wr-soft)]">Nothing yet. {mode === "list" ? "Press Edit on an item." : "Tap a tree or a place on the map."}</p>
    </Card>
  );

  const right = (
    <>
      {wide ? panel : null}
      <LandNotes notes={notes} counts={counts} onSelect={(id) => openDetails(id)} />
      <Talking plan={plan} seat={seat} onStart={() => setDraft({ at: { x: plan.land.widthM / 2, y: plan.land.depthM / 2 } })} onShow={showNote} />
    </>
  );

  const claimsLike = view.circle.claims.map((c) => ({ id: c.id, itemId: c.itemId, qty: c.qty, name: c.name, createdAt: c.createdAt, pending: c.pending }));

  const header = (
    <header className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <p className="wr-eyebrow m-0">{landSummary(plan.land)}</p>
        <h1 className="wr-title m-0">{STAGE_COPY.design.title}</h1>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="See the plan as" hideLabel value={mode} onChange={setMode} options={[{ value: "map", label: "Map" }, { value: "list", label: "List" }]} />
        <details className="relative">
          <summary className="wr-btn wr-btn-quiet cursor-pointer list-none">More</summary>
          <div className="absolute right-0 z-20 mt-1 w-56 rounded-xl border-[1.5px] border-[var(--wr-line-strong)] bg-[var(--wr-card)] p-2 shadow-lg">
            <Button
              variant="quiet"
              className="w-full justify-start"
              onClick={(e) => {
                setAsking(true);
                (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open");
              }}
            >
              Start over
            </Button>
          </div>
        </details>
      </div>
    </header>
  );

  const startOverAsk = asking ? (
    <Notice tone="care" title="Start over?" className="mb-4">
      <p className="m-0">This clears every plant and place from the design so you can begin again. Your notes stay.</p>
      <div className="wr-btnrow mt-3">
        <Button onClick={() => void startOver()}>Yes, start over</Button>
        <Button variant="quiet" onClick={() => setAsking(false)}>
          Keep the design
        </Button>
      </div>
    </Notice>
  ) : refusedReset && error === "has-claims" ? (
    <Notice tone="care" title={false} className="mb-4">
      {TROUBLE["has-claims"]} Starting over waits until no one is bringing anything.
      <div className="mt-2">
        <Button
          variant="quiet"
          onClick={() => {
            setRefusedReset(false);
            clearError();
          }}
        >
          Close
        </Button>
      </div>
    </Notice>
  ) : null;

  const composer = (
    <Sheet open={!!draft} onClose={() => setDraft(null)} title="A note on the map">
      {draft ? <NoteComposer plan={plan} at={draft.at} itemId={draft.itemId} onDone={() => setDraft(null)} /> : null}
    </Sheet>
  );

  /* ---------- wide layout ---------- */

  if (wide) {
    const palette = <Palette groups={groups} choice={choice} onChoose={choose} onGift={(r) => void gift(r)} layout="column" />;
    return (
      <div className="wr mx-auto w-full max-w-[1280px] px-4 pb-14 pt-4">
        {header}
        {startOverAsk}
        {mode === "map" ? (
          <div className="grid grid-cols-[236px_minmax(0,1fr)_330px] items-start gap-5">
            <div className="sticky top-3 grid max-h-[calc(100dvh-1.5rem)] content-start gap-3 overflow-y-auto pr-1">
              {tools("grid-cols-2")}
              {palette}
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              <Here />
              {map}
              {toolNotes}
              {controls}
            </div>
            <div className="sticky top-3 grid max-h-[calc(100dvh-1.5rem)] content-start gap-3 overflow-y-auto pr-1">{right}</div>
          </div>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)_330px] items-start gap-5">
            <div className="min-w-0">
              <ListView plan={plan} claims={claimsLike} selectedId={selected?.id ?? null} onEdit={openDetails} />
            </div>
            <div className="sticky top-3 grid max-h-[calc(100dvh-1.5rem)] content-start gap-3 overflow-y-auto pr-1">{right}</div>
          </div>
        )}
        {composer}
      </div>
    );
  }

  /* ---------- phone layout ---------- */

  return (
    <div className="wr mx-auto w-full max-w-[44rem] overflow-x-clip px-4 pb-14 pt-4">
      {header}
      {startOverAsk}
      {mode === "map" ? (
        <div className="flex min-w-0 flex-col gap-3">
          {map}
          <Here />
          {selected ? (
            <Card tone="gold" className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="wr-eyebrow m-0">Selected</p>
                <p className="m-0 font-semibold">{selected.label}</p>
              </div>
              <Button variant="outline" onClick={() => setDetails(true)}>
                Details
              </Button>
            </Card>
          ) : null}
          {controls}
          {toolNotes}
          {tools("grid-cols-3")}
          <Palette groups={groups} choice={choice} onChoose={choose} onGift={(r) => void gift(r)} layout="strip" />
          {right}
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          <ListView plan={plan} claims={claimsLike} selectedId={selected?.id ?? null} onEdit={openDetails} />
          {right}
        </div>
      )}
      <Sheet open={details && !!selected} onClose={() => setDetails(false)} title={selected ? selected.label : "Details"}>
        {selected ? (
          <ItemPanel
            key={selected.id}
            item={selected}
            plan={plan}
            seat={seat}
            years={years}
            notes={notes}
            taken={taken[selected.id] ?? 0}
            onGone={() => {
              setSelectedId(null);
              setDetails(false);
            }}
            onSelect={(id) => setSelectedId(id)}
          />
        ) : null}
      </Sheet>
      {composer}
    </div>
  );
}
