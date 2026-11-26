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
import { Button, Card, Check, Notice, Page, Segmented, Sheet } from "@/components/wedding/kit";
import { TROUBLE, usePace, useWedding } from "@/components/wedding/store";
import { STAGE_COPY } from "@shared/wedding/copy";
import { areaWords, landArea } from "@shared/wedding/geometry";
import { accuracyWords } from "@shared/wedding/walk";
import { layerCounts, layerOf, plantCounts, plantsFor, type LandNote } from "@shared/wedding/land";
import { guildFor, guildGaps, isGuildCenter, isOpenLibrary } from "@shared/wedding/guilds";
import { plantById, plantWord } from "@shared/wedding/plants";
import type { GaugeGo } from "@shared/wedding/wholeness";
import { type Item, type ItemRole, type Land, type Layer, type Note, type Plan, type Point, type Season, type Years } from "@shared/wedding/types";
import EditorMap, { type Tool } from "./EditorMap";
import GrowsHere from "./GrowsHere";
import ItemPanel from "./ItemPanel";
import { growAnnualsStep } from "./garden";
import { choicesToMove, clearOldChoices, oldChoices, sizeForGrowing } from "./growing";
import ListView from "./ListView";
import { LandNotes, NoteComposer, Talking } from "./Notes";
import Palette from "./Palette";
import LandPanel from "./LandPanel";
import { BoundaryControls, LineControls, ScaleControls, StampControls } from "./LandTools";
import { AreaGhost, BoundaryEditor, DraftLine, MeasurePins, SuggestionMarks } from "./LandOverlays";
import SunPanel, { type MapMarks } from "./SunPanel";
import WhatIsIt from "./WhatIsIt";
import GuildSheet, { GuildOffer } from "./GuildSheet";
import Wholeness from "./Wholeness";
import NeighborsPanel from "./NeighborsPanel";
import PlantingDayCall from "@/components/wedding/circle/PlantingDayCall";
import type { Neighbor } from "@shared/wedding/neighbors";
import LayerToggles, { presentLayers, useHiddenLayers } from "./LayerToggles";
import ChildCorner from "./ChildCorner";
import CornerPanel from "./CornerPanel";
import { cornerItem, cornersOf } from "./corner";
import { WalkControls, useWalk, whereToPut } from "./WalkTool";
import {
  addPoint,
  copyItem,
  cornerAdd,
  cornerInsert,
  cornerRemove,
  layerPlantItem,
  lineItem,
  roleLabel,
  sizeWords,
  undoPoint,
  editedLineStep,
  softShapeStep,
  tracedLineStep,
  type ScaleResult,
  areaItem,
  childItem,
  choiceName,
  giftItem,
  homeAction,
  isPlantChoice,
  kindOf,
  notesFor,
  startLayout,
  wordsFor,
  onLand as clampPoint,
  paletteFor,
  placeItem,
  placeArea,
  areaDefault,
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
  const size = land.widthM === 100 && land.depthM === 100 && !land.boundary ? "one hectare" : land.boundary ? areaWords(landArea(land)) : sizeWords(land);
  return `${size}, ${CLIMATE_WORD[land.climate]}${land.zone ? `, zone ${land.zone}` : ""}`;
}

