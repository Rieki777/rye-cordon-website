/** @jsxRuntime automatic @jsxImportSource react */
/*
 * The design: the painted map where people design their land, on a phone or
 * a wide screen.
 *
 * On a phone the map and, under it, one bar of four tabs are pinned (sticky)
 * under the site's bar, and never leave the screen: Plant (the tools and what
 * to place), View (the season, the years, the names, the layers and the key),
 * Land (the shape, the picture, the line, walking it) and Grow (how whole it
 * is, the sun and wind, wild neighbors, a child's corner, the quiet notes,
 * talking it over, and calling a planting day). The open tab's panel flows in
 * the page under them, with no box of its own; a running tool's buttons stay
 * right under the tabs. The selected thing's details rise in a half sheet
 * under the tabs, so the map and its zoom buttons stay in view above it.
 *
 * On a wide screen there are three columns: the tools and the palette on the
 * left, one slim bar of ways to look above a map as tall as the window
 * allows, and on the right three tabs, Details, Land and Grow. Both rails stay
 * under the site's bar with their own scroll and a soft fade at the foot.
 * Details comes forward by itself when something is selected or placed.
 *
 * One tool is on at a time, and a running tool says its name under the map
 * with a Done beside it, in the same place every time. Every change to what
 * stands on the land says so on that line, with an Undo beside it for a few
 * seconds (and under More after that). The same design is also a list, so
 * everything the map can do can be done without a pointer.
 *
 * Every change is one small step through `act`, so two people can work at
 * once without overwriting each other. Nothing here calls fetch.
 */

import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Undo2 } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import { focusTitle, useStage } from "@/components/wedding/nav";
import { shouldPin } from "./pin";
import { isWhatISent, sameRequest } from "./sent";
import { Button, Card, Notice, Page, Segmented, Select, Sheet } from "@/components/wedding/kit";
import { footOf, smoothPath } from "@/components/wedding/map/model";
import { offsetRing } from "@/components/wedding/map/shapes";
import { TROUBLE, usePace, useWedding } from "@/components/wedding/store";
import { REMEMBRANCE, STAGE_COPY } from "@shared/wedding/copy";
import { areaWords, inPoly, landArea, onTheLand, softPath } from "@shared/wedding/geometry";
import { accuracyWords } from "@shared/wedding/walk";
import { layerCounts, layerOf, plantCounts, plantsFor, type LandNote } from "@shared/wedding/land";
import { guildFor, guildGaps, isGuildCenter, isOpenLibrary } from "@shared/wedding/guilds";
import { plantById, plantWord } from "@shared/wedding/plants";
import type { ItemIn, Step } from "@shared/wedding/steps";
import type { GaugeGo } from "@shared/wedding/wholeness";
import { LIMITS, LINE_ROLES, ROLE_KIND, isLine, type Item, type ItemRole, type Land, type Layer, type Note, type Plan, type Point, type Season, type Years } from "@shared/wedding/types";
import { COMPASS_WORDS, frostWords } from "@shared/wedding/place";
import EditorMap, { type Tool } from "./EditorMap";
import { ScrollFade } from "./Rail";
import GrowsHere from "./GrowsHere";
import ItemPanel from "./ItemPanel";
import { growAnnualsStep } from "./garden";
import { choicesToMove, clearOldChoices, oldChoices, sizeForGrowing } from "./growing";
import ListView from "./ListView";
import { LandNotes, NoteComposer, Talking } from "./Notes";
import Palette from "./Palette";
import LandPanel from "./LandPanel";
import { BoundaryControls, LineControls, ScaleControls, StampControls } from "./LandTools";
import { AreaGhost, BoundaryEditor, DraftLine, MeasurePins, SuggestionMarks, Welcome } from "./LandOverlays";
import ShapeDraw from "./ShapeDraw";
import ShapeHandles from "./ShapeHandles";
import { RING_WORDS, cleanDrawn, cleanOpen, cleanTapped, outlineAllowed, ringArea, ringOf, ringTrouble, toOutline } from "@shared/wedding/outline";
import SunPanel, { type MapMarks } from "./SunPanel";
import WhatIsIt from "./WhatIsIt";
import GuildSheet, { GuildOffer } from "./GuildSheet";
import Wholeness from "./Wholeness";
import { TodayCard, takeTodayGo } from "@/components/wedding/today/TodayCard";
import type { NudgeGo } from "@shared/wedding/today";
import NeighborsPanel from "./NeighborsPanel";
import PlantingDayCall from "@/components/wedding/circle/PlantingDayCall";
import type { Neighbor } from "@shared/wedding/neighbors";
import { presentLayers, useHiddenLayers } from "./LayerToggles";
import ChildCorner from "./ChildCorner";
import CornerPanel from "./CornerPanel";
import { cornerItem, cornersOf } from "./corner";
import { WalkControls, useWalk, whereToPut } from "./WalkTool";
import DetailSheet, { type SheetHeight } from "./DetailSheet";
import { MovableSpot, useMovable } from "./Movable";
import WeddingStarters, { STARTER_HELD, useStarterRunHeld } from "@/components/wedding/journey/WeddingStarters";
import { siteBar } from "@/lib/siteBar";
import { PHONE_TABS, SIDE_TABS, TabBar, TabPanels, usePhoneTab, useSideTab, type PhoneTab, type SideTab } from "./StageTabs";
import ToolPicker, { TOOL_NAMES } from "./ToolPicker";
import ViewControls, { Popover } from "./ViewControls";
import { useRulingTags } from "./ruling";
import AroundHome from "./AroundHome";
import { DesignActContext, UNDOABLE, isEmptyPlan, landBack, landUndoWords, runLandUndo, runUndo, saidFor, undoPlanFor, type DesignAct, type UndoPlan } from "./undo";
import {
  addPoint,
  cap,
  copyItem,
  cornerAdd,
  cornerInsert,
  cornerRemove,
  doneMeans,
  layerPlantItem,
  lineItem,
  roleLabel,
  sizeWords,
  summarySize,
  undoPoint,
  withThe,
  r1,
  edgeWords,
  lineTroubleWords,
  editedLineStep,
  softShapeStep,
  tracedLineStep,
  type ScaleResult,
  areaItem,
  childItem,
  choiceName,
  choiceWords,
  giftItem,
  homeAction,
  isPlantChoice,
  kindOf,
  notesFor,
  startLayout,
  wordsFor,
  onLand as clampPoint,
  paletteFor,
  pastTheLine,
  noGifts,
  withoutGifts,
  rememberLandBefore,
  scaleStep,
  placeItem,
  namesWords,
  type ShapeRole,
  placeChoiceItem,
  placeArea,
  remembranceChoice,
  areaDefault,
  rowItem,
  singleItem,
  whoIsHere,
  type Choice,
} from "./helpers";
import { oneOf, readRemembered, useEvent, useMedia, useNow, useRemembered, writeRemembered } from "./hooks";
import { HEALING_PARTNERS } from "@shared/wedding/healingPartners";

/*
 * The panels beside the map are drawn from a deferred copy of the design and
 * only when what they are given changes, so placing, moving and typing never
 * wait for the gauges, the notes or the palette to be worked out again.
 */
/** Below this height a phone does not pin its map: a phone turned sideways, or a page zoomed to 200 percent. */
export const PIN_MIN_H = 560;
/** The share of the screen the panel under a pinned map keeps, at the least. Less than this, and the map scrolls instead. */
export const PIN_LEFT = 0.42;
/**
 * On a wide screen, about what stands above the map on first load: the site's bar, the stages' line, the one-line
 * head, the bar of ways to look and the line under it. The map is sized so the whole land shows on the first screen;
 * once the page is laid out the real distance is read and used instead (wideAbove).
 */
const WIDE_ABOVE = 330;
/**
 * The strip under the map (north, the scale bar, the zoom buttons) with the frame's edges: 60 px in one row, 93 in two. It
 * takes two rows once the map is too narrow for its longest: 34 px of north, a scale bar of up to 120, 194 of buttons, and
 * 44 of gaps and edges.
 */
const STRIP = { one: 60, two: 93, fits: 392 };
/** On a wide screen, how wide the map may be so that it and its strip end on the first screen: `above` px stand over it, `ratio` is its shape. */
export const wideMapWidth = (above: number, ratio: number) => {
  const room = (strip: number) => `(100dvh - ${above}px - ${strip}px) * ${ratio.toFixed(3)}`;
  // the room beside a strip of two rows, and what one row less gives back once the map is wide enough for it
  return `max(320px, calc(${room(STRIP.two)} + clamp(0px, (${room(STRIP.one)} - ${STRIP.fits}px) * 1000, ${((STRIP.two - STRIP.one) * ratio).toFixed(1)}px)))`;
};

const MemoWholeness = memo(Wholeness);
const MemoSun = memo(SunPanel);
const MemoNeighbors = memo(NeighborsPanel);
const MemoCorner = memo(CornerPanel);
const MemoLandNotes = memo(LandNotes);
const MemoTalking = memo(Talking);
const MemoPalette = memo(Palette);
const MemoLand = memo(LandPanel);
const MemoView = memo(ViewControls);
const MemoTools = memo(ToolPicker);
const MemoPlantingDay = memo(PlantingDayCall);

const CLIMATE_WORD: Record<Land["climate"], string> = { cold: "cold north", temperate: "temperate", mediterranean: "Mediterranean", subtropical: "subtropical", tropical: "tropical", arid: "dry" };

function landSummary(land: Land): string {
  const size = summarySize(land) ?? (land.widthM === 100 && land.depthM === 100 && !land.boundary ? "one hectare" : land.boundary ? areaWords(landArea(land)) : sizeWords(land));
  return `${size}, ${CLIMATE_WORD[land.climate]}${land.zone ? `, zone ${land.zone}` : ""}`;
}

/** Said on the empty design: the tool leans toward food that grows like a forest. */
const FOREST_START = "Food here grows like a forest, a meadow or a savanna, many kinds together, not rows of one crop.";

/** How long the Undo stays beside the status line. After that it waits under More. */
export const UNDO_SHOWN_MS = 10_000;
/** How long the welcome halo around a new thing lasts. */
const WELCOME_MS = 2400;

/** The question asked before something goes past the land's line. One more tap, never a blocking alert. */
export const PAST_LINE = "That spot is past your line. Place it anyway?";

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

const isStr = (v: unknown): v is string => typeof v === "string";

/** The names of the tools that hold plants, as they read at the start of a sentence. */
const PLANT_TOOL: Record<string, string> = { row: "A row", area: "An area", child: "A child's tree" };

/** The size set while placing an area, kept inside the land and to a tenth of a meter; null when none was set. */
function areaFits(size: { w: number; h: number } | null, land: Pick<Land, "widthM" | "depthM">): { w: number; h: number } | null {
  if (!size || !Number.isFinite(size.w) || !Number.isFinite(size.h)) return null;
  const fit = (v: number, most: number) => Math.round(Math.min(Math.max(v, 1.5), Math.max(1.5, most)) * 10) / 10;
  return { w: fit(size.w, land.widthM), h: fit(size.h, land.depthM) };
}

/**
 * One number of an area's size. The field holds what is being typed, even empty or half typed ("", "1", "2."), so a
 * thumb can take a figure back and type another; the size follows whenever the field holds a number above nought, and
 * a field left empty shows the size again when it is left. A size the stage brings inside the land shows here at once.
 */
function SizeField({ label, value, onValue }: { label: string; value: number; onValue: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    // the size changed from outside (brought inside the land, or a new area): show it, unless the field already says it
    setText((t) => (Number(t) === value ? t : String(value)));
  }, [value]);
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-[14px]">
      <span>{label}</span>
      <input
        className="wr-input !min-h-11"
        type="number"
        inputMode="decimal"
        min={1.5}
        step={0.5}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const v = Number(e.target.value);
          if (e.target.value.trim() !== "" && Number.isFinite(v) && v > 0) onValue(v);
        }}
        onBlur={() => {
          const v = Number(text);
          if (text.trim() === "" || !Number.isFinite(v) || v <= 0) setText(String(value));
        }}
      />
    </label>
  );
}

/** How wide and how long an area is, set before it is placed: two number fields, in meters. */
function AreaSize({ size, onSize }: { size: { w: number; h: number }; onSize: (s: { w: number; h: number }) => void }) {
  return (
    <div className="flex gap-2" data-area-size>
      <SizeField label="How wide, in meters" value={size.w} onValue={(w) => onSize({ ...size, w })} />
      <SizeField label="How long, in meters" value={size.h} onValue={(h) => onSize({ ...size, h })} />
    </div>
  );
}

/** What was changed when a size was brought inside the land, or up to the smallest an area can be, in a sentence; "" when nothing was. */
function fitWords(asked: { w: number; h: number } | null, kept: { w: number; h: number } | null, land: Pick<Land, "widthM" | "depthM">): string {
  if (!asked || !kept) return "";
  const said: string[] = [];
  const one = (a: number, k: number, word: "wide" | "long", most: number) => {
    if (Math.abs(a - k) < 0.05) return;
    said.push(k < a ? `The land is ${r1(most)} meters ${word}, so I made it ${k} meters ${word}.` : `An area is at least ${k} meters ${word}, so I made it that.`);
  };
  one(asked.w, kept.w, "wide", land.widthM);
  one(asked.h, kept.h, "long", land.depthM);
  return said.join(" ");
}
const selKey = (id: string) => `wr-design-sel:${id}`;

/* ---------------- the line that says who is working beside you ---------------- */

function Here() {
  const { view } = useWedding();
  const now = useNow(5000);
  const line = view.seat ? whoIsHere(view.plan, view.seat, now) : null;
  return (
    <p className={`m-0 text-sm text-[var(--wr-river-deep)] ${line ? "" : "sr-only"}`} role="status" aria-live="polite">
      {line}
    </p>
  );
}

/* ---------------- the child's name, typed without redrawing the map ---------------- */

function ChildName({ into }: { into: { current: string } }) {
  const [v, setV] = useState(into.current);
  return (
    <div className="flex flex-col gap-1">
      <label className="wr-label" htmlFor="child-name">
        The child's name, if they have one
      </label>
      <input
        id="child-name"
        className="wr-input"
        value={v}
        maxLength={80}
        autoComplete="off"
        onChange={(e) => {
          setV(e.target.value);
          into.current = e.target.value;
        }}
      />
    </div>
  );
}

/* ---------------- the question before going past the line ---------------- */

export function PastLineAsk({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border-[1.5px] border-[var(--wr-gold)] bg-[var(--wr-gold-pale)] px-3 py-2 sm:flex-row sm:items-center" data-past-line>
      <p className="m-0 min-w-0 flex-1 text-[15px]">{PAST_LINE}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onYes}>Place it anyway</Button>
        <Button variant="quiet" onClick={onNo}>
          Not there
        </Button>
      </div>
    </div>
  );
}

/* ---------------- starting ---------------- */

function Starting({ onBare }: { onBare: () => void }) {
  const { view, act } = useWedding();
  const c = STAGE_COPY.design;
  const kind = kindOf(view.plan);
  const words = wordsFor(kind);
  // while a starter lays out, or waits stopped part way, these two would pile onto it: they wait until it is settled
  const held = useStarterRunHeld(view.plan.id);
  const heldLine = held ? (
    <p className="wr-hint m-0" data-start-held>
      {STARTER_HELD}
    </p>
  ) : null;
  return (
    <Page title={c.title} lead={`${c.lead} ${FOREST_START}`} hand={c.hand}>
      <div className="grid gap-4 md:grid-cols-2">
        <Card as="section" aria-labelledby="start-books" className="flex flex-col gap-3">
          <h2 id="start-books" className="m-0 text-xl font-medium">
            Start from the layout in the books
          </h2>
          <p className="m-0 text-[var(--wr-soft)]">{words.booksHint}</p>
          <div>
            <Button size="large" disabled={held} onClick={() => void act({ step: "item.addMany", items: startLayout(view.plan.land, kind) })}>
              Start from the layout in the books
            </Button>
          </div>
          {heldLine}
        </Card>
        <Card as="section" aria-labelledby="start-bare" className="flex flex-col gap-3">
          <h2 id="start-bare" className="m-0 text-xl font-medium">
            Start with bare land
          </h2>
          <p className="m-0 text-[var(--wr-soft)]">An empty map. Place each tree, row and place yourselves.</p>
          <div>
            <Button size="large" variant="outline" disabled={held} onClick={onBare}>
              Start with bare land
            </Button>
          </div>
          {heldLine}
        </Card>
        <WeddingStarters />
      </div>
    </Page>
  );
}