/** Said on the empty design: the tool leans toward food that grows like a forest. */
const FOREST_START = "Food here grows like a forest, a meadow or a savanna, many kinds together, not rows of one crop.";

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
  const kind = kindOf(view.plan);
  const words = wordsFor(kind);
  return (
    <Page title={c.title} lead={`${c.lead} ${FOREST_START}`} hand={c.hand}>
      <div className="grid gap-4 md:grid-cols-2">
        <Card as="section" aria-labelledby="start-books" className="flex flex-col gap-3">
          <h2 id="start-books" className="m-0 text-xl font-medium">
            Start from the layout in the books
          </h2>
          <p className="m-0 text-[var(--wr-soft)]">{words.booksHint}</p>
          <div>
            <Button size="large" onClick={() => void act({ step: "item.addMany", items: startLayout(view.plan.land, kind) })}>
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
  const { view, act, error, clearError, ground } = useWedding();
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
  // a child's corner: the name typed for the tap that places it, and the corner whose map is in a child's hands
  const [cornerName, setCornerName] = useState("");
  const [handTo, setHandTo] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ at: Point; itemId?: string } | null>(null);
  const [details, setDetails] = useState(false);
  const [asking, setAsking] = useState(false);
  const [refusedReset, setRefusedReset] = useState(false);
  const [said, setSaid] = useState("");
  // the land tools: pins that measure the picture, a line being drawn, the selected corner
  const [scalePins, setScalePins] = useState<Point[]>([]);
  const [draw, setDraw] = useState<Point[]>([]);
  const [corner, setCorner] = useState<number | null>(null);
  const [stamp, setStamp] = useState<Item | null>(null);
  const [stamped, setStamped] = useState(0);
  const [naming, setNaming] = useState<string | null>(null);
  const [fade, setFade] = useState<number | null>(null);
  const [labels, setLabels] = useState(false);
  const [hiddenSaved, setHiddenSaved] = useHiddenLayers(plan.id);
  const mapTop = useRef<HTMLDivElement>(null);
  const paletteTop = useRef<HTMLDivElement>(null);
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

  const began = plan.items.length > 0 || bare;
  const selected = selectedId ? plan.items.find((i) => i.id === selectedId) : undefined;
  const naming_item = naming ? plan.items.find((i) => i.id === naming) : undefined;
  // while the fade slider moves, the map shows it before it is sent
  const shownPlan = useMemo(
    () => (fade !== null && plan.land.image ? { ...plan, land: { ...plan.land, image: { ...plan.land.image, fade } } } : plan),
    [plan, fade],
  );

  const design = kindOf(plan);
  const words = wordsFor(design);
  const groups = useMemo(() => paletteFor(plan.land, design), [plan.land, design]);
  const notes = useMemo<LandNote[]>(
    () => [...notesFor(plan), ...guildGaps(plan, plan.land).map((g) => ({ id: `guild:${g.itemId}`, tone: "ask" as const, text: g.text, itemId: g.itemId }))],
    [plan],
  );
  // layers turned off for looking: only those the plan still has plants in
  const layers = useMemo(() => presentLayers(layerCounts(plan)), [plan]);
  const hideLayers = useMemo(() => hiddenSaved.filter((l) => layers.some((x) => x.id === l)), [hiddenSaved, layers]);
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
  const walk = useWalk(plan.id, plan.land);
  const live = useRef({ tool, choice, plan, rowStart, childName, act, scalePins, draw, stamp, cornerName, walk });
  live.current = { tool, choice, plan, rowStart, childName, act, scalePins, draw, stamp, cornerName, walk };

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

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
  }, []);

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
    setDetails(false);
    setOffer(null);
    setGuildId(item.id);
  };

  const addItem = useCallback(async (item: ReturnType<typeof singleItem>) => {
    if (!item) return null;
    const r = await live.current.act({ step: "item.add", item });
    if (r?.id) setSelectedId(r.id);
    return r;
  }, []);

  /** place what the palette holds at a point: a plant, a place or a food forest layer */
  const putChoice = useCallback(
    async (c: Choice, at: Point, p: Plan): Promise<boolean> => {
      if (c.kind === "gift" || c.kind === "line") return false;
      if (c.kind === "layer") {
        const item = layerPlantItem(c.layer, at);
        const r = await addItem(item);
        if (r?.id) {
          setNaming(r.id);
          setSaid("Placed. Say what it is, or name it later.");
        }
        return !!r;
      }
      const item = c.kind === "place" ? placeItem(c.role, at, p, c.label) : singleItem(c, at, p);
      const r = await addItem(item);
      if (r) setSaid(`Placed ${(item?.label ?? "it").replace(/^A(n?) /, "a$1 ")}. Its details are beside the map.`);
      if (r?.id && c.kind === "place" && c.role === "garden") setGrowsHere(r.id);
      return !!r;
    },
    [addItem],
  );

  const onMapLand = useCallback(
    async (raw: Point) => {
      const { tool: t, choice: c, plan: p, rowStart: rs, childName: cn, scalePins: pins2, draw: pts, stamp: st } = live.current;
      const at = clampPoint(raw, p.land);
      if (t === "select") {
        setCorner(null);
        return setSelectedId(null);
      }
      if (t === "talk") return setDraft({ at });
      if (t === "scale") {
        if (pins2.length >= 2) return setSaid("Both pins are down. Say how far apart they are, or start over.");
        setScalePins([...pins2, at]);
        return setSaid(`Pin ${pins2.length + 1} is down.`);
      }
      if (t === "boundary") {
        if (p.land.boundary) return setCorner(null);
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
        const r = await addItem(item);
        if (r) {
          setTool("select");
          setCornerName("");
          setSaid(`${item.label} is on the map. Drag it to move it, or change its size in its details.`);
        }
        return;
      }
      if (t === "stamp") {
        const item = st ? copyItem(st, at, p.land) : null;
        if (!item) return;
        const r = await live.current.act({ step: "item.add", item });
        if (r) setStamped((n) => n + 1);
        return;
      }
      if (!c) return setSaid("Choose something from the palette first.");
      if (t === "place") {
        await putChoice(c, at, p);
        return;
      }
      if (t === "area" && c.kind === "place" && c.role === "zone") {
        setAreaAt(at);
        return setSaid("The oval shows where it would sit. Tap again to move it, or place it here.");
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
        setAreaAt(at);
        return setSaid("The oval shows where it would sit. Tap again to move it, or place it here.");
      }
      if (t === "child") {
        const tree = c.kind === "plant" && plantsFor("child-tree", p.land).some((x) => x.id === c.plantId) ? c : { kind: "plant" as const, role: "child-tree" as ItemRole, plantId: plantsFor("child-tree", p.land)[0]?.id ?? "" };
        const r = await addItem(childItem(tree, cn, at, p));
        if (r) setChildName("");
      }
    },
    [addItem, putChoice],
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

  // a line moves by its first point: the plan moves every point with it
  const onMove = useCallback((id: string, to: { at: Point; row?: Point }) => live.current.act({ step: "item.update", id, patch: { at: to.at, ...(to.row ? { row: to.row } : {}) } }), []);

  /** put every half-finished thing down: pins, a line being drawn, a stamp */
  const clearDrawing = () => {
    setScalePins([]);
    setDraw([]);
    setCorner(null);
    setStamp(null);
    setStamped(0);
    setRowStart(null);
    setAreaAt(null);
  };
  const chooseTool = (t: Tool) => {
    setTool(t);
    clearDrawing();
    setSaid("");
  };
  const endTool = () => {
    setTool("select");
    clearDrawing();
  };
  const choose = (c: Choice) => {
    setChoice(c);
    clearDrawing();
    if (c.kind === "line") setTool("line");
    else if (c.kind === "place" && c.role === "zone") setTool("area");
    else if (tool === "select" || tool === "talk" || tool === "scale" || tool === "boundary" || tool === "line" || tool === "stamp" || tool === "corner") setTool("place");
    else if ((tool === "row" || tool === "area" || tool === "child") && !isPlantChoice(c)) setTool("place");
    setSaid("");
  };
  const startLandTool = (t: "scale" | "boundary" | "walk") => {
    setTool(t);
    clearDrawing();
    setSaid("");
    mapTop.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const startStamp = (item: Item) => {
    setTool("stamp");
    clearDrawing();
    setStamp(item);
    setDetails(false);
    setSaid("");
    mapTop.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  /** a next step from the gauges: open the right palette group, and choose the layer when it names one */
  const goTo = (go: GaugeGo) => {
    setMode("map");
    // the first two steps of the scale of permanence are read from the sky and the ground, not from the palette
    if (go.group === "sun") return setSunShow({ n: Date.now() });
    setShowGroup({ id: go.group, n: Date.now() });
    if (go.layer) {
      choose({ kind: "layer", role: "layer-plant", layer: go.layer });
      if (!wide) window.setTimeout(() => mapTop.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
    } else if (!wide) {
      window.setTimeout(() => paletteTop.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
    }
  };

  /** a wild neighbor's home: choose "a home for wildlife" with its label, so the next tap on the map places it. A pond or a hedge points to the piece we already have. */
  const placeHome = (n: Neighbor) => {
    const a = homeAction(n);
    if (a.go) return goTo(a.go);
    setMode("map");
    setShowGroup({ id: a.group, n: Date.now() });
    choose(a.choice);
    setSaid(`Tap the map where ${n.homeLabel.toLowerCase()} should go.`);
    if (!wide) window.setTimeout(() => mapTop.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
  };

  /** the corner's place is picked by a tap on the map */
  const pickCornerSpot = (name: string) => {
    setCornerName(name);
    setTool("corner");
    clearDrawing();
    setMode("map");
    setSaid("");
    mapTop.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  /** "Place it here": the area the soft oval showed, with its size set, a little longer than wide */
  const putArea = async () => {
    const { choice: c, plan: p } = live.current;
    if (!c || !areaAt) return;
    const item = c.kind === "place" && c.role === "zone" ? placeItem("zone", areaAt, p) : isPlantChoice(c) ? areaItem(c, areaAt, p) : null;
    const r = await addItem(item);
    if (r) {
      setAreaAt(null);
      setSaid("Placed. Its details are beside the map, and you can change its size there.");
    }
  };

  /** "Put it here": what the palette holds, at the dot */
  const putHere = async () => {
    const { choice: c, plan: p, walk: w } = live.current;
    if (!c) return setSaid("Choose something from the palette first.");
    if (c.kind === "gift" || c.kind === "line") return setSaid("Choose a plant or a place. A line is drawn on the picture.");
    const where = whereToPut(w, p.land);
    if (!where.ok) return setSaid(where.message);
    await putChoice(c, where.at, p);
  };

  /** "Add this spot to the property line": one reading, on the tap, becomes the next corner */
  const [cornerBusy, setCornerBusy] = useState(false);
  const [cornerSaid, setCornerSaid] = useState("");
  const addStandingCorner = async () => {
    const { walk: w, plan: p, draw: pts } = live.current;
    if (!w.fit) return setCornerSaid("Tie the map to the land first: open Your land and choose Walk the land.");
    setCornerBusy(true);
    try {
      const r = await w.readOnce();
      if (!r) return setCornerSaid("I could not get a reading. Try again in the open, or tap the corner on the picture.");
      const where = whereToPut({ fit: w.fit, reading: r }, p.land);
      if (!where.ok) return setCornerSaid(where.message);
      const next = cornerAdd(pts, where.at);
      setDraw(next);
      setCornerSaid(`Corner ${next.length} added where you stand. ${accuracyWords(r.accuracyM)}.`);
    } finally {
      setCornerBusy(false);
    }
  };

  const applyScale = async (r: ScaleResult) => {
    const done = await act({ step: "land.set", widthM: r.widthM, depthM: r.depthM, image: { at: { x: 0, y: 0 }, mPerPx: r.mPerPx, scaled: true } });
    if (done) {
      endTool();
      setSaid(`The scale is set. Your land is now ${sizeWords(r)}.`);
    }
  };
  // a line that was dreamed as a flowing shape stays one while its corners are moved: a plain boundary step would make it a traced line
  const saveBoundary = (corners: Point[]) => act(editedLineStep(plan.land, corners));
  const closeBoundary = async () => {
    const pts = live.current.draw;
    if (pts.length < 3) return;
    const r = await act(tracedLineStep(pts));
    if (r) {
      setDraw([]);
      setSaid("The property line is set. Its corners are handles now: drag one to move it.");
    }
  };
  const finishLine = async () => {
    const { draw: pts, choice: c, plan: p } = live.current;
    if (!c || c.kind !== "line") return;
    const item = lineItem(c.role, pts, p);
    if (!item) return;
    const r = await addItem(item);
    if (r) {
      setDraw([]);
      setTool("select");
      setSaid(`Added ${item.label}. Drag its grip on the map to move all of it.`);
    }
  };
  const changeBoundary = async (next: Point[] | null, select: number | null) => {
    if (!next) return;
    const r = await act(editedLineStep(plan.land, next));
    if (r) setCorner(select);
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
  /** the sun window note's button: a young forest garden over the young trees, with its mix, in one step */
  const growAnnuals = async () => {
    const step = growAnnualsStep(live.current.plan.items, live.current.plan.land);
    if (!step) return;
    const r = await act(step);
    if (r?.id) {
      setSelectedId(r.id);
      setMode("map");
      setSaid("A young forest garden is on the map between the young trees, with its mix. Its details show the sun window.");
    }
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

  const what = choice ? choiceName(choice, design).toLowerCase() : null;
  const landTool = tool === "scale" || tool === "boundary" || tool === "line" || tool === "stamp" || tool === "walk";
  const hint =
    landTool
      ? ""
      : tool === "select"
      ? "Tap something on the land. Drag it to move it, or use the arrow keys, and Shift for bigger steps."
      : tool === "talk"
        ? "Tap the land or a tree to pin a note."
        : tool === "corner"
        ? `Tap the middle of ${cornerName ? `${cornerName}'s` : "their"} corner on the map.`
        : !choice
          ? "Choose a plant or a place from the palette."
          : tool === "place"
            ? `Tap the land to place the ${what}.`
            : tool === "row"
              ? rowStart
                ? "Tap where the row ends."
                : `Tap where the row of ${what} starts.`
              : tool === "area"
                ? choice?.kind === "place" && choice.role === "zone"
                  ? "Tap the land where the area goes. A soft oval shows its place, and you name it and set its size after."
                  : `Tap the land where the area of ${what} goes. A soft oval shows its place, and you can set its size after.`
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

  // on a phone a running land tool keeps its buttons at the bottom of the screen, so the map stays in view while you work
  const pinned = !wide && landTool;
  const toolNotes = (
    <div className={landTool ? `flex flex-col gap-2 rounded-2xl bg-[var(--wr-card)] p-3 ring-1 ring-[var(--wr-line-strong)] ${pinned ? "sticky bottom-2 z-10 shadow-[0_6px_24px_rgba(31,74,74,0.28)]" : ""}` : "flex flex-col gap-2"}>
      <p className={landTool ? "sr-only" : "m-0 min-h-6 text-sm text-[var(--wr-soft)]"} aria-live="polite">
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
      {tool === "corner" ? (
        <div>
          <Button variant="quiet" onClick={endTool}>
            Cancel the corner
          </Button>
        </div>
      ) : null}
      {tool === "walk" ? (
        <>
          <WalkControls walk={walk} land={plan.land} chosen={choice ? choiceName(choice, design).toLowerCase() : null} onPut={() => void putHere()} onDone={endTool} />
          {said ? (
            <p aria-hidden className="m-0 text-[15px] text-[var(--wr-river-deep)]">
              {said}
            </p>
          ) : null}
        </>
      ) : null}
      {tool === "area" && areaAt ? (
        <div className="wr-btnrow">
          <Button onClick={() => void putArea()}>Place it here</Button>
          <Button variant="quiet" onClick={() => setAreaAt(null)}>
            Not there
          </Button>
        </div>
      ) : null}
      {rowStart ? (
        <div>
          <Button variant="quiet" onClick={() => setRowStart(null)}>
            Cancel this row
          </Button>
        </div>
      ) : null}
      {tool === "scale" && plan.land.image ? (
        <ScaleControls image={plan.land.image} pins={scalePins} hasItems={plan.items.length > 0} onApply={(r) => void applyScale(r)} onStartOver={() => setScalePins([])} onCancel={endTool} />
      ) : null}
      {tool === "boundary" ? (
        <BoundaryControls
          drawn={draw.length}
          editing={!!plan.land.boundary}
          corners={plan.land.boundary?.length ?? 0}
          corner={corner}
          onClose={() => void closeBoundary()}
          onUndo={() => setDraw(undoPoint(draw))}
          onSoftShape={() => void act(softShapeStep(plan.land, plan.id))}
          onRemoveCorner={() => corner !== null && plan.land.boundary && void changeBoundary(cornerRemove(plan.land.boundary, corner), null)}
          onAddAfter={() => corner !== null && plan.land.boundary && void changeBoundary(cornerInsert(plan.land.boundary, corner), corner + 1)}
          onClear={async () => {
            const r = await act({ step: "land.set", boundary: null });
            if (r) clearDrawing();
          }}
          onDone={endTool}
          walk={walk.fit ? { onAdd: () => void addStandingCorner(), busy: cornerBusy, said: cornerSaid } : undefined}
        />
      ) : null}
      {tool === "line" && choice?.kind === "line" ? (
        <LineControls name={roleLabel(choice.role).toLowerCase()} points={draw.length} onFinish={() => void finishLine()} onUndo={() => setDraw(undoPoint(draw))} onCancel={endTool} />
      ) : null}
      {tool === "stamp" && stamp ? <StampControls label={stamp.label} count={stamped} onDone={endTool} /> : null}
      {growsItem && !growsItem.mix?.length ? <GrowsHere key={growsItem.id} item={growsItem} plan={plan} onDone={() => setGrowsHere(null)} /> : null}
      {offerLive && offered ? (
        <GuildOffer
          name={plantById(offered.plantId) ? plantWord(plantById(offered.plantId)!) : offered.label}
          onOpen={() => openGuild(offered)}
          onDismiss={() => setOffer(null)}
        />
      ) : null}
    </div>
  );

  const controls = (
    <div className="flex flex-col gap-1">
      <div className="grid gap-3 md:grid-cols-[1fr_1.25fr]">
        <Segmented label="Season" value={season} onChange={setSeason} options={SEASONS} className="[&_.wr-seg-row]:w-full [&_.wr-seg-row]:flex-nowrap [&_.wr-seg-btn]:flex-1 [&_.wr-seg-btn]:px-1" />
        <Segmented label={words.years} value={String(years)} onChange={(v) => setYears(Number(v) as Years)} options={YEARS} className="[&_.wr-seg-row]:w-full [&_.wr-seg-row]:flex-nowrap [&_.wr-seg-btn]:flex-1 [&_.wr-seg-btn]:px-1" />
      </div>
      <Check label="Names" checked={labels} onChange={(e) => setLabels(e.target.checked)} />
      <LayerToggles layers={layers} hidden={hideLayers} onToggle={toggleLayer} onShowAll={() => setHiddenSaved([])} />
    </div>
  );

  const w = plan.land.widthM;
  const editingLine = tool === "boundary" && !!plan.land.boundary;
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
          onCommit={saveBoundary}
          onInsert={(i) => plan.land.boundary && void changeBoundary(cornerInsert(plan.land.boundary, i), i + 1)}
          onSaid={setSaid}
        />
      ) : (
        <DraftLine points={draw} landW={w} closing onFirst={() => void closeBoundary()} firstLabel="Close the line at the first corner" />
      )
    ) : tool === "line" ? (
      <DraftLine points={draw} landW={w} smooth />
    ) : tool === "walk" ? (
      walk.overlay
    ) : undefined;
  const shownMarks = Object.values(marks);
  const ghost = tool === "area" && areaAt && choice ? (choice.kind === "place" && choice.role === "zone" ? placeArea("zone", plan.land) : isPlantChoice(choice) ? areaDefault(choice.role, plan.land) : null) : null;
  const overlay =
    toolOverlay || shownMarks.length || (ghost && areaAt) ? (
      <>
        {toolOverlay}
        {ghost && areaAt ? <AreaGhost at={areaAt} w={ghost.w} h={ghost.h} landW={w} /> : null}
        {shownMarks.length ? <SuggestionMarks marks={shownMarks} landW={w} /> : null}
      </>
    ) : undefined;

  const map = (
    <div ref={mapTop} className="scroll-mt-20">
      <EditorMap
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
        label={`Map of the land, ${sizeWords(plan.land)}. ${plan.items.length} items. The list view has the same plan.`}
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
      onStamp={startStamp}
      onGuild={openGuild}
      onMarks={setMarks}
    />
  ) : (
    <Card as="section" aria-labelledby="sel-empty">
      <h2 id="sel-empty" className="wr-eyebrow m-0">
        Selected
      </h2>
      <p className="m-0 mt-1 text-[15px] text-[var(--wr-soft)]">Nothing yet. {mode === "list" ? "Press Edit on an item." : "Tap a tree or a place on the map."}</p>
    </Card>
  );

  const wholePanel = (
    <>
      <Wholeness plan={plan} onGo={goTo} />
      <SunPanel plan={plan} onMarks={setMarks} show={sunShow} />
      <NeighborsPanel plan={plan} onPlace={placeHome} />
      <CornerPanel plan={plan} onPickSpot={pickCornerSpot} onHand={(id) => setHandTo(id)} onSelect={(id) => setSelectedId(id)} onEdit={(id) => openDetails(id)} />
      <PlantingDayCall className="mt-3" />
    </>
  );
  const landPanel = (
    <LandPanel plan={plan} wide={wide} running={tool === "scale" || tool === "boundary" || tool === "walk" ? tool : null} onStart={startLandTool} onFadePreview={setFade} onCleared={clearDrawing} />
  );

  const right = (
    <>
      {wide ? landPanel : null}
      {wide ? panel : null}
      {wide || mode === "list" ? wholePanel : null}
      <LandNotes notes={notes} counts={counts} kind={design} onSelect={(id) => openDetails(id)} onGrowAnnuals={() => void growAnnuals()} />
      <Talking plan={plan} seat={seat} onStart={() => setDraft({ at: { x: plan.land.widthM / 2, y: plan.land.depthM / 2 } })} onShow={showNote} />
    </>
  );

  const handCorner = handTo ? cornersOf(plan).find((c) => c.id === handTo) : undefined;
  const handOver = handCorner ? <ChildCorner plan={plan} corner={handCorner} onDone={() => setHandTo(null)} /> : null;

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

  /* ---------- wide layout ---------- */

  if (wide) {
    const palette = (
      <div ref={paletteTop}>
        <Palette groups={groups} choice={choice} onChoose={choose} onGift={(r) => void gift(r)} layout="column" kind={design} show={showGroup} />
      </div>
    );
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
        {naming_sheet}
        {guildSheet}
        {handOver}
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
          {toolNotes}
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
          {wholePanel}
          {landPanel}
          {tools("grid-cols-3")}
          <div ref={paletteTop} className="scroll-mt-20">
            <Palette groups={groups} choice={choice} onChoose={choose} onGift={(r) => void gift(r)} layout="strip" kind={design} show={showGroup} />
          </div>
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
            onStamp={startStamp}
            onGuild={openGuild}
            onMarks={setMarks}
          />
        ) : null}
      </Sheet>
      {composer}
      {naming_sheet}
      {guildSheet}
      {handOver}
    </div>
  );
}