/* ---------------- what the place is like, in one card ---------------- */

export function PlaceSummary({ land }: { land: Land }) {
  const f = land.facts;
  const bits: string[] = [];
  bits.push(`${cap(CLIMATE_WORD[land.climate])} climate`);
  if (land.zone ?? f?.zone) bits.push(`hardiness zone ${land.zone ?? f?.zone}`);
  if (f?.lastFrost) bits.push(`last spring frost around ${frostWords(f.lastFrost) || f.lastFrost}`);
  if (f?.windFrom) bits.push(`wind most often from ${COMPASS_WORDS[f.windFrom] ?? `the ${f.windFrom}`}`);
  if (f?.slopePct !== undefined) bits.push(f.slopePct < 2 ? "the ground is nearly level" : `the ground falls about ${Math.round(f.slopePct)} percent${f.slopeFaces ? ` toward ${COMPASS_WORDS[f.slopeFaces] ?? `the ${f.slopeFaces}`}` : ""}`);
  return (
    <Card as="section" aria-labelledby="place-sum" className="flex flex-col gap-1 !p-3">
      <h2 id="place-sum" className="wr-eyebrow m-0">
        What the place is like
      </h2>
      <p className="m-0 text-[15px]">{bits.join(", ")}.</p>
      {f?.ecoregion ? <p className="m-0 text-[15px] text-[var(--wr-soft)]">In the {f.ecoregion}.</p> : null}
      {f ? <p className="m-0 text-[13px] text-[var(--wr-soft)]">{f.credit}</p> : <p className="m-0 text-[13px] text-[var(--wr-soft)]">Give the design a place in The land, and I will fill this in from open data.</p>}
    </Card>
  );
}

/* ---------------- the stage ---------------- */

export interface DesignStageProps {
  /** for a test: draw the phone or the wide layout, whatever the screen */
  layout?: "phone" | "wide";
  /** for a test: the tab that is open first */
  startTab?: PhoneTab;
  startSide?: SideTab;
}

export default function DesignStage({ layout, startTab, startSide }: DesignStageProps = {}) {
  const { view, act, error, clearError, ground, refresh } = useWedding();
  const refreshRef = useRef({ refresh, clearError, error, seat: view.seat });
  refreshRef.current = { refresh, clearError, error, seat: view.seat };
  usePace(4000);
  const plan = view.plan;
  const seat = view.seat ?? "a";
  const media = useMedia("(min-width: 1024px)", true);
  const wide = layout ? layout === "wide" : media;
  // the arrow keys are mentioned only where there is a keyboard and a fine pointer to go with it
  const keys = useMedia("(pointer: fine)", true);

  const [bare, setBare] = useState(false);
  useEffect(() => setBare(readBare(plan.id)), [plan.id]);

  const [mode, setMode] = useState<"map" | "list">("map");
  // lane 4 (R-12): full screen is the whole editor. The stage owns it; the map's full screen layer has one stable host,
  // and while it is open the tools, the palette, the panels and the line that says what is happening are drawn there
  // (each once: in the host, or in its usual place), so the map is not drawn again for every keystroke beside it
  const [full, setFull] = useState(false);
  const [slotEl, setSlotEl] = useState<HTMLDivElement | null>(null);
  const slotHost = useMemo(() => <div ref={setSlotEl} className="flex flex-col gap-3" data-design-full-tools="" />, []);
  const onFull = useCallback((v: boolean) => setFull(v), []);
  // lane 4: the pieces that hold something of their own (the line, a running tool's buttons, the panels, the tools with the
  // palette) are each drawn once into a box that moves between the page and the layer (Movable.tsx), so entering or
  // leaving full screen never draws them again and nothing open, chosen or typed in them is lost
  const statusBox = useMovable();
  const toolsBox = useMovable();
  const panelsBox = useMovable();
  const paletteBox = useMovable();
  useEffect(() => {
    if (mode !== "map") setFull(false);
  }, [mode]);
  const [tool, setToolOn] = useState<Tool>("select");
  /**
   * Each tool taken up or put down is a turn, and so is the same tool taken up again and each new choice from the palette.
   * On a slow phone the server's answer can come after the person has gone on: what ends with its answer (Set the scale, a
   * line closed or finished, a remembrance tree, the family grove, a child's corner, a shape drawn again) asks for its turn
   * before it sends, and ends only that turn. The name of the tool is not enough: the one on may be the same one, opened
   * again, with new points of its own.
   */
  const turn = useRef(0);
  const setTool = useCallback((t: Tool) => {
    turn.current++;
    setToolOn(t);
  }, []);
  /** asked now, answered later: whether the person is still at what they were doing now */
  const thisTurn = useCallback(() => {
    const mine = turn.current;
    return () => turn.current === mine;
  }, []);
  /** what was sent in this turn has its answer late: another tool is on by now (Done alone leaves none on, and its thing's details may open) */
  const goneOn = useCallback((still: () => boolean) => !still() && live.current.tool !== "select", []);
  /** the one choice that is placed once (a remembrance tree, the family grove), while its answer is on the way */
  const placingOnce = useRef<Choice | null>(null);
  /** what was sent last and got no answer, by kind, and what stood in the design before it */
  const lost = useRef(new Map<string, { before: Set<string>; item: ItemIn }>());
  /** the oval whose area is on the way: "Place it here" pressed again sends no second one */
  const placingArea = useRef<Point | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [season, setSeason] = useState<Season>("spring");
  const [years, setYears] = useState<Years>(20);
  const [rowStart, setRowStart] = useState<Point | null>(null);
  const childName = useRef("");
  const [childKey, setChildKey] = useState(0);
  // a child's corner: the name typed for the tap that places it, and the corner whose map is in a child's hands
  const [cornerName, setCornerName] = useState("");
  const [handTo, setHandTo] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ at: Point; itemId?: string } | null>(null);
  const [details, setDetails] = useState(false);
  const [asking, setAsking] = useState(false);
  const askingRef = useRef(asking);
  askingRef.current = asking;
  // lane 4: the question "Start this design over?" takes focus when it comes (on its safe choice, so a screen reader says
  // it), and gives it back when it goes to the button whose menu it came from (More), never to the page itself
  const askFrom = useRef<HTMLElement | null>(null);
  const askKeep = useRef<HTMLButtonElement>(null);
  const ask = (from: Element) => {
    const panel = from.closest("[id]");
    askFrom.current = (panel && document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(panel.id)}"]`)) || (from instanceof HTMLElement ? from : null);
    // a thing's sheet would lie over the question: starting over is about the whole design, so its details close
    setDetails(false);
    setAsking(true);
  };
  const endAsk = () => {
    setAsking(false);
    const back = askFrom.current;
    askFrom.current = null;
    if (back?.isConnected) window.requestAnimationFrame(() => back.focus({ preventScroll: true }));
  };
  useEffect(() => {
    const keep = askKeep.current;
    if (!asking || !keep) return;
    keep.focus({ preventScroll: true });
    // brought into sight; in the map's full screen only its layer moves, never the page behind it
    const y = window.scrollY;
    keep.scrollIntoView({ block: "center" });
    if (document.documentElement.hasAttribute("data-wr-map-full")) window.scrollTo(window.scrollX, y);
  }, [asking]);
  const [refusedReset, setRefusedReset] = useState(false);
  const [said, setSaid] = useState("");
  // the land tools: pins that measure the picture, a line being drawn, the selected corner
  const [scalePins, setScalePins] = useState<Point[]>([]);
  const [draw, setDraw] = useState<Point[]>([]);
  const [corner, setCorner] = useState<number | null>(null);
  // lane 2: "Draw my own" over a line that is already there taps fresh corners; the line stays as it is until the new one is closed
  const [fresh, setFresh] = useState(false);
  const [stamp, setStamp] = useState<Item | null>(null);
  const [stamped, setStamped] = useState(0);
  const [naming, setNaming] = useState<string | null>(null);
  const [fade, setFade] = useState<number | null>(null);
  const [labels, setLabels] = useState(false);
  const [rulingOn, setRulingOn] = useRulingTags(plan.kind);
  const [hiddenSaved, setHiddenSaved] = useHiddenLayers(plan.id);
  const mapTop = useRef<HTMLDivElement>(null);
  /** lane 4: what the phone's half sheet starts under: the map in the page, or in full screen the map's own picture in the layer (the page's spot for it is empty then) */
  const sheetFloor = useMemo(
    () => ({
      get current(): HTMLElement | null {
        const top = mapTop.current;
        return (top?.querySelector<HTMLElement>(".wr-frame-full .wr-frame-view") ?? top) || null;
      },
    }),
    [],
  );
  const paletteTop = useRef<HTMLDivElement>(null);
  const tabBar = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const railBody = useRef<HTMLDivElement>(null);
  /** lane 4: the tabs beside the map in the full screen layer, on a wide screen */
  const fullTabs = useRef<HTMLDivElement>(null);
  /** lane 4: counts the taps that select a thing on the map, so one on the thing already selected still brings its details into sight */
  const [detailsAsked, setDetailsAsked] = useState(0);
  // the tabs, and the sheet's height, remembered for this browser tab
  const [phoneTab, setPhoneTabRaw] = usePhoneTab(plan.id, startTab);
  const [sideTab, setSideTab] = useSideTab(plan.id, startSide);
  const [sheetHeight, setSheetHeight] = useRemembered<SheetHeight>(`wr-design-sheet:${plan.id}`, "half", oneOf(["half", "full"] as const));
  // the guild sheet, the quiet offer after "What is it?", and where a next step sends the palette
  const [guildId, setGuildId] = useState<string | null>(null);
  const [offer, setOffer] = useState<string | null>(null);
  const [showGroup, setShowGroup] = useState<{ id: string; n: number } | null>(null);
  // "What grows here?": the garden just placed, until its mix is planted or put off
  const [growsHere, setGrowsHere] = useState<string | null>(null);
  // an open sun, wind or Keyline card marks its places on the map while it is open
  const [marks, setMarksState] = useState<Record<string, MapMarks>>({});
  const setMarks = useCallback((key: string, m: MapMarks | null) => {
    setMarksState((prev) => {
      if (!m) {
        if (!(key in prev)) return prev;
        const { [key]: _gone, ...rest } = prev;
        return rest;
      }
      return { ...prev, [key]: m };
    });
  }, []);
  // "See the sun and wind" asks for the sun panel
  const [sunShow, setSunShow] = useState<{ n: number } | null>(null);
  // an area about to be placed: a rounded oval shows where, and a tap elsewhere moves it
  const [areaAt, setAreaAt] = useState<Point | null>(null);
  // lane 4: a shape of its own being drawn point by point, the thing being drawn again, the patch's plant, the point picked
  const [shapeTaps, setShapeTaps] = useState<Point[]>([]);
  const [redrawId, setRedrawId] = useState<string | null>(null);
  const [patchKey, setPatchKey] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  // its size, set while placing it: the usual size until a number is changed, and kept for the next one
  const [areaSize, setAreaSize] = useState<{ w: number; h: number } | null>(null);
  /** show where an area would sit, at the size set so far (or `usual`) */
  const showArea = (at: Point, usual: { w: number; h: number }) => {
    setAreaAt(at);
    setAreaSize((s) => s ?? usual);
    setSaid("The oval shows where it would sit. Set its size, or tap again to move it, then press Place it here.");
  };
  // one level of undo, the question before going past the line, and the welcome for something new
  const [undo, setUndo] = useState<{ said: string; plan: UndoPlan; at: number } | null>(null);
  const [undoFresh, setUndoFresh] = useState(false);
  const [pastLine, setPastLine] = useState<{ run: () => Promise<unknown> } | null>(null);
  const [welcome, setWelcome] = useState<{ id: string; n: number } | null>(null);
  // "Done" on a line that is too short to keep asks before it goes
  const [dropAsk, setDropAsk] = useState(false);

  // the freshest values, so the map's handlers can stay the same function between renders
  const walk = useWalk(plan.id, plan.land);
  const live = useRef({ tool, choice, plan, areaAt, rowStart, act, scalePins, draw, stamp, cornerName, walk, wide, fresh, shapeTaps, redrawId, patchKey });
  live.current = { tool, choice, plan, areaAt, rowStart, act, scalePins, draw, stamp, cornerName, walk, wide, fresh, shapeTaps, redrawId, patchKey };

  /* ---------- undo: every change to what stands on the land can be taken back once ---------- */

  const pending = useRef<{ before: Item[]; said: string } | null>(null);
  // the layer "What is it?" was last asked for, in this run of placing
  const asked = useRef<Layer | null>(null);
  /** the design as it stands once a change has come back (the answer may draw it a moment after the step is answered) */
  const nextPlan = useCallback(
    (from: Plan, most = 2500) =>
      new Promise<Plan>((resolve) => {
        const t0 = Date.now();
        const tick = () => {
          const now = live.current.plan;
          if (now !== from || Date.now() - t0 > most) resolve(now);
          else window.setTimeout(tick, 25);
        };
        tick();
      }),
    [],
  );
  const designAct = useCallback<DesignAct>(async (step: Step, line?: string) => {
    const before = live.current.plan.items;
    const land = live.current.plan.land;
    // a land design with no planting day has no one to bring anything, so nothing new is a gift, whatever made it
    const p = live.current.plan;
    if (noGifts(p)) {
      if (step.step === "item.add") step = { ...step, item: withoutGifts(p, [step.item])[0] };
      else if (step.step === "item.addMany") step = { ...step, items: withoutGifts(p, step.items) };
    }
    const r = await live.current.act(step);
    if (r && UNDOABLE.has(step.step)) {
      const words = line ?? saidFor(step, before);
      setSaid(words);
      if (step.step === "land.set") {
        // the land's own way back is known at once: what it was before. A change to the line takes the fence, the gate and
        // anything left outside with it (lane 2), so the items as they stood go with it, and undo sets them all back together.
        const back = landBack(land, step);
        pending.current = null;
        if (back) {
          setUndo({ said: words, plan: { added: [], removed: [], changed: [], ties: [], land: back, before }, at: Date.now() });
          setUndoFresh(true);
        }
        // once the change has landed, say what it did to the edge: the fence laid along the new line, the gate, what moved inside
        if (step.boundary !== undefined || step.widthM !== undefined || step.depthM !== undefined || step.gate !== undefined) {
          const gateAsked = step.gate !== undefined && step.boundary === undefined && step.widthM === undefined && step.depthM === undefined;
          void nextPlan(p).then((now) => {
            // the items as the change left them: undo takes back only what it did, and leaves what came after it
            setUndo((u) => (u && u.plan.before === before ? { ...u, plan: { ...u.plan, after: now.items } } : u));
            const more = edgeWords(p, now, { gateAsked, gate: step.step === "land.set" ? step.gate : undefined });
            if (more) setSaid(`${words} ${more}`);
          });
        }
      } else {
        // the new design may already be here (the answer drew it before this line ran), or may come a moment later
        const now = live.current.plan.items;
        if (now !== before) {
          pending.current = null;
          const up = undoPlanFor(before, now);
          if (!isEmptyPlan(up)) {
            setUndo({ said: words, plan: up, at: Date.now() });
            setUndoFresh(true);
          }
        } else pending.current = { before, said: words };
      }
    }
    return r;
  }, []);
  // once the change has landed, work out how to put it back
  useEffect(() => {
    const p = pending.current;
    if (!p || plan.items === p.before) return;
    pending.current = null;
    const up = undoPlanFor(p.before, plan.items);
    if (isEmptyPlan(up)) return;
    setUndo({ said: p.said, plan: up, at: Date.now() });
    setUndoFresh(true);
  }, [plan.items]);
  useEffect(() => {
    if (!undoFresh) return;
    const t = window.setTimeout(() => setUndoFresh(false), UNDO_SHOWN_MS);
    return () => window.clearTimeout(t);
  }, [undoFresh, undo]);
  const [undoing, setUndoing] = useState(false);
  // after a step is taken back, the menu says so ("yet" would read wrong), until the next change can be undone
  const [undoneOnce, setUndoneOnce] = useState(false);
  useEffect(() => {
    if (undo) setUndoneOnce(false);
  }, [undo]);
  const doUndo = async () => {
    const u = undo;
    if (!u || undoing) return;
    setUndo(null);
    setUndoneOnce(true);
    setUndoFresh(false);
    pending.current = null;
    setPastLine(null);
    setUndoing(true);
    try {
      let from = live.current.plan;
      const taken = `Taken back: ${u.said.charAt(0).toLowerCase()}${u.said.slice(1)}`;
      if (u.plan.land && u.plan.before) {
        // a change to the land: first the design as the server holds it now, so a change someone made a moment ago counts as
        // a change since; then each step is waited for, so what is read after the land goes back is the land back
        await refresh();
        from = await nextPlan(from, 400);
        const step = async (s: Step) => {
          const was = live.current.plan;
          const r = await live.current.act(s);
          if (r) await nextPlan(was);
          return r;
        };
        const r = await runLandUndo({ ...u.plan, land: u.plan.land, before: u.plan.before }, from.items, step, async () => live.current.plan.items);
        setSaid(landUndoWords(r, taken));
      } else {
        const n = await runUndo(u.plan, from.items, (s) => live.current.act(s), () => nextPlan(from).then((now) => now.items));
        setSaid(n ? taken : "There was nothing left to take back.");
      }
    } finally {
      setUndoing(false);
    }
  };

  // the welcome fades by itself
  useEffect(() => {
    if (!welcome) return;
    const t = window.setTimeout(() => setWelcome(null), WELCOME_MS);
    return () => window.clearTimeout(t);
  }, [welcome]);

  // a "where it is now" choice an earlier version kept in this browser moves onto its plant, once, then is cleared
  const movedFor = useRef<string | null>(null);
  useEffect(() => {
    if (movedFor.current === plan.id) return;
    movedFor.current = plan.id;
    const old = oldChoices(plan.id);
    if (!Object.keys(old).length) return;
    const moves = choicesToMove(plan.items, old);
    if (!moves.length) return clearOldChoices(plan.id);
    void (async () => {
      let all = true;
      for (const m of moves) {
        const it = plan.items.find((i) => i.id === m.id);
        const size = sizeForGrowing(m.growing);
        const r = await live.current.act({ step: "item.update", id: m.id, patch: { growing: m.growing, ...(size && it && !it.size ? { size } : {}) } });
        if (!r) all = false;
      }
      if (all) clearOldChoices(plan.id);
      else movedFor.current = null;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.id]);

  // a land design chose how to begin when it was made (a starter, or bare land), so it is never asked again.
  // A starter still laying out, or stopped part way, keeps this page until its last call lands or the person says.
  const began = !useStarterRunHeld(plan.id) && (plan.items.length > 0 || bare || kindOf(plan) === "land");
  const selected = selectedId ? plan.items.find((i) => i.id === selectedId) : undefined;
  // lane 4: the ring of the selected thing, when it has a shape of its own (for the handles)
  const selectedRing = useMemo(() => (selected ? ringOf(selected) : null), [selected]);
  const naming_item = naming ? plan.items.find((i) => i.id === naming) : undefined;
  // while the fade slider moves, the map shows it before it is sent
  const shownPlan = useMemo(
    () => (fade !== null && plan.land.image ? { ...plan, land: { ...plan.land, image: { ...plan.land.image, fade } } } : plan),
    [plan, fade],
  );

  const design = kindOf(plan);
  const words = wordsFor(design);
  const hasGrove = plan.items.some((i) => i.role === "zone" && i.grove);
  const groups = useMemo(() => paletteFor(plan.land, design, { hasGrove, healing: HEALING_PARTNERS }), [plan.land, design, hasGrove]);
  // the slow, whole-design work reads a deferred copy: it catches up a moment after the map has already changed
  const slow = useDeferredValue(plan);
  const notes = useMemo<LandNote[]>(
    () => [...notesFor(slow), ...guildGaps(slow, slow.land).map((g) => ({ id: `guild:${g.itemId}`, tone: "ask" as const, text: g.text, itemId: g.itemId }))],
    [slow],
  );
  // layers turned off for looking: only those the plan still has plants in
  const layers = useMemo(() => presentLayers(layerCounts(plan)), [plan]);
  const hideLayers = useMemo(() => hiddenSaved.filter((l) => layers.some((x) => x.id === l)), [hiddenSaved, layers]);
  const counts = useMemo(() => plantCounts(slow), [slow]);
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

  // where you are is watched only while the walk tool is open on the map
  const stopWalk = walk.stop;
  useEffect(() => {
    if (tool !== "walk" || mode !== "map") stopWalk();
  }, [tool, mode, stopWalk]);

  // plants that arrive in a layer that is turned off bring that layer back, so nothing you just made is out of sight
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set(plan.items.map((i) => i.id));
    const before = seen.current;
    seen.current = ids;
    if (!before || !hideLayers.length) return;
    const back = new Set<Layer>();
    for (const it of plan.items) {
      const l = before.has(it.id) ? undefined : layerOf(it);
      if (l && hideLayers.includes(l)) back.add(l);
    }
    if (back.size) setHiddenSaved(hiddenSaved.filter((l) => !back.has(l)));
  }, [plan.items, hideLayers, hiddenSaved, setHiddenSaved]);
  const toggleLayer = (layer: Layer, show: boolean) => {
    if (show) return setHiddenSaved(hiddenSaved.filter((l) => l !== layer));
    setHiddenSaved([...hiddenSaved.filter((l) => l !== layer), layer]);
    // a selected plant that is now out of sight is let go
    if (selected && layerOf(selected) === layer) {
      setSelectedId(null);
      setDetails(false);
    }
  };

  // On a phone the map and the tab bar are pinned under the site's bar (sticky), and the open tab's panel flows in the
  // page under them. Nothing scrolls the page when it loads: the stage's heading and its stage pills stay where they are.
  // How tall the pinned part is, so the panel below can always be brought to its own top without the page running short.
  const [stuck, setStuck] = useState(0);
  // On a short screen (a phone turned sideways, or text made large) the pinned map would leave too little room for the
  // panel under it: then the map scrolls with the page and only the tab bar stays pinned.
  const [pin, setPin] = useState(true);
  const pinRef = useRef(true);
  const tabsOnly = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stage.current;
    if (wide || mode !== "map" || !el) return;
    const read = () => {
      const h = window.innerHeight;
      const bar = siteBar();
      // the whole block as it would be pinned: the map and its line, and the tabs (inside it, or on their own)
      const tabs = pinRef.current ? 0 : (tabsOnly.current?.getBoundingClientRect().height ?? 0) + 8;
      const block = el.getBoundingClientRect().height + tabs;
      // a little give either way, so a line under the map that comes and goes never flips it back and forth
      const should = shouldPin(h, bar, block, pinRef.current, { minH: PIN_MIN_H, left: PIN_LEFT });
      if (should !== pinRef.current) {
        pinRef.current = should;
        setPin(should);
      }
      // where the pinned part ends on the screen once it has come to rest under the site's bar
      const pinnedH = should ? block : (tabsOnly.current?.getBoundingClientRect().height ?? 52) + 8;
      setStuck(Math.round(pinnedH + bar));
    };
    read();
    window.addEventListener("resize", read);
    if (typeof ResizeObserver === "undefined") return () => window.removeEventListener("resize", read);
    const ro = new ResizeObserver(read);
    ro.observe(el);
    if (tabsOnly.current) ro.observe(tabsOnly.current);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [wide, mode, pin, began]);
  /** on a phone: when the panel's top has gone up under the pinned map, bring it back to just under it. The map never moves. */
  const panelToTop = useCallback(() => {
    const el = content.current;
    // what is pinned: the whole block, or on a short screen the tabs alone
    const pin = pinRef.current ? stage.current : tabsOnly.current;
    if (!el || !pin || live.current.wide) return;
    const under = pin.getBoundingClientRect().bottom;
    const top = el.getBoundingClientRect().top;
    if (top < under - 1) window.scrollBy({ top: top - under, behavior: "auto" });
  }, []);
  // a design that begins here (bare land, or the books' layout) puts the map where the two cards stood: the view and the
  // focus go to the map and the first step under it, not to the middle of a page that is gone
  const beginning = useRef(false);
  useEffect(() => {
    if (!began || !beginning.current) return;
    beginning.current = false;
    // two frames: by then it is settled whether the map is pinned
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const head = document.getElementById("first-step") ?? document.getElementById("sel-empty") ?? document.querySelector<HTMLElement>("main h1");
        // outright, not in a glide: the page may still be gliding to the button that was pressed
        const at = (block: ScrollLogicalPosition) => ({ block, behavior: "instant" as ScrollBehavior });
        (live.current.wide ? mapTop : stage).current?.scrollIntoView(at("start"));
        if (pinRef.current) panelToTop();
        // the land first: on a short phone the first step shows its beginning under it
        else head?.scrollIntoView(at("nearest"));
        if (head) focusTitle(head);
      }),
    );
  }, [began, panelToTop]);

  // the right rail's tab opens at its own top
  useEffect(() => {
    railBody.current?.scrollTo?.({ top: 0 });
  }, [sideTab]);
  // lane 4: in full screen on a wide screen the tabs beside the map share one box that scrolls with the tools and the
  // palette under them: a thing selected, or a tab chosen, brings the tabs up under the line at the box's top, so what
  // changed is in sight and not somewhere above
  useEffect(() => {
    const tabs = fullTabs.current;
    const box = tabs?.closest<HTMLElement>("aside[data-wr-full-slot]");
    if (!tabs || !box || !live.current.wide) return;
    const held = box.querySelector<HTMLElement>("[data-design-status-full]")?.getBoundingClientRect().height ?? 0;
    const top = tabs.getBoundingClientRect().top - box.getBoundingClientRect().top;
    // only when the tabs are not already where they can be read: above the line held at the top, or low in the box
    if (top < held || top > box.clientHeight / 2) box.scrollTo({ top: box.scrollTop + top - held - 8 });
  }, [selectedId, sideTab, detailsAsked]);

  /**
   * lane 4: on a short phone screen the map scrolls with the page, so a tool chosen in the panel below it would leave the map
   * above the screen, and the person would have to find it again before the first tap. The app brings the map and the line
   * under it (with Done) to just below the site's bar instead. Nothing moves when they are already in sight.
   */
  const fullRef = useRef(full);
  fullRef.current = full;
  /**
   * ME-13: on a wide screen, how far down the page the map starts, so the whole land and its zoom row fit the first screen
   * whatever stands above it (the stages' line, a bar of ways to look that wraps at 1280). Read once the page is laid out,
   * when the fonts arrive and when the window changes size, and again when something above it comes or goes: the private
   * link's card on a new design, Today for someone back after a while, a notice. A design that has only now begun has no map
   * before that, so it is read then too.
   * The map never changes size under a person's hand. The line above it, which grows with a tool, a message or Undo, counts as
   * tall as its words at rest would be at this width (data-design-rest, never seen): read off the line itself, that height was
   * wrong whenever it was read just after something had been placed. What comes or goes while a tool is on, while something is pressed or dragged, or while Start over asks, waits
   * until that is done; and a line of words more or less (who else is here) is left alone.
   */
  const [wideAbove, setWideAbove] = useState(WIDE_ABOVE);
  const readAbove = useRef(() => {});
  useEffect(() => {
    if (!wide || full || mode !== "map" || !began) return;
    const EXACT = 2;
    let raf = 0;
    // `least`: how many pixels more or less are worth a new size
    let least = Infinity;
    const read = (px: number) => {
      least = Math.min(least, px);
      window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(() => {
        const el = mapTop.current;
        const worth = least;
        least = Infinity;
        if (!el) return;
        const line = document.querySelector<HTMLElement>("[data-design-status]");
        const lineH = line?.offsetHeight ?? 0;
        const rest = line?.querySelector<HTMLElement>("[data-design-rest]")?.offsetHeight ?? lineH;
        const top = Math.round(el.getBoundingClientRect().top + window.scrollY - lineH + rest);
        if (top > 0) setWideAbove((was) => (Math.abs(was - top) > worth ? top : was));
      });
    };
    const exact = () => read(EXACT);
    let held = false;
    let missed = false;
    const changed = () => {
      if (live.current.tool !== "select" || askingRef.current) return;
      if (held) missed = true;
      else read(40);
    };
    // nothing pressed or dragged has the map change its size under it: what came meanwhile is read once it is let go
    const press = () => void (held = true);
    const letGo = () => {
      held = false;
      if (missed) changed();
      missed = false;
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("pointerup", letGo, true);
    window.addEventListener("pointercancel", letGo, true);
    exact();
    void document.fonts?.ready.then(exact);
    window.addEventListener("resize", exact);
    // whatever comes or goes above the map changes the height of the page it stands in
    const page = mapTop.current?.closest(".wr-shell");
    const seen = typeof ResizeObserver === "undefined" || !page ? null : new ResizeObserver(changed);
    if (page) seen?.observe(page);
    readAbove.current = changed;
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", exact);
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("pointerup", letGo, true);
      window.removeEventListener("pointercancel", letGo, true);
      seen?.disconnect();
      readAbove.current = () => {};
    };
  }, [wide, full, mode, began]);
  // a tool put down, or Start over answered: what came or went meanwhile is read now
  useEffect(() => {
    if (tool === "select" && !asking) readAbove.current();
  }, [tool, asking]);
  const mapToSight = useCallback(() => {
    const el = stage.current;
    // full screen holds the map, its line and Done in its own layer, with no site's bar: the page is left where it is
    if (!el || live.current.wide || pinRef.current || fullRef.current) return;
    const bar = siteBar();
    const r = el.getBoundingClientRect();
    if (r.top >= bar && r.bottom <= window.innerHeight) return;
    window.scrollBy({ top: r.top - bar - 4, behavior: "auto" });
  }, []);

  // a tool that starts shows its own buttons at the top of the panel, never scrolled out of sight; on a short screen, where
  // the map is not pinned, it shows the map and its line instead
  useEffect(() => {
    if (tool === "select" || tool === "place" || fullRef.current) return;
    if (pinRef.current || live.current.wide) panelToTop();
    else mapToSight();
  }, [tool, panelToTop, mapToSight]);

  /* ---------- selecting: the details come where the person can see them ---------- */

  const prevSel = useRef<string | null>(null);
  // a selection made from a panel (a child's corner just added) or brought back on load only rings the thing on the
  // pinned map: on a phone it does not lift a sheet over the panel the person is working in
  const quiet = useRef(false);
  const selectQuietly = useCallback((id: string | null) => {
    quiet.current = true;
    setSelectedId(id);
  }, []);
  useEffect(() => {
    if (selectedId === prevSel.current) return;
    prevSel.current = selectedId;
    const hush = quiet.current;
    quiet.current = false;
    writeRemembered(selKey(plan.id), selectedId);
    if (!selectedId) return;
    if (live.current.wide) setSideTab("details");
    else if (!hush) setDetails(true);
  }, [selectedId, plan.id, setSideTab]);
  // what was selected when this browser tab last looked comes back, if it is still there
  const restored = useRef<string | null>(null);
  useEffect(() => {
    if (restored.current === plan.id) return;
    restored.current = plan.id;
    const id = readRemembered(selKey(plan.id), isStr);
    if (id && plan.items.some((i) => i.id === id)) selectQuietly(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.id]);
  // a selected thing that went away (removed here, by the other person, or by undo) lets its sheet go
  useEffect(() => {
    if (selectedId && !selected) {
      setSelectedId(null);
      setDetails(false);
    }
  }, [selectedId, selected]);
  // lane 4 (CP-F9): beside the map in full screen on a wide screen, the first Escape lets go of the thing selected, a step
  // back of one level as the phone's sheet is, and only the next closes full screen. What closes first on its own Escape
  // (a dialog, More's menu, a name card, the question to start over) has taken the press already; focus that was in the
  // panel that goes away comes back to the thing's spot on the map
  useEffect(() => {
    if (!full || !wide || !selectedId || tool !== "select") return;
    const id = selectedId;
    const onKey = (e: KeyboardEvent) => {
      // an input method's Escape (ending a composition) is the input method's
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest("dialog, [role=dialog]") || document.querySelector("dialog[open]")) return;
      // Escape while typing in the thing's own fields first leaves the field, which keeps what was typed, and stops there:
      // letting go of the thing (or closing full screen) took the field away before it could keep it, and a field moved
      // or taken away is never left (the read of PR 101: a name typed and Escape, and the old name stayed)
      if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) {
        e.preventDefault();
        t.blur();
        return;
      }
      e.preventDefault();
      setSelectedId(null);
      setDetails(false);
      window.requestAnimationFrame(() => {
        const a = document.activeElement;
        if (a && a !== document.body && a.isConnected) return;
        document.querySelector<SVGGElement>(`[data-hit="${id.replace(/["\\]/g, "\\$&")}"]`)?.focus({ preventScroll: true });
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full, wide, selectedId, tool]);

  const setPhoneTab = useCallback(
    (t: PhoneTab) => {
      setPhoneTabRaw(t);
      // a tab tapped while a thing's sheet is open means the tab: the sheet steps aside, the thing stays selected
      setDetails(false);
      // a tab opens at its own top, just under the pinned map; the map itself never moves
      window.requestAnimationFrame(panelToTop);
    },
    [setPhoneTabRaw, panelToTop],
  );

  // "What is it?" closing offers the tree's guild, quietly and once. The plan may arrive a moment after the sheet closes, so it waits a little.
  const wasNaming = useRef<string | null>(null);
  const [justNamed, setJustNamed] = useState<string | null>(null);
  useEffect(() => {
    const before = wasNaming.current;
    wasNaming.current = naming;
    if (before && !naming) setJustNamed(before);
  }, [naming]);
  useEffect(() => {
    if (!justNamed) return;
    const it = plan.items.find((i) => i.id === justNamed);
    const ready = !!it && !!it.plantId && !isOpenLibrary(it) && isGuildCenter(it) && !!guildFor(it, plan.land, { items: plan.items }) && !plan.items.some((o) => o.companionOf === it.id);
    if (ready) {
      setOffer(justNamed);
      setJustNamed(null);
      return;
    }
    const t = window.setTimeout(() => setJustNamed(null), 1500);
    return () => window.clearTimeout(t);
  }, [justNamed, plan]);
  const offered = offer ? plan.items.find((i) => i.id === offer) : undefined;
  const offerLive = !!offered && !plan.items.some((o) => o.companionOf === offered.id);
  const growsItem = growsHere ? plan.items.find((i) => i.id === growsHere && i.role === "garden") : undefined;
  const guildItem = guildId ? plan.items.find((i) => i.id === guildId) ?? null : null;
  const openGuild = (item: Item) => {
    setOffer(null);
    setGuildId(item.id);
  };

  /**
   * add one thing; it is selected and welcomed with a short gold halo. `quiet`, asked once the server has answered, says
   * the person has gone on since (a late answer): then it is selected without lifting its sheet over what they are doing
   */
  const addItem = useCallback(
    async (item: ReturnType<typeof singleItem>, quiet?: () => boolean) => {
      if (!item) return null;
      const r = await designAct({ step: "item.add", item });
      if (r?.id) {
        if (quiet?.()) selectQuietly(r.id);
        else setSelectedId(r.id);
        if (item.at) setWelcome({ id: r.id, n: Date.now() });
      }
      return r;
    },
    [designAct, selectQuietly],
  );

  /**
   * Add one thing, and never a second for want of an answer. No answer is not a no: the server may have kept it before the
   * line dropped, so the design is asked for it, at once and again before the next one of its `kind` is sent. It is the one
   * sent only when it is new and is what this person sent in every way they chose (./sent.ts): in doubt, one more is sent, for
   * two can be seen and undone and one that was dropped cannot. `anywhere`: the next one is the same thing wherever it is put
   * (the family grove, a remembrance tree); otherwise only the same request made again is, and any other is a new one.
   * One found stands as one just placed does: it is chosen, welcomed, and Undo takes it back.
   */
  const addSurely = useCallback(
    async (kind: string, item: ReturnType<typeof singleItem>, quiet: () => boolean, anywhere = false) => {
      if (!item) return null;
      const kept = async (sent: { before: Set<string>; item: ItemIn }) => {
        const was = live.current.plan;
        await refreshRef.current.refresh();
        const now = live.current.plan === was ? await nextPlan(was, 400) : live.current.plan;
        const it = now.items.find((i) => !sent.before.has(i.id) && isWhatISent(sent.item, i, refreshRef.current.seat));
        if (!it) return null;
        refreshRef.current.clearError();
        if (quiet()) selectQuietly(it.id);
        else setSelectedId(it.id);
        if (it.at) setWelcome({ id: it.id, n: Date.now() });
        setUndo({ said: saidFor({ step: "item.add", item: sent.item }, []), plan: { added: [it.id], removed: [], changed: [], ties: [] }, at: Date.now() });
        setUndoFresh(true);
        return { id: it.id };
      };
      const last = lost.current.get(kind);
      if (last && (anywhere || sameRequest(last.item, item))) {
        const found = await kept(last);
        lost.current.delete(kind);
        if (found) return found;
      }
      const now = { before: new Set(live.current.plan.items.map((i) => i.id)), item };
      const sent = (await addItem(item, quiet)) ?? (await kept(now));
      if (!sent) lost.current.set(kind, now);
      return sent;
    },
    [addItem, nextPlan, selectQuietly],
  );

  /** place something, but ask first when the spot is past the land's line */
  const guard = useCallback((points: Point[], run: () => Promise<unknown>) => {
    const land = live.current.plan.land;
    if (points.some((p) => pastTheLine(land, p))) {
      setPastLine({ run });
      setDetails(false);
      setSaid("");
      return;
    }
    setPastLine(null);
    void run();
  }, []);

  /** place what the palette holds at a point: a plant, a place or a food forest layer */
  const putChoice = useCallback(
    async (c: Choice, at: Point, p: Plan): Promise<boolean> => {
      if (c.kind === "gift" || c.kind === "line") return false;
      const still = thisTurn();
      const late = () => goneOn(still);
      if (c.kind === "layer") {
        const named = c.plantId ? plantById(c.plantId) : undefined;
        const item = named ? { ...layerPlantItem(c.layer, at, named.name), plantId: named.id } : layerPlantItem(c.layer, at);
        const r = await addItem(item, late);
        if (r?.id && named) setSaid(`Placed ${plantWord(named)}. Tap the land again for another, or press Done.`);
        else if (r?.id) {
          // "What is it?" asks once for a run of the same layer; the next ones wait to be named in their details
          if (late()) setSaid("Placed. Name it in its details whenever you like.");
          else if (asked.current !== c.layer) {
            asked.current = c.layer;
            setNaming(r.id);
            setSaid("Placed. Say what it is, or name it later.");
          } else setSaid("Placed another. Name it in its details whenever you like, or tap the land for one more.");
        }
        return !!r;
      }
      if (c.kind === "shape") return false;
      // lane 4: a home of a chosen look (Custom features) is a house that looks so from the start
      const item = c.kind === "place" ? placeChoiceItem(c, at, p) : singleItem(c, at, p);
      // what is placed once is not placed again while its answer is on the way, and the palette lets it go once it stands,
      // whatever tool is on by then: held on to, the next tap with Place would stand a second one
      const once = (c.kind === "plant" && !!c.remembrance) || (c.kind === "place" && !!c.grove);
      if (once && placingOnce.current) {
        setSaid("One moment. I am still placing the first one.");
        return false;
      }
      const isGrove = (x: Choice | null) => x?.kind === "place" && !!x.grove;
      const place = async () => {
        if (!once) return addItem(item, late);
        placingOnce.current = c;
        try {
          return await addSurely(isGrove(c) ? "grove" : "remembrance", item, late, true);
        } finally {
          placingOnce.current = null;
        }
      };
      const r = await place();
      // the design has its grove already (the other partner's, or one added from the list): said by the map, and the palette lets it go
      if (!r && isGrove(c) && (refreshRef.current.error === "has-grove" || live.current.plan.items.some((i) => i.grove))) {
        lost.current.delete("grove");
        setChoice((now) => (isGrove(now) ? null : now));
        if (still()) setTool("select");
        refreshRef.current.clearError();
        setSaid(TROUBLE["has-grove"]);
        return false;
      }
      if (r && once) setChoice((now) => (now === c || (isGrove(c) && isGrove(now)) ? null : now));
      // a remembrance tree is placed once: the palette lets it go, and the tree stays selected
      if (r && c.kind === "plant" && c.remembrance) {
        if (still()) setTool("select");
        setSaid(p.kind === "land" ? REMEMBRANCE.doneLand : REMEMBRANCE.done);
        return true;
      }
      // lane GROVE: a design has one family grove, so the palette lets it go once it is placed
      if (r && c.kind === "place" && c.grove) {
        if (still()) setTool("select");
        setSaid("Placed the family grove.");
        return true;
      }
      if (r) setSaid(`Placed ${(item?.label ?? "it").replace(/^A(n?) /, "a$1 ")}. Tap the land again for another, or press Done.`);
      if (r?.id && c.kind === "place" && c.role === "garden") setGrowsHere(r.id);
      return !!r;
    },
    [addItem, addSurely, setTool, thisTurn, goneOn],
  );

  const onMapLand = useCallback(
    async (raw: Point) => {
      const { tool: t, choice: c, plan: p, rowStart: rs, scalePins: pins2, draw: pts, stamp: st } = live.current;
      const at = clampPoint(raw, p.land);
      setPastLine(null);
      setDropAsk(false);
      if (t === "select") {
        setCorner(null);
        setDetails(false);
        return setSelectedId(null);
      }
      if (t === "talk") return setDraft({ at });
      // lane 4: the drawing layer and the handles take their own taps; a tap that still reaches the land does nothing
      if (t === "shape" || t === "reshape") return;
      if (t === "scale") {
        if (pins2.length >= 2) return setSaid("Both pins are down. Say how far apart they are, or start over.");
        setScalePins([...pins2, at]);
        return setSaid(`Pin ${pins2.length + 1} is down.`);
      }
      if (t === "boundary") {
        if (p.land.boundary && !live.current.fresh) return setCorner(null);
        const next = cornerAdd(pts, at);
        setDraw(next);
        return setSaid(`Corner ${next.length} added.`);
      }
      if (t === "line") {
        const next = addPoint(pts, at);
        setDraw(next);
        return setSaid(next.length === pts.length ? "That is as many points as one line can have. Finish the line." : `Point ${next.length} added.`);
      }
      if (t === "walk") {
        live.current.walk.onTap(at);
        return;
      }
      if (t === "corner") {
        const item = cornerItem(live.current.cornerName, at, p.land);
        if (!item) return setSaid("Type their name first, then tap the map.");
        return guard([at], async () => {
          const still = thisTurn();
          const r = await addItem(item, () => goneOn(still));
          if (r) {
            if (still()) {
              setTool("select");
              setCornerName("");
            }
            setSaid(`${item.label} is on the map. Drag it to move it, or change its size in its details.`);
          }
        });
      }
      if (t === "stamp") {
        const item = st ? copyItem(st, at, p.land) : null;
        if (!item) return;
        return guard([at], async () => {
          const r = await designAct({ step: "item.add", item });
          if (r) setStamped((n) => n + 1);
          if (r?.id) setWelcome({ id: r.id, n: Date.now() });
        });
      }
      // a child's tree brings its own tree when the palette holds nothing or something else, so it is never turned away
      if (t === "child") {
        const tree = c?.kind === "plant" && plantsFor("child-tree", p.land).some((x) => x.id === c.plantId) ? c : { kind: "plant" as const, role: "child-tree" as ItemRole, plantId: plantsFor("child-tree", p.land)[0]?.id ?? "" };
        return guard([at], async () => {
          const still = thisTurn();
          const called = childName.current;
          const r = await addItem(childItem(tree, called, at, p), () => goneOn(still));
          // a name typed since is the next child's
          if (r && childName.current === called) {
            childName.current = "";
            setChildKey((k) => k + 1);
          }
        });
      }
      if (!c) return setSaid("Choose something from the palette first.");
      if (t === "place") return guard([at], () => putChoice(c, at, p));
      if (t === "area" && c.kind === "place" && c.role === "zone") return showArea(at, placeArea("zone", p.land));
      if (!isPlantChoice(c)) return setSaid("Rows and areas are for plants. Choose a plant first.");
      if (t === "row") {
        if (!rs) {
          setRowStart(at);
          return setSaid("Now tap where the row ends.");
        }
        return guard([rs, at], async () => {
          const still = thisTurn();
          // its start is let go as it is sent, so the next tap begins the next row; a row that was not kept has it back
          setRowStart(null);
          live.current.rowStart = null;
          const r = await addItem(rowItem(c, rs, at, p), () => goneOn(still) || !!live.current.rowStart);
          if (!r && still()) setRowStart((now) => now ?? rs);
        });
      }
      if (t === "area") return showArea(at, areaDefault(c.role, p.land));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [addItem, putChoice, guard, designAct],
  );

  const onMapItem = useCallback((id: string, tapped?: Point) => {
    const { tool: t, plan: p } = live.current;
    if (t === "talk") {
      // about the thing, at the spot the finger chose (the note is pinned to the thing's middle unless "this spot" is picked)
      const it = p.items.find((i) => i.id === id);
      const at = tapped ? clampPoint(tapped, p.land) : it?.at;
      if (at) setDraft({ at, itemId: id });
      return;
    }
    // A placing tool sends a tap on a thing to the land (EditorMap's itemTap: a shrub goes under a canopy tree), so this
    // is reached by a tool that does not place, or from outside the map. It selects the thing and puts that tool away.
    if (t !== "select") {
      const it = p.items.find((i) => i.id === id);
      setTool("select");
      setRowStart(null);
      setAreaAt(null);
      setStamp(null);
      setPastLine(null);
      setSaid(`Selected ${it?.label ?? "it"}. Placing is off now: choose Place again to go on.`);
    }
    setSelectedId(id);
    // each tap asks for the details, even of the thing already selected: in full screen they are brought into sight
    setDetailsAsked((n) => n + 1);
    if (!live.current.wide) setDetails(true);
  }, []);

  // a line moves by its first point: the plan moves every point with it
  const onMove = useCallback(
    (id: string, to: { at: Point; row?: Point }) => {
      const it = live.current.plan.items.find((i) => i.id === id);
      // a shape of its own moved so that part of it is past the line is said, as fitToLine says it when the line moves
      const past = it?.outline ? reachesPast(it.outline.map((q) => ({ x: to.at.x + q.x, y: to.at.y + q.y }))) : "";
      return designAct({ step: "item.update", id, patch: { at: to.at, ...(to.row ? { row: to.row } : {}) } }, `Moved ${it?.label ?? "it"}.${past}`);
    },
    [designAct],
  );

  /** put every half-finished thing down: pins, a line being drawn, a stamp */
  const clearDrawing = () => {
    setScalePins([]);
    setDraw([]);
    setCorner(null);
    setFresh(false);
    setStamp(null);
    setStamped(0);
    setRowStart(null);
    setAreaAt(null);
    setAreaSize(null);
    setPastLine(null);
    setShapeTaps([]);
    setPicked(null);
  };
  const chooseTool = (t: Tool) => {
    const was = tool;
    setTool(t);
    setRedrawId(null);
    clearDrawing();
    // leaving a walk is said, never silent
    setSaid(was === "walk" && t !== "walk" ? "Walking the land is closed, and I stopped watching where you are. Open it again from the Land tab." : "");
    // every tool opens ready to use: a line is a path unless a creek or a swale was chosen; an area is a named area
    // unless a plant was chosen; a row, unless a plant was chosen, is a row of berry bushes (food, at a size that fits
    // a yard or a hectare), or of fruit trees, or of fence plants where the land suits no berry bush. A row drawn here
    // is the person's own, whatever its plant: it stays where it was drawn when the land's line changes
    if (t === "line" && choice?.kind !== "line") setChoice({ kind: "line", role: "path" });
    if (t === "row" && !isPlantChoice(choice)) {
      const entries = (id: string) => groups.find((g) => g.id === id)?.entries ?? [];
      const berry = entries("berries").find((e) => e.choice.kind === "plant" && e.choice.role === "berry");
      const first = berry ?? [...entries("fruit"), ...entries("fence")].find((e) => isPlantChoice(e.choice));
      if (first) setChoice(first.choice);
    }
    if (t === "area" && !isPlantChoice(choice) && !(choice?.kind === "place" && choice.role === "zone" && !choice.grove)) setChoice({ kind: "place", role: "zone" });
  };
  const endTool = () => {
    setTool("select");
    setRedrawId(null);
    clearDrawing();
    setSaid("");
    setDropAsk(false);
  };
  const choose = (c: Choice) => {
    asked.current = null;
    turn.current++;
    setChoice(c);
    clearDrawing();
    let words = "";
    setRedrawId(null);
    if (c.kind === "shape") setTool("shape");
    else if (c.kind === "line") setTool("line");
    else if (c.kind === "place" && c.role === "zone" && !c.grove) setTool("area");
    else if (tool === "select" || tool === "talk" || tool === "scale" || tool === "boundary" || tool === "line" || tool === "stamp" || tool === "corner") setTool("place");
    else if ((tool === "row" || tool === "area" || tool === "child") && !isPlantChoice(c)) {
      setTool("place");
      // said in the person's terms: what they chose, what happened to the tool they had, and what to do now
      const what = withThe(choiceWords(c, design));
      const why = c.kind === "layer" ? "A food forest layer goes down one plant at a time with Place" : c.kind === "place" ? "You chose a place, and places go down with Place" : "That goes down with Place";
      if (c.kind !== "gift") words = `${why}, so I switched to it. Tap the land to place ${what}. ${PLANT_TOOL[tool]} is under More tools when you want it again.`;
    }
    setSaid(words);
  };
  const showMap = () => {
    // in full screen the map is already where it is seen, and the page behind it must not move
    if (live.current.wide && !fullRef.current) mapTop.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const startLandTool = (t: "scale" | "boundary" | "walk", opts: { fresh?: boolean } = {}) => {
    setTool(t);
    clearDrawing();
    // "Draw my own" taps fresh corners even over a line that is already there
    if (t === "boundary" && opts.fresh && live.current.plan.land.boundary) setFresh(true);
    setSaid(t === "boundary" && opts.fresh && live.current.plan.land.boundary ? "Tap each corner of your land in turn. Your line stays as it is until you close the new one." : "");
    setDetails(false);
    showMap();
  };
  const startStamp = (item: Item) => {
    setTool("stamp");
    clearDrawing();
    setStamp(item);
    setDetails(false);
    setSaid("");
    showMap();
  };

  /** a next step from the gauges: open the right palette group, and choose the layer when it names one */
  const goTo = (go: GaugeGo) => {
    setMode("map");
    // the first two steps of the scale of permanence are read from the sky and the ground, not from the palette
    if (go.group === "sun") return setSunShow({ n: Date.now() });
    setShowGroup({ id: go.group, n: Date.now() });
    if (!wide) setPhoneTab("plant");
    if (go.layer) choose({ kind: "layer", role: "layer-plant", layer: go.layer });
    else if (wide) window.setTimeout(() => paletteTop.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 80);
  };

  /** a wild neighbor's home: choose "a home for wildlife" with its label, so the next tap on the map places it. A pond or a hedge points to the piece we already have. */
  const placeHome = (n: Neighbor) => {
    const a = homeAction(n);
    if (a.go) return goTo(a.go);
    setMode("map");
    setShowGroup({ id: a.group, n: Date.now() });
    choose(a.choice);
    setSaid(`Tap the map where ${n.homeLabel.toLowerCase()} should go.`);
    if (!wide) setPhoneTab("plant");
    showMap();
  };

  /** "Place a remembrance tree" on the living map opens this stage with ?place=remembrance: choose a tree for this land, marked as a remembrance, once */
  const search = useSearch();
  const { href: stageHref } = useStage();
  const [here, navigate] = useLocation();
  const handed = useRef(false);
  useEffect(() => {
    if (handed.current || new URLSearchParams(search).get("place") !== "remembrance") return;
    handed.current = true;
    // the address goes back to the stage's own, so a reload does not choose the tree again
    navigate(here, { replace: true });
    const c = remembranceChoice(plan.land);
    if (!c) return;
    setMode("map");
    setShowGroup({ id: "great", n: Date.now() });
    choose(c);
    setSaid(REMEMBRANCE.tap);
    if (!wide) setPhoneTab("plant");
    showMap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // lane 2: "Draw my own" in "What the land tells us" opens this stage with ?tool=boundary: the map, the Land tab, and the
  // line tool tapping fresh corners (over the line that is there, which stays until the new one is closed)
  const toldLine = useRef(false);
  useEffect(() => {
    if (toldLine.current || new URLSearchParams(search).get("tool") !== "boundary") return;
    toldLine.current = true;
    navigate(here, { replace: true });
    // the map shows even before the design has begun: drawing the land comes first
    setBare(true);
    setMode("map");
    if (wide) setSideTab("land");
    else setPhoneTab("land");
    startLandTool("boundary", { fresh: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  /** the corner's place is picked by a tap on the map */
  const pickCornerSpot = (name: string) => {
    setCornerName(name);
    setTool("corner");
    clearDrawing();
    setMode("map");
    setSaid("");
    showMap();
  };

  /** "Place it here": the area the soft oval showed, at the size set while placing it */
  const putArea = () => {
    const { choice: c, plan: p } = live.current;
    if (!c || !areaAt || placingArea.current === areaAt) return;
    const at = areaAt;
    const size = areaFits(areaSize, p.land);
    // a size past the land (or under the smallest) is brought inside it: the fields show what was kept, and the line says so
    const changed = fitWords(areaSize, size, p.land);
    if (changed) setAreaSize(size);
    const zone = c.kind === "place" && c.role === "zone" ? placeItem("zone", at, p) : null;
    const item = zone ? (size ? { ...zone, area: size } : zone) : isPlantChoice(c) ? areaItem(c, at, p, size ?? undefined) : null;
    guard([at], async () => {
      const still = thisTurn();
      placingArea.current = at;
      const r = await addSurely("area", item, () => goneOn(still) || (!!live.current.areaAt && live.current.areaAt !== at));
      if (placingArea.current === at) placingArea.current = null;
      if (r) {
        // an oval shown since is the next area's
        setAreaAt((now) => (now === at ? null : now));
        setSaid(`${changed ? `${changed} ` : ""}Placed. ${wide ? "Its details are beside the map" : "Its details are open below"}, and you can change its size there too.`);
      }
    });
  };

  /** "Put it here": what the palette holds, at the dot */
  const putHere = () => {
    const { choice: c, plan: p, walk: w } = live.current;
    if (!c) return setSaid("Choose something from the palette first.");
    if (c.kind === "gift" || c.kind === "line") return setSaid("Choose a plant or a place. A line is drawn on the picture.");
    const where = whereToPut(w, p.land);
    if (!where.ok) return setSaid(where.message);
    guard([where.at], () => putChoice(c, where.at, p));
  };

  /** "Add this spot to the property line": one reading, on the tap, becomes the next corner */
  const [cornerBusy, setCornerBusy] = useState(false);
  const [cornerSaid, setCornerSaid] = useState("");
  const addStandingCorner = async () => {
    const { walk: w, plan: p } = live.current;
    const still = thisTurn();
    if (!w.fit) return setCornerSaid("Tie the map to the land first: open the Land tab and choose Walk the land.");
    setCornerBusy(true);
    try {
      const r = await w.readOnce();
      // a reading can take many seconds: by now the line may be closed, or the points on the map another tool's
      if (!still() || (live.current.plan.land.boundary && !live.current.fresh)) return setCornerSaid("");
      if (!r) return setCornerSaid("I could not get a reading. Try again in the open, or tap the corner on the picture.");
      const where = whereToPut({ fit: w.fit, reading: r }, p.land);
      if (!where.ok) return setCornerSaid(where.message);
      // after the corners as they are now: some may have been tapped while I was finding you
      const next = cornerAdd(live.current.draw, where.at);
      setDraw(next);
      setCornerSaid(`Corner ${next.length} added where you stand. ${accuracyWords(r.accuracyM)}.`);
    } finally {
      setCornerBusy(false);
    }
  };

  const applyScale = async (r: ScaleResult) => {
    const land = live.current.plan.land;
    const { step, said: words } = scaleStep(land, plan.id, r);
    rememberLandBefore(plan.id, land);
    const still = thisTurn();
    const done = await designAct(step, "Set the scale of the picture.");
    if (done) {
      if (still()) endTool();
      setSaid(words);
    }
  };
  // a line that was dreamed as a flowing shape stays one while its corners are moved: a plain boundary step would make it a traced line
  const ops = useRef({
    saveBoundary: (_c: Point[]): Promise<unknown> => Promise.resolve(null),
    closeBoundary: () => {},
    changeBoundary: (_n: Point[] | null, _s: number | null) => {},
    moveGate: (_g: Point): Promise<unknown> => Promise.resolve(null),
  });
  const closeBoundary = async () => {
    const pts = live.current.draw;
    if (pts.length < 3) return;
    const trouble = lineTroubleWords(pts);
    if (trouble) return void setSaid(trouble);
    const still = thisTurn();
    const r = await designAct(tracedLineStep(pts), "Set the property line.");
    if (r) {
      // a tool taken up while the line was being kept has its own points: they stay
      if (still()) {
        setDraw([]);
        setFresh(false);
      }
      setSaid("The property line is set. Its corners are handles now: drag one to move it.");
    }
  };
  const changeBoundary = async (next: Point[] | null, select: number | null) => {
    if (!next) return;
    const trouble = lineTroubleWords(next);
    if (trouble) return void setSaid(trouble);
    const r = await designAct(editedLineStep(live.current.plan.land, next));
    if (r) setCorner(select);
  };
  ops.current = {
    // a corner moved so the line crosses itself, or leaves no room, is not sent: it goes back, and I say why
    saveBoundary: (corners: Point[]) => {
      const trouble = lineTroubleWords(corners);
      if (trouble) {
        setSaid(trouble);
        return Promise.resolve(null);
      }
      return designAct(editedLineStep(live.current.plan.land, corners), "Moved a corner of the line.");
    },
    closeBoundary: () => void closeBoundary(),
    changeBoundary: (n, s) => void changeBoundary(n, s),
    // lane 2: the gate is dragged along the line; the rules put it on the line and open the fence there
    moveGate: (g: Point) => designAct({ step: "land.set", gate: g }, "Moved the gate along the line."),
  };
  const finishLine = async () => {
    const { draw: pts, choice: c, plan: p } = live.current;
    if (!c || c.kind !== "line") return;
    const item = lineItem(c.role, pts, p);
    if (!item) return;
    const still = thisTurn();
    const r = await addItem(item, () => goneOn(still));
    if (r) {
      if (still()) {
        setDraw([]);
        setTool("select");
      }
      setSaid(`Added ${item.label}. Drag its grip on the map to move all of it.`);
    }
  };
  /* ---------- lane 4: a shape of its own ---------- */

  /** the plants a patch of its own shape can be of: those of the plant groups of the palette */
  const patchPlants = useMemo(() => groups.filter((g) => ["great", "fruit", "fence", "berries"].includes(g.id)).flatMap((g) => g.entries).filter((e) => isPlantChoice(e.choice)), [groups]);
  const patchChoice = () => {
    const key = live.current.patchKey;
    const e = patchPlants.find((x) => x.key === key) ?? patchPlants.find((x) => x.choice.kind === "plant" && x.choice.role === "berry") ?? patchPlants[0];
    return e && isPlantChoice(e.choice) ? e.choice : null;
  };
  /** what to draw again for a thing that may have a shape of its own */
  const shapeRoleOf = (it: Item): ShapeRole => (it.role === "pond" || it.role === "greywater" ? "pond" : it.role === "healing" ? "healing" : ROLE_KIND[it.role] === "plant" ? "patch" : "zone");
  /** the new thing a drawn ring makes, sized and shaped by it */
  const shapeItem = (role: ShapeRole, ring: Point[], p: Plan) => {
    const s = toOutline(ring);
    if (role === "patch") {
      const pc = patchChoice();
      const base = pc ? areaItem(pc, s.at, p, s.area) : null;
      if (!base) return null;
      // as many plants as the drawn ground holds, not its box
      const k = Math.min(1, (ringArea(s) ?? 0) / Math.max(0.01, s.area.w * s.area.h));
      return { ...base, outline: s.outline, qty: Math.max(1, Math.round(base.qty * k)) };
    }
    const placed = placeItem(role === "pond" ? "pond" : role === "healing" ? "healing" : "zone", s.at, p);
    return { ...placed, at: s.at, area: s.area, outline: s.outline };
  };
  /**
   * What a drawn shape was drawn across: the trees, homes and other things whose spot is inside it. They are kept, and
   * drawn on top of it (water and ground lie under what stands on them); the line says so, once.
   */
  const drawnOver = (ring: Point[], p: Plan, self?: string) => {
    const over = p.items.filter((i) => i.id !== self && i.at && !isLine(i.role) && i.role !== "zone" && !(i.area && ROLE_KIND[i.role] === "plant") && inPoly(i.at, ring)).map((i) => i.label);
    if (!over.length) return "";
    return ` ${cap(namesWords(over))} ${over.length === 1 ? "stands" : "stand"} inside it and ${over.length === 1 ? "is" : "are"} drawn on top. Move ${over.length === 1 ? "it" : "them"} if that is not what you meant.`;
  };
  /** " Part of it reaches past your line." when any point of a ring is past the land's own line, else "" */
  const reachesPast = (ring: Point[]) => (ring.some((q) => pastTheLine(live.current.plan.land, q)) ? " Part of it reaches past your line." : "");
  /** keep what was drawn (by a stroke, or by taps): a swale as a line, anything else as a shape, or say why not */
  const keepShape = async (drawnRaw: Point[], stroke: boolean) => {
    const { choice: c, plan: p, redrawId: again } = live.current;
    if (!c || c.kind !== "shape") return;
    // every point the hand drew is kept on the land, as a tap is
    const raw = drawnRaw.map((q) => clampPoint(q, p.land));
    // lane 4: the taps this shape was made from (or that a stroke was drawn over), as they are now. Once the server has
    // answered only those go: on a slow connection the answer comes after the person has tapped on for the next one, and
    // those taps stay, the line goes on counting them, and the shape is selected without lifting its sheet over them
    const used = live.current.shapeTaps;
    const still = thisTurn();
    const late = () => tappedOn() || goneOn(still);
    const usedFirst = (now: Point[]) => used.every((q, i) => now[i] === q);
    const tappedOn = () => {
      const now = live.current.shapeTaps;
      return (usedFirst(now) ? now.length - used.length : now.length) > 0;
    };
    const kept = (drew: string, open: boolean) => {
      const now = live.current.shapeTaps;
      const left = usedFirst(now) ? now.slice(used.length) : now;
      setShapeTaps(left);
      if (!left.length) return setSaid(`${drew} Draw another, or press Done.`);
      setSaid(`${drew} Point ${left.length}. ${open ? "Keep tapping, or press Done." : left.length >= 3 ? "Tap the first point to close the shape, or keep going." : "Keep tapping round it."}`);
    };
    if (c.role === "swale") {
      const pts = stroke ? cleanOpen(raw, LIMITS.pathPoints) : cleanTapped(raw, LIMITS.pathPoints);
      const item = pts.length >= 2 ? lineItem("swale", pts, p) : null;
      if (!item) return setSaid("That line is too short to be a swale. Draw it longer, along the contour.");
      return guard(pts, async () => {
        const r = await addItem(item, late);
        if (r) kept(`Drew ${item.label} along your line.`, true);
      });
    }
    const ring = stroke ? cleanDrawn(raw) : raw;
    const trouble = ringTrouble(ring);
    if (trouble) {
      setShapeTaps([]);
      return setSaid(RING_WORDS[trouble]);
    }
    // drawing a thing again: its new shape replaces the old, where it was drawn
    const old = again ? p.items.find((i) => i.id === again) : undefined;
    if (old?.at) {
      // the new shape goes where it was drawn: its spot and its offsets travel together, whatever the server holds now
      const s = toOutline(ring);
      const r = await designAct({ step: "item.update", id: old.id, patch: { at: s.at, outline: s.outline } }, `Drew ${old.label} again.${reachesPast(ring)}`);
      if (r && still()) {
        setTool("select");
        setRedrawId(null);
        setShapeTaps([]);
        setSelectedId(old.id);
      }
      return;
    }
    const item = shapeItem(c.role, ring, p);
    if (!item) return setSaid("Pick the plant for the patch first, beside the map.");
    guard(ring, async () => {
      const r = await addItem(item, late);
      if (r) kept(`Drew ${item.label}. Its edge follows your line.${drawnOver(ring, p)}`, false);
    });
  };
  /** the handles moved a point, added one or took one away: keep the new ring, or say why not */
  const reshape = async (ring: Point[], words: string) => {
    const it = selectedId ? live.current.plan.items.find((i) => i.id === selectedId) : undefined;
    if (!it?.at) return;
    const kept = ring.map((q) => clampPoint(q, live.current.plan.land));
    const trouble = ringTrouble(kept);
    if (trouble) return setSaid(RING_WORDS[trouble]);
    const s = toOutline(kept);
    await designAct({ step: "item.update", id: it.id, patch: { at: s.at, outline: s.outline } }, `${words}${reachesPast(kept)}`);
  };
  const shapeOps = useRef({ tap: (_p: Point) => {}, drawn: (_r: Point[]) => {}, close: () => {}, reshape: (_r: Point[], _w: string) => {} });
  shapeOps.current = {
    tap: (pt: Point) => {
      const open = live.current.choice?.kind === "shape" && live.current.choice.role === "swale";
      const next = [...live.current.shapeTaps, clampPoint(pt, live.current.plan.land)].slice(0, open ? LIMITS.pathPoints : LIMITS.outlinePoints);
      // a tap past the most points is not kept, and the line says so rather than naming the last point again
      if (next.length === live.current.shapeTaps.length)
        return setSaid(open ? "That is as many points as one line can have. Press Done." : "That is as many points as one shape can have. Tap the first point to close it.");
      setShapeTaps(next);
      setSaid(open ? `Point ${next.length}. Keep tapping, or press Done.` : next.length >= 3 ? `Point ${next.length}. Tap the first point to close the shape, or keep going.` : `Point ${next.length}. Keep tapping round it.`);
    },
    drawn: (raw: Point[]) => void keepShape(raw, true),
    close: () => void keepShape(live.current.shapeTaps, false),
    reshape: (ring: Point[], words: string) => void reshape(ring, words),
  };
  /** "Change its shape" and "Draw it again" from a thing's details: the map comes into view with the tool on */
  const startReshape = () => {
    setMode("map");
    setTool("reshape");
    clearDrawing();
    setRedrawId(null);
    setSaid("");
    setDetails(false);
    showMap();
  };
  const startRedraw = (it: Item) => {
    setMode("map");
    setChoice({ kind: "shape", role: shapeRoleOf(it) });
    setTool("shape");
    clearDrawing();
    setRedrawId(it.id);
    setSaid(`Draw ${it.label} again: round it with one finger or the mouse, or point after point.`);
    setDetails(false);
    showMap();
  };

  /** "Done": a line with enough points is kept, a property line with enough corners is closed, and one too short to keep is asked about, never thrown away silently */
  const doneTool = () => {
    const { tool: t, draw: pts, plan: p } = live.current;
    const still = thisTurn();
    // lane 4: points tapped for a shape are kept on Done when there are enough of them
    if (t === "shape") {
      const taps = live.current.shapeTaps;
      const open = live.current.choice?.kind === "shape" && live.current.choice.role === "swale";
      if (open ? taps.length >= 2 : taps.length >= 3) return void keepShape(taps, false).then(() => still() && endTool());
      return endTool();
    }
    const means = doneMeans(t, pts.length, !!p.land.boundary && !live.current.fresh);
    if (means === "finish") return void finishLine();
    if (means === "close") return void closeBoundary().then(() => still() && setTool("select"));
    if (means === "ask") return setDropAsk(true);
    endTool();
  };
  const gift = async (role: ItemRole) => {
    const r = await designAct({ step: "item.add", item: giftItem(role) });
    if (r?.id) {
      setSelectedId(r.id);
      setSaid(`Added ${choiceName({ kind: "gift", role }).toLowerCase()}. It has no spot on the land.`);
    }
  };
  const openDetails = (id: string) => {
    setSelectedId(id);
    if (wide) setSideTab("details");
    else setDetails(true);
  };
  /** the sun window note's button: a young forest garden over the young trees, with its mix, in one step */
  const growAnnuals = async () => {
    const step = growAnnualsStep(live.current.plan.items, live.current.plan.land);
    if (!step) return;
    const r = await designAct(step, "Placed a young forest garden between the young trees.");
    if (r?.id) {
      setSelectedId(r.id);
      setMode("map");
      setWelcome({ id: r.id, n: Date.now() });
      setSaid("A young forest garden is on the map between the young trees, with its mix. Its details show the sun window.");
    }
  };
  const showNote = (n: Note) => {
    if (n.itemId) setSelectedId(n.itemId);
    setMode("map");
    showMap();
  };

  const startOver = async () => {
    const r = await designAct({ step: "items.replace", items: [] }, "Started the design over. Undo brings everything back.");
    endAsk();
    if (r) {
      setRefusedReset(false);
      setSelectedId(null);
      // the map stays, empty, with Undo beside the line, and the first step it invites
      writeBare(plan.id, true);
      setBare(true);
    } else setRefusedReset(true);
  };

  /* ---------- the same functions every time, so the memoized panels are not drawn again for nothing ---------- */

  const onGo = useEvent(goTo);
  const onPlaceHome = useEvent(placeHome);
  const onPickCorner = useEvent(pickCornerSpot);
  const onOpenDetails = useEvent(openDetails);
  const onGrowAnnuals = useEvent(() => void growAnnuals());
  // lane NUDGE: a Today nudge about this design opens what it names right here
  const onToday = useEvent((g: NudgeGo) => {
    if (g.stage !== "design") return false;
    if (g.gauge) goTo(g.gauge);
    else if (g.id && plan.items.some((i) => i.id === g.id)) openDetails(g.id);
    else if (g.panel === "land") (wide ? setSideTab("land") : setPhoneTab("land"));
    return true;
  });
  // a gauge or order nudge chosen on Living on it (or the returning card) is done here once the design has opened
  useEffect(() => {
    const g = takeTodayGo(plan.id);
    if (g) window.setTimeout(() => onToday(g), 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onStartNote = useEvent(() => setDraft({ at: { x: live.current.plan.land.widthM / 2, y: live.current.plan.land.depthM / 2 } }));
  const onShowNote = useEvent(showNote);
  const onStartLandTool = useEvent(startLandTool);
  const onCleared = useEvent(clearDrawing);
  const onChoose = useEvent(choose);
  const onGift = useEvent((r: ItemRole) => void gift(r));
  const onTool = useEvent(chooseTool);
  // the List view link: the map (and its full screen) goes, so focus is put on List, where the person now is
  const listAsked = useRef(false);
  const onList = useEvent(() => {
    listAsked.current = true;
    setMode("list");
  });
  useEffect(() => {
    if (mode !== "list" || !listAsked.current) return;
    listAsked.current = false;
    document.querySelector<HTMLElement>('[data-design-see-as] [aria-pressed="true"]')?.focus();
  }, [mode]);
  const onToggleLayer = useEvent(toggleLayer);
  const onShowAllLayers = useEvent(() => setHiddenSaved([]));

  /* ---------- what the map draws on top: memoized, so typing elsewhere never redraws the map ---------- */

  const w = plan.land.widthM;
  const editingLine = tool === "boundary" && !!plan.land.boundary && !fresh;
  const walkOverlay = tool === "walk" ? walk.overlay : null;
  const welcomeItem = welcome ? plan.items.find((i) => i.id === welcome.id) : undefined;
  const welcomeFoot = useMemo(() => (welcomeItem ? footOf(welcomeItem, years, plan.land.widthM, plan.land.depthM) : null), [welcomeItem, years, plan.land.widthM, plan.land.depthM]);
  /** lane 4: what a thing that may have a shape of its own shows first in its details: what it is, and its shape's buttons */
  const shapePart = (it: Item) =>
    outlineAllowed(it) && it.at && !it.grove ? (
      <div className="mb-2 flex flex-col gap-2" data-shape-part>
        {it.role === "healing" ? <p className="m-0 text-[15px]">{HEALING_PARTNERS.about}</p> : null}
        <div className="wr-btnrow">
          {it.outline ? (
            <Button variant="outline" onClick={startReshape}>
              Change its shape
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => startRedraw(it)}>
            {it.outline ? "Draw it again" : "Draw its shape"}
          </Button>
        </div>
      </div>
    ) : null;

  const overlay = useMemo(() => {
    const toolOverlay =
      tool === "scale" ? (
        <MeasurePins pins={scalePins} landW={w} />
      ) : tool === "boundary" ? (
        editingLine && plan.land.boundary ? (
          <BoundaryEditor
            corners={plan.land.boundary}
            land={plan.land}
            selected={corner}
            onSelect={setCorner}
            onCommit={(c) => ops.current.saveBoundary(c)}
            onInsert={(i) => plan.land.boundary && ops.current.changeBoundary(cornerInsert(plan.land.boundary, i), i + 1)}
            onSaid={setSaid}
            gate={plan.land.gate}
            onGate={(g) => ops.current.moveGate(g)}
          />
        ) : (
          <DraftLine points={draw} landW={w} closing onFirst={() => ops.current.closeBoundary()} firstLabel="Close the line at the first corner" />
        )
      ) : tool === "line" ? (
        <DraftLine points={draw} landW={w} smooth />
      ) : tool === "walk" ? (
        walkOverlay
      ) : tool === "shape" ? (
        <ShapeDraw
          landW={plan.land.widthM}
          landD={plan.land.depthM}
          taps={shapeTaps}
          open={choice?.kind === "shape" && choice.role === "swale"}
          onTap={(pt) => shapeOps.current.tap(pt)}
          onDrawn={(r) => shapeOps.current.drawn(r)}
          onClose={() => shapeOps.current.close()}
          label="Draw here: round the shape with one finger or the mouse, or tap point after point"
        />
      ) : tool === "reshape" && selectedRing ? (
        <ShapeHandles ring={selectedRing} landW={w} picked={picked} onPick={setPicked} onCommit={(r, words) => shapeOps.current.reshape(r, words)} />
      ) : null;
    // the suggestions a Grow card draws (a windbreak, a swale, where scent would carry) step back while the land itself is
    // being worked on: over the property line, the scale pins or a walk they only hide what the hand is reaching for
    const landWork = tool === "boundary" || tool === "scale" || tool === "walk" || (wide ? sideTab === "land" : phoneTab === "land");
    const shownMarks = landWork ? [] : Object.values(marks);
    const usual = tool === "area" && areaAt && choice ? (choice.kind === "place" && choice.role === "zone" ? placeArea("zone", plan.land) : isPlantChoice(choice) ? areaDefault(choice.role, plan.land) : null) : null;
    const ghost = usual ? (areaFits(areaSize, plan.land) ?? usual) : null;
    // a line is greeted along itself and a shape of its own along its curve, a little outside it
    const helloPath = welcomeItem?.path && welcomeItem.path.length >= 2 ? smoothPath(welcomeItem.path) : welcomeFoot?.ring ? softPath(offsetRing(welcomeFoot.ring, 1.2 * (plan.land.widthM / 100))) : undefined;
    const hello = welcome && welcomeFoot ? <Welcome key={welcome.n} at={{ x: welcomeFoot.cx, y: welcomeFoot.cy }} r={Math.max(welcomeFoot.rx, welcomeFoot.ry)} landW={w} d={helloPath} /> : null;
    if (!toolOverlay && !shownMarks.length && !(ghost && areaAt) && !hello) return undefined;
    return (
      <>
        {toolOverlay}
        {ghost && areaAt ? <AreaGhost at={areaAt} w={ghost.w} h={ghost.h} landW={w} /> : null}
        {shownMarks.length ? <SuggestionMarks marks={shownMarks} landW={w} /> : null}
        {hello}
      </>
    );
  }, [tool, scalePins, w, editingLine, plan.land, corner, draw, walkOverlay, marks, areaAt, areaSize, choice, welcome, welcomeFoot, wide, sideTab, phoneTab, fresh, shapeTaps, selectedRing, picked]);

  if (!began) {
    return (
      <div onClickCapture={() => void (beginning.current = true)}>
        <Starting
          onBare={() => {
            writeBare(plan.id, true);
            setBare(true);
          }}
        />
      </div>
    );
  }

  /* ---------- hints ---------- */

  const what = choice ? choiceWords(choice, design) : null;
  const landTool = tool === "scale" || tool === "boundary" || tool === "line" || tool === "stamp" || tool === "walk";
  // every tool says what to do next in this line, from the moment it opens; the land tools say it beside the map
  const restWords = keys
    ? "Tap something on the land. Drag it to move it, or use the arrow keys, and Shift for bigger steps."
    : "Tap something on the land to see it. Drag it to move it.";
  const hint =
    tool === "line"
      ? "Tap point after point along it. Press Done when it is drawn."
      : tool === "shape"
      ? choice?.kind === "shape" && choice.role === "swale"
        ? "Draw it along the contour with one finger or the mouse. Or tap point after point, then press Done."
        : "Draw round it with one finger or the mouse, and let go to close it. Or tap point after point, then tap the first point."
      : tool === "reshape"
      ? "Drag a point to change the shape. Tap a small round between two points to add one. Press Done when it is right."
      : landTool
      ? ""
      : tool === "child"
        ? "Give the child's name if you like, then tap the land where their tree goes."
      : tool === "select"
      ? restWords
      : tool === "talk"
        ? "Tap the land or a tree to pin a note."
        : tool === "corner"
        ? `Tap the middle of ${cornerName ? `${cornerName}'s` : "their"} corner on the map.`
        : !choice
          ? "Choose a plant or a place from the palette."
          : tool === "place"
            ? `Tap the land to place ${withThe(what ?? "")}.`
            : tool === "row"
              ? rowStart
                ? "Tap where the row ends."
                : isPlantChoice(choice)
                  ? `Tap where the row of ${what} starts. For a row of another plant, pick it in the palette.`
                  : "A row is for plants. Choose a plant from the palette first."
              : tool === "area"
                ? choice?.kind === "place" && choice.role === "zone"
                  ? "Tap the land where the area goes. A soft oval shows its place, and you set its size before you place it."
                  : `Tap the land where the area of ${what} goes. A soft oval shows its place, and you set its size before you place it.`
                : `Tap the land to plant a tree for a child.`;

  /* ---------- the line under the map: what just happened, the tool that is on, Undo and Done ---------- */

  const line = said || (tool === "select" && !wide ? "" : hint);
  // on a phone, while a tool is on, the line under the map keeps room for two lines: a longer line after a tap never
  // makes the pinned block taller, so the map does not move under the finger between taps
  const statusRow = (
    <div className={`flex flex-col gap-2 ${!wide && tool !== "select" ? "min-h-[46px] justify-center" : ""}`}>
      {pastLine ? (
        <PastLineAsk
          onYes={() => {
            const p = pastLine;
            setPastLine(null);
            void p.run();
          }}
          onNo={() => {
            setPastLine(null);
            setSaid("Then tap a spot inside your line.");
          }}
        />
      ) : null}
      <div className={`flex items-center gap-2 ${line || tool !== "select" || (undo && undoFresh) ? "" : "hidden"}`}>
        <p className="m-0 min-w-0 flex-1 text-[15px] leading-snug text-[var(--wr-ink)]" role="status" aria-live="polite">
          {tool !== "select" ? <span className="font-semibold">{TOOL_NAMES[tool]}. </span> : null}
          <span className={said ? "text-[var(--wr-river-deep)]" : "text-[var(--wr-soft)]"}>{line}</span>
        </p>
        {undo && undoFresh ? (
          <Button variant="outline" onClick={() => void doUndo()} disabled={undoing} aria-label={`Undo: ${undo.said}`}>
            <Undo2 aria-hidden size={16} />
            Undo
          </Button>
        ) : null}
        {tool !== "select" ? <Button onClick={doneTool}>Done</Button> : null}
      </div>
      {dropAsk ? (
        <div className="flex flex-col gap-2 rounded-xl border-[1.5px] border-[var(--wr-gold)] bg-[var(--wr-gold-pale)] px-3 py-2 sm:flex-row sm:items-center" data-drop-line>
          <p className="m-0 min-w-0 flex-1 text-[15px]">{tool === "line" ? "This line has only one point. Keep drawing, or let it go?" : "A property line needs at least three corners. Keep drawing, or let it go?"}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setDropAsk(false)}>Keep drawing</Button>
            <Button variant="quiet" onClick={endTool}>
              Let it go
            </Button>
          </div>
        </div>
      ) : null}
      {/* on a wide screen the area's size and Place it here sit with Done above the map, in sight after the tap */}
      {wide && tool === "area" && areaAt ? (
        <div className="flex flex-wrap items-end gap-2 rounded-xl bg-[var(--wr-card)] px-3 py-2 ring-1 ring-[var(--wr-line-strong)]">
          {areaSize ? (
            <div className="min-w-[16rem] flex-1">
              <AreaSize size={areaSize} onSize={setAreaSize} />
            </div>
          ) : null}
          <div className="wr-btnrow">
            <Button onClick={putArea}>Place it here</Button>
            <Button variant="quiet" onClick={() => setAreaAt(null)}>
              Not there
            </Button>
          </div>
        </div>
      ) : null}
      <Here />
    </div>
  );

  /* ---------- the controls a running tool needs, beside the map ---------- */

  const toolControls: ReactNode[] = [];
  if (tool === "child") toolControls.push(<ChildName key={`child-${childKey}`} into={childName} />);
  if (tool === "line" && choice?.kind === "line")
    toolControls.push(
      <LineControls key="line" name={roleLabel(choice.role).toLowerCase()} points={draw.length} onFinish={() => void finishLine()} onUndo={() => { setDraw(undoPoint(draw)); setSaid(draw.length > 1 ? `Took back the last point. ${draw.length - 1} left.` : "Took back the last point."); }} onCancel={endTool} />,
      <Segmented
        key="line-kind"
        label="What kind of line"
        value={choice.role as string}
        onChange={(role) => setChoice({ kind: "line", role: role as ItemRole })}
        options={LINE_ROLES.map((r) => ({ value: r, label: roleLabel(r) }))}
      />,
    );
  if (tool === "walk")
    toolControls.push(
      <div key="walk" className="flex flex-col gap-2">
        <WalkControls walk={walk} land={plan.land} chosen={what} onPut={putHere} onDone={endTool} />
      </div>,
    );
  if (tool === "area" && areaAt && !wide)
    toolControls.push(
      // Place it here first, right under the tabs where the thumb is; the size under it
      <div key="area" className="flex flex-col gap-2">
        <div className="wr-btnrow">
          <Button onClick={putArea}>Place it here</Button>
          <Button variant="quiet" onClick={() => setAreaAt(null)}>
            Not there
          </Button>
        </div>
        {areaSize ? <AreaSize size={areaSize} onSize={setAreaSize} /> : null}
      </div>,
    );
  if (rowStart)
    toolControls.push(
      <div key="row">
        <Button variant="quiet" onClick={() => setRowStart(null)}>
          Cancel this row
        </Button>
      </div>,
    );
  if (tool === "scale" && plan.land.image)
    toolControls.push(<ScaleControls key="scale" image={plan.land.image} pins={scalePins} hasItems={plan.items.length > 0} onApply={(r) => void applyScale(r)} onStartOver={() => setScalePins([])} onCancel={endTool} />);
  if (tool === "boundary")
    toolControls.push(
      <BoundaryControls
        key="boundary"
        drawn={draw.length}
        editing={!!plan.land.boundary && !fresh}
        replacing={fresh && !!plan.land.boundary}
        onDrawNew={() => {
          setDraw([]);
          setCorner(null);
          setFresh(true);
          setSaid("Tap each corner of your land in turn. Your line stays as it is until you close the new one.");
        }}
        onEditInstead={() => {
          setDraw([]);
          setFresh(false);
          setSaid("Drag a corner of your line to move it, or drag the gate along it.");
        }}
        corners={plan.land.boundary?.length ?? 0}
        corner={corner}
        onClose={() => void closeBoundary()}
        onUndo={() => { setDraw(undoPoint(draw)); setSaid(draw.length > 1 ? `Took back the last corner. ${draw.length - 1} left.` : "Took back the last corner."); }}
        onSoftShape={() => void designAct(softShapeStep(plan.land, plan.id), "The line is a soft shape now.")}
        onRemoveCorner={() => corner !== null && plan.land.boundary && void changeBoundary(cornerRemove(plan.land.boundary, corner), null)}
        onAddAfter={() => corner !== null && plan.land.boundary && void changeBoundary(cornerInsert(plan.land.boundary, corner), corner + 1)}
        onClear={async () => {
          const r = await designAct({ step: "land.set", boundary: null });
          if (r) clearDrawing();
        }}
        onDone={doneTool}
        onCancel={endTool}
        walk={walk.fit ? { onAdd: () => void addStandingCorner(), busy: cornerBusy, said: cornerSaid } : undefined}
      />,
    );
  if (tool === "stamp" && stamp) toolControls.push(<StampControls key="stamp" label={stamp.label} count={stamped} onDone={endTool} />);
  // lane 4: the patch's plant, and the buttons for a shape drawn point by point or being changed
  if (tool === "shape" && choice?.kind === "shape") {
    if (choice.role === "patch" && !redrawId)
      toolControls.push(
        <Select
          key="patch-plant"
          label="The plant for the patch"
          value={patchKey || (patchPlants.find((x) => x.choice.kind === "plant" && x.choice.role === "berry") ?? patchPlants[0])?.key || ""}
          onChange={(e) => setPatchKey(e.target.value)}
          options={patchPlants.map((x) => ({ value: x.key, label: x.name }))}
        />,
      );
    if (shapeTaps.length)
      toolControls.push(
        <div key="shape-taps" className="wr-btnrow">
          {choice.role !== "swale" && shapeTaps.length >= 3 ? <Button onClick={() => shapeOps.current.close()}>Close the shape</Button> : null}
          <Button variant="outline" onClick={() => { setShapeTaps(shapeTaps.slice(0, -1)); setSaid(shapeTaps.length > 1 ? `Took back the last point. ${shapeTaps.length - 1} left.` : "Took back the last point."); }}>
            Undo the last point
          </Button>
        </div>,
      );
  }
  if (tool === "reshape" && selectedRing)
    toolControls.push(
      <div key="reshape" className="wr-btnrow">
        {picked !== null && selectedRing.length > 3 ? (
          <Button variant="outline" onClick={() => { const at = picked; setPicked(null); shapeOps.current.reshape(selectedRing.filter((_, k) => k !== at), `Took away point ${at + 1}.`); }}>
            Take away this point
          </Button>
        ) : null}
        {selected ? (
          <Button variant="outline" onClick={() => startRedraw(selected)}>
            Draw it again
          </Button>
        ) : null}
      </div>,
    );
  // the quiet offers for something just placed show with its details when it is the one selected, and here otherwise
  const growsOffer = growsItem && !growsItem.mix?.length ? <GrowsHere key={growsItem.id} item={growsItem} plan={plan} onDone={() => setGrowsHere(null)} /> : null;
  const guildOffer =
    offerLive && offered ? (
      <GuildOffer name={plantById(offered.plantId) ? plantWord(plantById(offered.plantId)!) : offered.label} onOpen={() => openGuild(offered)} onDismiss={() => setOffer(null)} />
    ) : null;
  const offersHere = (id: string | undefined) => (
    <>
      {growsOffer && growsItem?.id === id ? growsOffer : null}
      {guildOffer && offered?.id === id ? guildOffer : null}
    </>
  );
  if (growsOffer && growsItem?.id !== selected?.id) toolControls.push(<div key="grows">{growsOffer}</div>);
  if (guildOffer && offered?.id !== selected?.id) toolControls.push(<div key="guild">{guildOffer}</div>);

  const toolBox = toolControls.length ? (
    <div className={`flex flex-col gap-3 ${landTool || tool === "corner" ? "rounded-2xl bg-[var(--wr-card)] px-3 py-2 ring-1 ring-[var(--wr-line-strong)] lg:p-3" : ""}`}>{toolControls}</div>
  ) : null;

  /* ---------- the pieces ---------- */

  const mapRatio = plan.land.widthM / Math.max(1, plan.land.depthM);
  // The map is as large as the room allows: on a phone the whole pinned block (picture and its zoom bar) is about
  // min(46dvh, 390px) tall; on a wide screen the window's height less all that stands above the map (wideAbove).
  // The picture's width follows from the height left over its zoom bar, and from its shape (wideMapWidth).
  const map = (
    <div ref={mapTop} className="scroll-mt-28" data-design-map>
      <div
        className="mx-auto w-full"
        style={{
          // a phone whose map is not pinned (a short screen) lets the map take the page's width, up to most of the screen's height
          maxWidth: wide
            ? wideMapWidth(wideAbove, mapRatio)
            : pin
              ? `calc((min(46dvh, 390px) - 60px) * ${mapRatio.toFixed(3)})`
              : `max(260px, calc((85dvh - 60px) * ${mapRatio.toFixed(3)}))`,
        }}
      >
        <EditorMap
          full={full}
          onFullChange={onFull}
          fullSlot={slotHost}
          plan={shownPlan}
          ground={ground}
          showLabels={labels}
          hideLayers={hideLayers}
          overlay={overlay}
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
          label={`Map of the land, ${sizeWords(plan.land)}. ${plan.items.length} items. The list view has the same design.`}
        />
      </div>
    </div>
  );

  const itemPanel = (sheet: boolean) =>
    selected ? (
      <ItemPanel
        key={selected.id}
        item={selected}
        plan={plan}
        seat={seat}
        years={years}
        notes={notes}
        taken={taken[selected.id] ?? 0}
        bare={sheet}
        wide={wide}
        onGone={() => {
          setSelectedId(null);
          setDetails(false);
        }}
        onSelect={(id) => setSelectedId(id)}
        onStamp={startStamp}
        onGuild={openGuild}
        onMarks={setMarks}
        shape={shapePart(selected)}
      />
    ) : null;

  const empty = plan.items.length === 0;
  // an empty design can still take the layout from the books, in one step that Undo can take back
  const booksButton = (
    <div className="mt-2 flex flex-col gap-1">
      <p className="m-0 text-[14px] text-[var(--wr-soft)]">{FOREST_START}</p>
      <div>
        <Button variant="quiet" onClick={() => void designAct({ step: "item.addMany", items: startLayout(plan.land, design) }, "Laid out the design from the books.")}>
          Or start from the layout in the books
        </Button>
      </div>
      <p className="m-0 text-[14px] text-[var(--wr-soft)]">{words.booksHint}</p>
    </div>
  );
  const detailsPanel = selected ? (
    <div className="flex flex-col gap-3">
      {offersHere(selected.id)}
      {itemPanel(false)}
    </div>
  ) : (
    <Card as="section" aria-labelledby="sel-empty" className="flex flex-col gap-1">
      <h2 id="sel-empty" tabIndex={-1} className="m-0 text-lg font-semibold outline-none">
        {empty ? "Your first planting" : "Nothing chosen yet"}
      </h2>
      <p className="m-0 text-[15px] text-[var(--wr-soft)]">
        {empty
          ? "Pick something to plant on the left, then tap your land where it goes. A great tree is a good first choice."
          : mode === "list"
            ? "Press Edit on an item, and its details open here."
            : "Tap a tree or a place on the map, and its details open here."}
      </p>
      {empty ? booksButton : null}
    </Card>
  );

  const growPanel = (
    <div className="flex flex-col gap-3">
      {/* lane NUDGE: one thing to consider today; what it points to on this screen opens here */}
      <TodayCard here={onToday} />
      <MemoWholeness plan={slow} onGo={onGo} />
      <MemoSun plan={slow} onMarks={setMarks} show={sunShow} />
      <AroundHome plan={slow} />
      <MemoNeighbors plan={slow} onPlace={onPlaceHome} />
      <MemoCorner plan={slow} onPickSpot={onPickCorner} onHand={setHandTo} onSelect={selectQuietly} onEdit={onOpenDetails} />
      <MemoLandNotes notes={notes} counts={counts} kind={design} onSelect={onOpenDetails} onGrowAnnuals={onGrowAnnuals} />
      <MemoTalking plan={slow} seat={seat} onStart={onStartNote} onShow={onShowNote} />
      <MemoPlantingDay />
    </div>
  );
  const landPanel = (
    <div className="flex flex-col gap-3">
      <MemoLand plan={slow} wide={wide} flat running={tool === "scale" || tool === "boundary" || tool === "walk" ? tool : null} onStart={onStartLandTool} onFadePreview={setFade} onCleared={onCleared} />
      <PlaceSummary land={slow.land} />
    </div>
  );

  const handCorner = handTo ? cornersOf(plan).find((c) => c.id === handTo) : undefined;
  const handOver = handCorner ? <ChildCorner plan={plan} corner={handCorner} onDone={() => setHandTo(null)} /> : null;

  const claimsLike = view.circle.claims.map((c) => ({ id: c.id, itemId: c.itemId, qty: c.qty, name: c.name, createdAt: c.createdAt, pending: c.pending }));

  const more = (
    // on a phone it opens upward over the map, but in full screen it sits near the top of a box that scrolls, so it opens downward there
    <Popover label="More" ariaLabel="More choices: undo, start over" icon={false} up={!wide && mode === "map" && !(full && !!slotEl)} float={!wide && full && !!slotEl}>
      <div className="flex flex-col gap-1">
        <Button variant="quiet" className="w-full !justify-start" disabled={!undo || undoing} onClick={() => void doUndo()}>
          <Undo2 aria-hidden size={16} />
          {undo ? `Undo: ${undo.said.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())}` : (undoneOnce ? "Nothing more to undo" : "Nothing to undo yet")}
        </Button>
        <Button variant="quiet" className="w-full !justify-start" onClick={(e) => ask(e.currentTarget)}>
          Start this design over
        </Button>
        {view.role === "partner" ? (
          <Link className="inline-flex min-h-11 items-center px-3 text-[15px] underline underline-offset-4" href={stageHref("settings")}>
            Settings, links and your privacy
          </Link>
        ) : null}
      </div>
    </Popover>
  );

  const seeAs = (
    <div className="flex flex-none items-center gap-2 print:hidden" data-design-see-as>
      <Segmented label="See the design as" hideLabel value={mode} onChange={setMode} options={[{ value: "map", label: "Map" }, { value: "list", label: "List" }]} className="flex-none [&_.wr-seg-btn]:!min-h-11" />
      {wide || mode === "list" ? more : null}
    </div>
  );
  const header = wide ? (
    // one line: the land in a few words, the stage's name and Map or List, so the map starts high on the page
    <header className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-0">
        <h1 className="wr-title m-0 !text-[2rem] !leading-tight">{STAGE_COPY.design.title}</h1>
        <p className="wr-eyebrow m-0">{landSummary(plan.land)}</p>
      </div>
      {seeAs}
    </header>
  ) : (
    // on a phone the title and Map or List share one short row, so the map and its tabs come on the screen sooner
    <header className="mb-2 flex flex-col gap-0.5">
      <p className="wr-eyebrow m-0 text-[12.5px] leading-tight">{landSummary(plan.land)}</p>
      <div className="flex items-center justify-between gap-3">
        <h1 className="wr-title m-0 min-w-0 !text-[1.75rem] !leading-tight">{STAGE_COPY.design.title}</h1>
        {seeAs}
      </div>
    </header>
  );

  const startOverAsk = asking ? (
    // a named group, not a dialog: nothing else is locked while it asks, so it does not promise the trap a dialog would;
    // focus comes to its safe choice, and a screen reader says the group's name and words with it
    <div
      role="group"
      aria-label="Start this design over?"
      aria-describedby="start-over-says"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          e.preventDefault();
          endAsk();
        }
      }}
    >
      <Notice tone="care" title="Start this design over?">
        <p id="start-over-says" className="m-0">
          This clears every plant and place from the design so you can begin again. Your notes stay.
        </p>
        <div className="wr-btnrow mt-3">
          <Button onClick={() => void startOver()}>Yes, start over</Button>
          <Button ref={askKeep} variant="quiet" onClick={endAsk}>
            Keep the design
          </Button>
        </div>
      </Notice>
    </div>
  ) : refusedReset && error === "has-claims" ? (
    <Notice tone="care" title={false}>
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

  const naming_sheet = (
    <Sheet open={!!naming_item} onClose={() => setNaming(null)} title="What is it?">
      {naming_item ? <WhatIsIt key={naming_item.id} item={naming_item} land={plan.land} onDone={() => setNaming(null)} /> : null}
    </Sheet>
  );
  const guildSheet = (
    <GuildSheet
      item={guildItem}
      plan={plan}
      open={!!guildItem}
      onClose={() => setGuildId(null)}
      onPlanted={(n, tree) => {
        setSelectedId(tree.id);
        setSaid(`Planted ${n} ${n === 1 ? "helper" : "helpers"} around ${tree.label}. They are on the map and in the list now.`);
      }}
    />
  );
  const composer = (
    <Sheet open={!!draft} onClose={() => setDraft(null)} title="A note on the map">
      {draft ? <NoteComposer plan={plan} at={draft.at} itemId={draft.itemId} onDone={() => setDraft(null)} /> : null}
    </Sheet>
  );

  const viewProps = {
    plan,
    ground,
    season,
    onSeason: setSeason,
    years,
    onYears: setYears,
    yearsLabel: words.years,
    labels,
    onLabels: setLabels,
    ruling: rulingOn,
    onRuling: setRulingOn,
    layers,
    hidden: hideLayers,
    onToggle: onToggleLayer,
    onShowAll: onShowAllLayers,
    partner: view.role === "partner",
  };
  const toolPicker = <MemoTools tool={tool} onTool={onTool} planId={plan.id} onList={onList} />;

  /** lane 4: full screen is open and its host is there: the editor's pieces are drawn in it, and not in their usual places */
  const inFull = full && !!slotEl && mode === "map";

  /* ---------- wide layout ---------- */

  if (wide) {
    const palette = (
      <div ref={paletteTop}>
        <MemoPalette groups={groups} choice={choice} onChoose={onChoose} onGift={onGift} layout="column" kind={design} show={showGroup} ruling={rulingOn} land={plan.land} />
      </div>
    );
    // the rails stay under the site's bar while the page moves, each with its own scroll and a soft fade at its foot
    const rail = (
      <div className="sticky top-24 flex h-[calc(100dvh-7rem)] flex-col gap-3 print:hidden" data-design-rail="right">
        {/* the tabs stay put; only what is under them scrolls */}
        <TabBar tabs={SIDE_TABS} value={sideTab} onChange={setSideTab} label="Beside the map" look="rail" idBase="side" className="flex-none" />
        <ScrollFade bodyRef={railBody} className="pb-6 pr-1">
          <MovableSpot box={panelsBox}>
            <TabPanels tabs={SIDE_TABS} value={sideTab} idBase="side" panels={{ details: detailsPanel, land: landPanel, grow: growPanel }} />
          </MovableSpot>
        </ScrollFade>
      </div>
    );
    const cols = "lg:grid-cols-[208px_minmax(0,1fr)_296px] xl:grid-cols-[236px_minmax(0,1fr)_330px]";
    return (
      <DesignActContext.Provider value={designAct}>
        <div className="wr wr-design-wide mx-auto w-full max-w-[1680px] px-4 pb-14 pt-2 xl:px-6">
          {header}
          {startOverAsk && !inFull ? <div className="mb-3">{startOverAsk}</div> : null}
          {mode === "map" ? (
            <div className={`grid grid-cols-[236px_minmax(0,1fr)_330px] ${cols} items-start gap-4 xl:gap-5`}>
              {inFull ? (
                <div data-design-rail="left" />
              ) : (
                <div className="sticky top-24 flex h-[calc(100dvh-7rem)] flex-col print:hidden" data-design-rail="left">
                  <ScrollFade className="pb-6 pr-1">
                    <div className="flex flex-col gap-3">
                      <MovableSpot box={paletteBox}>
                        {toolPicker}
                        {palette}
                      </MovableSpot>
                    </div>
                  </ScrollFade>
                </div>
              )}
              <div className="flex min-w-0 flex-col gap-3">
                {inFull ? null : (
                  <div className="print:hidden">
                    <MemoView {...viewProps} look="bar" />
                  </div>
                )}
                {/* what just happened, the tool that is on, Undo and Done: above the map, and held under the site's bar when the
                    page is scrolled down to a tool's own buttons under the map, so it is always in sight (lane 4). In full
                    screen it lives in the layer instead, and nothing of it is left here */}
                {inFull ? null : (
                  <div className="sticky top-[var(--bar)] z-10 -mx-2 bg-[var(--wr-paper)] px-2 print:hidden" data-design-status>
                    {/* how tall the line's words are at rest, for the map's size: drawn by the style sheet, so no one sees, hears or finds them */}
                    <div className="wr-rest-line" data-design-rest aria-hidden="true" data-words={restWords} />
                    <MovableSpot box={statusBox}>{statusRow}</MovableSpot>
                  </div>
                )}
                {map}
                {inFull || !toolBox ? null : (
                  <div className="print:hidden">
                    <MovableSpot box={toolsBox}>{toolBox}</MovableSpot>
                  </div>
                )}
              </div>
              {inFull ? <div data-design-rail="right" /> : rail}
              {/* full screen: the line and Done first, a running tool's buttons, then the tabs beside the map (Details first, so
                  a thing tapped shows at once), the tools and the palette, and how the map looks */}
              {inFull && slotEl
                ? createPortal(
                    <>
                      {startOverAsk}
                      {/* held at the top of the box while the rest scrolls under it, so Done and what just happened stay in sight */}
                      <div className="sticky top-0 z-10 -mx-1 -mt-1 bg-[var(--wr-paper)] px-1 pt-1" data-design-status-full>
                        <MovableSpot box={statusBox} />
                      </div>
                      {toolBox ? <MovableSpot box={toolsBox} /> : null}
                      <div ref={fullTabs} className="flex flex-col gap-3" data-design-rail="full">
                        <TabBar tabs={SIDE_TABS} value={sideTab} onChange={setSideTab} label="Beside the map" look="rail" idBase="side" className="flex-none" end={more} />
                        <MovableSpot box={panelsBox} />
                      </div>
                      <MovableSpot box={paletteBox} />
                      <MemoView {...viewProps} look="panel" />
                    </>,
                    slotEl,
                  )
                : null}
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)_330px] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_296px] xl:grid-cols-[minmax(0,1fr)_330px] xl:gap-5">
              <div className="min-w-0">
                <ListView plan={plan} claims={claimsLike} selectedId={selected?.id ?? null} onEdit={openDetails} />
              </div>
              {rail}
            </div>
          )}
          {composer}
          {naming_sheet}
          {guildSheet}
          {handOver}
          {/* each piece drawn once, into its box; the box is wherever its spot above is drawn (after the spots, so it is in place before the piece measures itself) */}
          {statusBox && mode === "map" ? createPortal(statusRow, statusBox) : null}
          {toolsBox && mode === "map" && toolBox ? createPortal(toolBox, toolsBox) : null}
          {panelsBox ? createPortal(<TabPanels tabs={SIDE_TABS} value={sideTab} idBase="side" panels={{ details: detailsPanel, land: landPanel, grow: growPanel }} />, panelsBox) : null}
          {paletteBox && mode === "map" ? createPortal(<>{toolPicker}{palette}</>, paletteBox) : null}
        </div>
      </DesignActContext.Provider>
    );
  }

  /* ---------- phone layout ---------- */

  const plantPanel = (
    <div className="flex flex-col gap-3">
      {empty ? (
        <Card tone="gold" as="section" aria-labelledby="first-step" className="flex flex-col gap-1 !p-3">
          <h2 id="first-step" tabIndex={-1} className="m-0 text-lg font-semibold outline-none">
            Your first planting
          </h2>
          <p className="m-0 text-[15px]">Pick something below, then tap your land where it goes. A great tree is a good first choice.</p>
          {booksButton}
        </Card>
      ) : null}
      {toolPicker}
      {tool === "select" ? <p className="m-0 text-sm text-[var(--wr-soft)]">{hint}</p> : null}
      <div ref={paletteTop} className="scroll-mt-20">
        <MemoPalette groups={groups} choice={choice} onChoose={onChoose} onGift={onGift} layout="strip" kind={design} show={showGroup} ruling={rulingOn} land={plan.land} />
      </div>
    </div>
  );

  return (
    <DesignActContext.Provider value={designAct}>
      <div className={`wr mx-auto w-full max-w-[44rem] overflow-x-clip px-4 pt-4 ${mode === "map" ? "" : "pb-24"}`}>
        {header}
        {mode === "map" ? (
          <>
            {/* pinned under the site's bar: the map, the line that says what is happening, and the tabs. The page scrolls under them. */}
            {/* on a short screen the map and its line scroll with the page, and only the tabs are pinned */}
            <div
              ref={stage}
              data-design-pinned={pin ? "" : undefined}
              data-design-unpinned={pin ? undefined : ""}
              className={`${pin ? "sticky top-[var(--bar)] z-20" : "relative"} -mx-4 flex flex-col gap-2 bg-[var(--wr-paper)] px-4 pb-2 pt-1`}
            >
              {map}
              {inFull ? null : (
                <div className="print:hidden">
                  <MovableSpot box={statusBox}>{statusRow}</MovableSpot>
                </div>
              )}
              {pin && !inFull ? <TabBar barRef={tabBar} tabs={PHONE_TABS} value={phoneTab} onChange={setPhoneTab} label="The design" look="bar" idBase="phone" end={more} className="print:hidden" /> : null}
              {pin ? <div aria-hidden className="pointer-events-none absolute inset-x-0 top-full h-3 bg-gradient-to-b from-[var(--wr-paper)] to-transparent" /> : null}
            </div>
            {pin || inFull ? null : (
              <div ref={tabsOnly} data-design-tabs-pinned className="sticky top-[var(--bar)] z-20 -mx-4 bg-[var(--wr-paper)] px-4 pb-2 pt-1 print:hidden">
                <TabBar barRef={tabBar} tabs={PHONE_TABS} value={phoneTab} onChange={setPhoneTab} label="The design" look="bar" idBase="phone" end={more} />
                <div aria-hidden className="pointer-events-none absolute inset-x-0 top-full h-3 bg-gradient-to-b from-[var(--wr-paper)] to-transparent" />
              </div>
            )}
            <DetailSheet
              floor={sheetFloor}
              open={details && !!selected}
              title={selected ? cap(selected.label) : "Details"}
              height={sheetHeight}
              onHeight={setSheetHeight}
              anchor={tabBar}
              onClose={() => {
                setDetails(false);
                setSelectedId(null);
              }}
            >
              {selected ? (
                <div className="flex flex-col gap-3">
                  {offersHere(selected.id)}
                  {itemPanel(true)}
                </div>
              ) : null}
            </DetailSheet>
            {/* the open tab's panel simply flows in the page: no box of its own, nothing cut off. It is always at least tall
                enough to be brought to its own top under the pinned map, so switching tabs never moves the map. */}
            {/* anything brought into view here (by a tap, by the keyboard) stops below the pinned map, never under it */}
            {/* full screen on a phone: under the map, the line and Done first, a running tool's buttons, then the tabs and their panels */}
            {inFull && slotEl
              ? createPortal(
                  <>
                    {startOverAsk}
                    {/* held at the top of the box while the rest scrolls under it, so Done and what just happened stay in sight */}
                    <div className="sticky top-0 z-10 -mx-1 -mt-1 bg-[var(--wr-paper)] px-1 pt-1" data-design-status-full>
                      <MovableSpot box={statusBox} />
                    </div>
                    {toolBox ? <MovableSpot box={toolsBox} /> : null}
                    <TabBar barRef={tabBar} tabs={PHONE_TABS} value={phoneTab} onChange={setPhoneTab} label="The design" look="bar" idBase="phone" end={more} />
                    <MovableSpot box={panelsBox} />
                  </>,
                  slotEl,
                )
              : null}
            {inFull ? null : (
            <div
              ref={content}
              data-design-panels
              className="flex min-w-0 flex-col gap-3 pb-24 pt-3 [&_*]:[scroll-margin-top:var(--wr-pin)] print:hidden"
              style={{ minHeight: `calc(100dvh - ${stuck}px)`, ["--wr-pin" as string]: `${stuck + 12}px` }}
            >
              {startOverAsk}
              {/* a running tool's own buttons (Close the line, Finish the line, Use this distance...) stay right under the tabs */}
              {toolBox ? (
                <div data-design-toolbox className={tool !== "select" && tool !== "place" ? "sticky z-10 -mx-4 bg-[var(--wr-paper)] px-4 pb-1.5 pt-0 shadow-[0_8px_12px_-10px_rgba(43,36,25,0.35)]" : ""} style={tool !== "select" && tool !== "place" ? { top: stuck } : undefined}>
                  <MovableSpot box={toolsBox}>{toolBox}</MovableSpot>
                </div>
              ) : null}
              <MovableSpot box={panelsBox}>
                <TabPanels tabs={PHONE_TABS} value={phoneTab} idBase="phone" panels={{ plant: plantPanel, view: <MemoView {...viewProps} look="panel" />, land: landPanel, grow: growPanel }} />
              </MovableSpot>
            </div>
            )}
          </>
        ) : (
          <div className="flex min-w-0 flex-col gap-4">
            {startOverAsk}
            <ListView plan={plan} claims={claimsLike} selectedId={selected?.id ?? null} onEdit={openDetails} />
            <DetailSheet
              open={details && !!selected}
              title={selected ? cap(selected.label) : "Details"}
              height="full"
              onHeight={() => {}}
              anchor={tabBar}
              onClose={() => {
                setDetails(false);
                setSelectedId(null);
              }}
            >
              {itemPanel(true)}
            </DetailSheet>
          </div>
        )}
        {composer}
        {naming_sheet}
        {guildSheet}
        {handOver}
        {/* each piece drawn once, into its box; the box is wherever its spot above is drawn (after the spots, so it is in place before the piece measures itself) */}
        {statusBox && mode === "map" ? createPortal(statusRow, statusBox) : null}
        {toolsBox && mode === "map" && toolBox ? createPortal(toolBox, toolsBox) : null}
        {panelsBox && mode === "map" ? createPortal(<TabPanels tabs={PHONE_TABS} value={phoneTab} idBase="phone" panels={{ plant: plantPanel, view: <MemoView {...viewProps} look="panel" />, land: landPanel, grow: growPanel }} />, panelsBox) : null}
      </div>
    </DesignActContext.Provider>
  );
}
