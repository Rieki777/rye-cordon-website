/*
 * One complete sample wedding: Sarah, Goddess, and John, God, on a temperate
 * hectare of soft, irregular land. The public door's "walk through a sample wedding", the
 * accessibility scan and the tests all use it. Everything is fixed (ids,
 * dates, words) so it reads the same every time. Nothing here is a real
 * person, and there is no email address anywhere in it.
 */

import { dist, inPoly, matureCrown } from "./geometry";
import { booksLayout, companionsFor, defaultLand, itemsFromLayout, walkOrder } from "./land";
import { plantById } from "./plants";
import type { ItemIn } from "./steps";
import type { Claim, Docs, Household, Item, Land, Layer, Plan, Point } from "./types";

const T = (day: string, hm = "10:00") => `${day}T${hm}:00.000Z`;

/** A fresh copy each call, so the sample can be changed freely in memory. */
export function demoDocs(): Docs {
  const place = { id: "pl001", name: "The south meadow, Hollis farm", note: "Open and sunny, with the old hedge on the west side and a spring in the low corner.", felt: "We both stopped at the same moment.", chosen: true };
  // the land every new design begins on: oblong, irregular and soft, about a hectare, with its gate on the line
  const shape = defaultLand("sample");
  const land: Land = {
    mode: "have",
    ...shape,
    hemisphere: "N",
    climate: "temperate",
    zone: 6,
    upIs: "N",
    slopeFaces: "S",
    waterRunsTo: "SE",
    windFrom: "W",
    places: [place, { id: "pl002", name: "Grandma Rosa's back field", note: "A good field, but the road is loud and the soil is thin on the ridge." }],
  };
  land.ecoregion = "Northern hardwood valleys";

  /* ---- the design: the books' layout, plus a child's tree and small gifts at the foot of three trees ---- */
  let n = 0;
  // the child's tree is always i063, as it has been, so the pages that point at it keep pointing at it
  const CHILD_ID = "i063";
  const nextId = () => {
    n += 1;
    if (n === 63) n += 1;
    return `i${String(n).padStart(3, "0")}`;
  };
  const made = itemsFromLayout(booksLayout(land), { id: nextId, by: "a", at: T("2026-11-02") });
  // the two apples keep their names: the first on the walk is by the garden, the other by the sleeping place
  const apple2 = made.filter((i) => i.role === "orchard" && i.plantId === "apple");
  if (apple2.length === 2) {
    const sample = { land, items: made } as unknown as Plan;
    const order = walkOrder(sample);
    if (order.indexOf(apple2[1].id) < order.indexOf(apple2[0].id)) [apple2[0].at, apple2[1].at] = [apple2[1].at, apple2[0].at];
    apple2[0].label = "the apple by the garden";
    apple2[1].label = "the apple by the sleeping place";
  }
  made.forEach((it, k) => {
    it.touchedBy = k % 3 === 2 ? "b" : "a";
    it.touchedAt = T(k % 2 ? "2026-11-02" : "2026-11-03", k % 2 ? "10:00" : "19:30");
  });
  const items: Item[] = [...made];
  const byRole = (role: Item["role"]) => items.filter((i) => i.role === role);
  const byLabel = (s: string) => items.find((i) => i.label.includes(s));

  // the child's tree goes in the open ground near the orchard
  const line = land.boundary as Point[];
  const xs = line.map((q) => q.x);
  const ys = line.map((q) => q.y);
  const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  // a point stands well inside the line when a ring of eight points around it, `m` meters off, is on the land too
  const clear = (q: Point, m: number) =>
    inPoly(q, line) && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => inPoly({ x: q.x + Math.cos((k * Math.PI) / 4) * m, y: q.y + Math.sin((k * Math.PI) / 4) * m }, line));
  // what already stands: a point and a radius, or a rectangle
  const standing = items
    .filter((i) => i.at && !i.row)
    .map((i) => ({ at: i.at as Point, r: i.area ? 0 : Math.max(1, matureCrown(i) / 2), w: i.area?.w ?? 0, h: i.area?.h ?? 0 }));
  // a free spot near where we would like a piece, clear of everything already standing and of the edge
  const nearSpot = (pref: Point, size: number, edge = 6, ok?: (p: Point) => boolean): Point => {
    let found: Point | null = null;
    let bestD = Infinity;
    for (let x = Math.ceil(box.x0); x <= box.x1; x += 1) {
      for (let y = Math.ceil(box.y0); y <= box.y1; y += 1) {
        const d = dist({ x, y }, pref);
        if (d >= bestD) continue;
        const blocked = standing.some((o) => (o.w ? Math.abs(x - o.at.x) < o.w / 2 + size / 2 + 2 && Math.abs(y - o.at.y) < o.h / 2 + size / 2 + 2 : dist({ x, y }, o.at) < o.r + size / 2 + 2));
        if (blocked || !clear({ x, y }, edge) || (ok && !ok({ x, y }))) continue;
        bestD = d;
        found = { x, y };
      }
    }
    const at = found ?? pref;
    standing.push({ at, r: size / 2, w: 0, h: 0 });
    return at;
  };
  const orchardAt = items.filter((i) => i.role === "orchard" && i.at).map((i) => i.at as Point);
  const orchardMid = { x: orchardAt.reduce((n, q) => n + q.x, 0) / (orchardAt.length || 1), y: orchardAt.reduce((n, q) => n + q.y, 0) / (orchardAt.length || 1) };
  // the child's tree stands out of the garden's sun, never on its south side
  const bed = items.find((i) => i.role === "garden");
  const inSun = (p: Point) => !!bed?.at && p.y > bed.at.y && Math.abs(p.x - bed.at.x) < (bed.area?.w ?? 20) / 2 + 9;
  const spot: Point = nearSpot({ x: orchardMid.x + 4, y: orchardMid.y + 16 }, 9, 6, (p) => !inSun(p));
  const childPlant = plantById("linden");
  const child: Item = {
    id: CHILD_ID,
    role: "child-tree",
    plantId: childPlant?.id,
    label: "the linden for Wren",
    at: spot,
    qty: 1,
    when: "day",
    size: "bare-root",
    childName: "Wren",
    gift: { open: true },
    touchedBy: "b",
    touchedAt: T("2026-11-08", "20:15"),
  };
  items.push(child);

  const giftsFor = (tree: Item | undefined) => {
    if (!tree) return;
    for (const g of companionsFor(tree, land) as ItemIn[]) {
      items.push({ ...g, id: nextId(), companionOf: tree.id, touchedBy: "a", touchedAt: T("2026-11-08", "20:40") });
    }
  };
  const pear = items.find((i) => i.role === "orchard" && i.label.includes("pear"));
  const apple = items.find((i) => i.role === "orchard" && i.label.includes("apple"));
  giftsFor(pear);
  giftsFor(apple);
  giftsFor(child);

  /* ---- the pond conversation and the elders ---- */
  const pond = byRole("pond")[0];
  const garden = byRole("garden")[0];
  const gate = land.gate;
  const notes = [
    {
      id: "n001",
      at: pond.at as Point,
      itemId: pond.id,
      by: "a" as const,
      text: "Should the pond be larger? The books make it wide enough to swim a few strokes.",
      createdAt: T("2026-11-09", "08:20"),
      replies: [
        { by: "b" as const, text: "Larger means more digging. Could we start at sixteen meters and widen it next spring?", at: T("2026-11-09", "12:05") },
        { by: "a" as const, text: "Yes. We will leave a flat shelf on the east side so it can grow.", at: T("2026-11-09", "18:40") },
      ],
    },
  ];
  const suggestions = [
    {
      id: "s001",
      at: garden.at as Point,
      itemId: garden.id,
      name: "Grandpa Ivo",
      text: "Keep the garden's sun. Plant nothing tall on its south side, so the beds have light from morning to evening.",
      createdAt: T("2026-11-12", "09:10"),
      decided: "accepted" as const,
    },
    {
      id: "s002",
      at: { x: gate.x + 4, y: gate.y - 6 },
      name: "Great-aunt Marit",
      text: "A bench by the gate, where the road is first seen, would be welcome after a long walk.",
      createdAt: T("2026-11-12", "11:30"),
    },
  ];

  /* ---- the circle ---- */
  const households: Household[] = [
    { id: "h001", name: "The Lindqvist family", praise: "Their old apple tree by the gate was the first welcome we ever had here. Every autumn they leave a basket of apples on our step.", wishItemId: apple?.id, openedAt: T("2026-11-15", "18:02") },
    { id: "h002", name: "The Okafor family", praise: "They keep bees, and they taught us to stand still among them. Their honey is on our table all winter.", wishItemId: byRole("hives")[0]?.id, openedAt: T("2026-11-15", "19:47") },
    { id: "h003", name: "Grandma Rosa", praise: "She planted the first orchard in this valley with her own hands, and she still knows every tree by name.", openedAt: T("2026-11-14", "08:15") },
    { id: "h004", name: "The Hollis family", praise: "They gave us the south meadow and never once asked what we planned to do with it.", openedAt: T("2026-11-14", "09:30") },
    { id: "h005", name: "Mateo and Ines Duarte", praise: "They carried us through a hard winter with soup and plain good company.", openedAt: T("2026-11-16", "12:10") },
    { id: "h006", name: "The Nakamura family", praise: "Their garden feeds half the street, and they never take the credit for it.", wishItemId: items.find((i) => i.role === "orchard" && i.label.includes("plum"))?.id },
    { id: "h007", name: "Uncle Tomas", praise: "He built our first bench from a fallen oak, and he never asked for thanks.", wishItemId: byRole("gazebo")[0]?.id, openedAt: T("2026-11-16", "17:25") },
    { id: "h008", name: "The Bergstrom sisters", praise: "Their laughter over the fence made the first winter shorter. We learned half our songs from them." },
    { id: "h009", name: "The Adeyemi family", praise: "Their children taught our dog to swim, and their father showed us how to dig straight when the ground is wet.", openedAt: T("2026-11-17", "07:50") },
    { id: "h010", name: "Ivo and Nina Petrov", praise: "Ivo reads a field better than any map. Nina has never let a visitor leave hungry.", openedAt: T("2026-11-14", "20:00") },
    { id: "h011", name: "The Castellanos family", praise: "They come to every work day with a cart, a cousin and a joke.", openedAt: T("2026-11-17", "10:12") },
    { id: "h012", name: "The Fraser family", praise: "Their goats got into our garden twice, and we have never laughed so hard." },
    { id: "h013", name: "The Haugen family", praise: "They sing at every gathering, in tune or not, and the whole table joins in.", openedAt: T("2026-11-18", "21:05") },
    { id: "h014", name: "Aunt Priya", praise: "Her embroidery hangs in half the homes we love.", wishItemId: byLabel("embroidered")?.id },
  ];

  const rowA = items.filter((i) => i.role === "fence-tree" && i.label.includes("north fence"))[0] ?? items.find((i) => i.role === "fence-tree");
  // the north row is planted a little closer so that two households can share twenty one of it
  if (rowA && rowA.qty < 21) rowA.qty = 21;
  const rowB = items.filter((i) => i.role === "fence-tree" && i.label.includes("east fence") && i.qty >= 10)[0] ?? rowA;
  const claims: Claim[] = [];
  let c = 0;
  const claim = (itemId: string | undefined, householdId: string, name: string, qty: number, day: string, extra: Partial<Claim> = {}) => {
    if (!itemId) return;
    c++;
    claims.push({ id: `c${String(c).padStart(3, "0")}`, itemId, householdId, guestId: `g${householdId.slice(1)}`, name, qty, createdAt: T(day, `${String(8 + (c % 10)).padStart(2, "0")}:${String((c * 7) % 60).padStart(2, "0")}`), ...extra });
  };
  const plums = items.filter((i) => i.role === "orchard" && i.label.includes("plum"));
  const pears = items.filter((i) => i.role === "orchard" && i.label.includes("pear"));
  const apples = items.filter((i) => i.role === "orchard" && i.label.includes("apple"));
  const cherry = items.find((i) => i.role === "orchard" && i.label.includes("cherry"));
  const raspberries = items.find((i) => i.role === "berry" && i.label.includes("raspberr"));
  const gooseberries = items.find((i) => i.role === "berry" && i.label.includes("gooseberr"));
  const groves = byRole("great-tree");
  claim(apples[0]?.id, "h001", "Anders Lindqvist", 1, "2026-11-15", { note: "A graft from the old tree by our gate." });
  claim(byRole("hives")[0]?.id, "h002", "Ngozi Okafor", 2, "2026-11-15", { note: "Two log hives, hollowed from one fallen trunk." });
  claim(raspberries?.id, "h002", "Chidi Okafor", 6, "2026-11-16");
  claim(pears[0]?.id, "h003", "Rosa Marchetti", 1, "2026-11-14", { note: "From her own orchard." });
  claim(byLabel("the crown")?.id, "h003", "Rosa Marchetti", 1, "2026-11-14");
  claim(byLabel("dig the pond")?.id, "h004", "Peter Hollis", 4, "2026-11-14");
  claim(groves[0]?.id, "h004", "Julia Hollis", 2, "2026-11-14");
  claim(byLabel("feast")?.id, "h005", "Ines Duarte", 1, "2026-11-16");
  claim(plums[0]?.id, "h006", "Kenji Nakamura", 1, "2026-11-17");
  claim(gooseberries?.id, "h006", "Aiko Nakamura", 6, "2026-11-17");
  claim(byRole("gazebo")[0]?.id, "h007", "Tomas Reyes", 1, "2026-11-16", { note: "Willow, woven the old way." });
  claim(byLabel("music")?.id, "h008", "Elsa Bergstrom", 1, "2026-11-17");
  claim(byLabel("cut the fence trench")?.id, "h009", "Kwame Adeyemi", 4, "2026-11-17");
  claim(rowB?.id, "h009", "Tunde Adeyemi", 10, "2026-11-18");
  claim(cherry?.id, "h010", "Nina Petrov", 1, "2026-11-14");
  claim(groves[1]?.id, "h010", "Ivo Petrov", 3, "2026-11-14");
  claim(rowA?.id, "h011", "Lucia Castellanos", 12, "2026-11-17");
  claim(groves[2]?.id, "h011", "Diego Castellanos", 2, "2026-11-18");
  claim(rowA?.id, "h013", "Magnus Haugen", 9, "2026-11-18");
  claim(byRole("goats")[0]?.id, "h012", "Fiona Fraser", 1, "2026-11-18", { pending: true, note: "Two Nubian does that already know each other." });
  claim(byLabel("embroidered")?.id, "h014", "Priya Raman", 1, "2026-11-18");
  claim(pears[1]?.id, "h005", "Mateo Duarte", 1, "2026-11-19");
  claim(items.find((i) => i.role === "companion")?.id, "h008", "Karin Bergstrom", 1, "2026-11-19");
  claim(plums[1]?.id, "h013", "Sigrid Haugen", 1, "2026-11-19");
  claim(child.id, "h010", "Ivo Petrov", 1, "2026-11-19", { note: "A tree for Wren from the two of us." });

  /* ---- the land designer's pieces: the property line, water, compost, a home for wildlife, and plants placed by layer ----
     All of them wait for a later season and none is a gift, so the circle, the speech and the counts for the day stay as they were. */
  // the property line is the land's own soft line, set above; these pieces all stand well inside it
  // a free spot near where we would like a piece (see nearSpot above)
  const house = byRole("house")[0];
  const hx = house.at as Point;
  const gx = garden.at as Point;
  const q = (role: Item["role"], label: string, at: Point, round: string, day: string, extra: Partial<Item> = {}) => {
    items.push({ qty: 1, ...extra, id: nextId(), role, label, at, when: "later", round, gift: { open: false }, touchedBy: "a", touchedAt: T(day, "18:10") });
  };
  // where a horizontal line across the land meets its line, first from the west and last toward the east
  const across = (y: number): [number, number] => {
    const hit: number[] = [];
    for (let k = 0; k < line.length; k++) {
      const u = line[k];
      const v = line[(k + 1) % line.length];
      if (u.y > y !== v.y > y) hit.push(u.x + ((y - u.y) / (v.y - u.y)) * (v.x - u.x));
    }
    return [Math.min(...hit), Math.max(...hit)];
  };
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const midY = (box.y0 + box.y1) / 2;
  // the creek runs down the east side, a little in from the line
  const creekPts = [0.22, 0.4, 0.55, 0.7, 0.84].map((t, k) => {
    const y = box.y0 + (box.y1 - box.y0) * t;
    return { x: r1(across(y)[1] - 9 + (k % 2 ? 1.5 : -1.5)), y: r1(y) };
  });
  q("creek", "the creek that runs down the east side", creekPts[0], "First spring", "2026-11-20", { path: creekPts });
  // the swale lies across the slope, above the orchard
  const orchardTop = Math.min(...orchardAt.map((o) => o.y));
  const swaleY = orchardTop - 4.5;
  const swaleX0 = Math.min(...orchardAt.map((o) => o.x)) - 3;
  const swalePts = [0, 1, 2, 3].map((k) => ({ x: r1(swaleX0 + k * 10), y: r1(swaleY + (k % 2 ? 0.5 : 0)) }));
  q("swale", "the swale above the orchard that holds the rain", swalePts[0], "First spring", "2026-11-20", { path: swalePts });
  const tankAt = nearSpot({ x: hx.x + 11, y: hx.y - 4 }, 3);
  q("tank", "the rain tank by the house", tankAt, "First spring", "2026-11-20", { area: { w: 3, h: 3 } });
  const gw = garden.area?.w ?? 20;
  const gh = garden.area?.h ?? 12;
  const compostAt = nearSpot({ x: gx.x + gw / 2 + 4, y: gx.y + gh / 2 + 2 }, 2);
  q("compost", "the compost bays at the garden's edge", compostAt, "First spring", "2026-11-21", { area: { w: 2, h: 2 } });
  q("habitat", "An owl box in the old birch", { x: r1(across(midY)[0] + 4), y: r1(midY) }, "First spring", "2026-11-21", {});
  const layerPlant = (layer: Layer, plantId: string, label: string, pref: Point, size: number, qty: number, round: string, day: string, area?: { w: number; h: number }, ok?: (p: Point) => boolean) => {
    const p = plantById(plantId);
    const at = nearSpot(pref, size, 6, ok);
    q("layer-plant", label, at, round, day, { layer, plantId, qty, ...(area ? { area } : {}), ...(p ? { size: p.bareRoot ? "bare-root" : "potted" } : {}) });
  };
  layerPlant(1, "sweet-chestnut", "a sweet chestnut for the grandchildren to climb", { x: box.x0 + (box.x1 - box.x0) * 0.2, y: box.y0 + (box.y1 - box.y0) * 0.42 }, 8, 1, "First anniversary", "2026-11-22", undefined, (p) => !inSun(p));
  const gateAt = land.gate;
  const elder = nearSpot({ x: gateAt.x - 14, y: gateAt.y - 8 }, 2.5);
  q("layer-plant", "the elderberry by the gate, for the bees and for syrup", elder, "First anniversary", "2026-11-22", { layer: 3, plantId: "elderberry", qty: 2, size: "bare-root" });
  layerPlant(4, "rhubarb", "the rhubarb by the kitchen door", { x: hx.x - 7, y: hx.y + 1 }, 1.2, 3, "First anniversary", "2026-11-22", undefined, (p) => !inSun(p));
  layerPlant(6, "garlic", "the garlic bed, planted on the shortest day", { x: gx.x - gw / 2 - 6, y: gx.y + gh / 2 + 3 }, 3, 40, "First autumn", "2026-11-23", { w: 3, h: 1.5 });
  // the vine climbs the sunny side of the house, in the gap between the house and the garden
  const houseBottom = hx.y + (house.area?.h ?? 7) / 2;
  const gardenTop = gx.y - gh / 2;
  q("layer-plant", "the grapevine between the house and the garden, climbing toward the sun", { x: r1(hx.x - 3), y: r1((houseBottom + gardenTop) / 2) }, "First anniversary", "2026-11-23", { layer: 7, plantId: "grape", qty: 2, size: "bare-root" });
  const pondAt = pond.at as Point;
  q("layer-plant", "the watercress in the shallow edge of the pond", { x: r1(pondAt.x), y: r1(pondAt.y + (pond.area?.h ?? 14) / 2 - 1.5) }, "First spring", "2026-11-23", { layer: 9, plantId: "watercress", qty: 6, area: { w: 4, h: 1 }, size: "potted" });

  const circle = {
    v: 1,
    households,
    claims,
    offers: [{ id: "o001", guestId: "g005", householdId: "h005", name: "Mateo Duarte", text: "A walnut seedling from my father's tree. It is two years old and ready to move.", createdAt: T("2026-11-19", "16:30") }],
    rhymes: [
      { id: "r001", guestId: "g011", name: "Lucia Castellanos", text: "A tree for every friend we know,\nA seed for every year.\nMay all the roots beneath you grow\nAs deep as what you hold dear.", createdAt: T("2026-11-18", "14:00") },
      { id: "r002", guestId: "g013", name: "Magnus Haugen", text: "John said he would plant a tree,\nSarah said, \"Please plant three.\"\nNow there are hundreds, as you see,\nAnd John has blisters to his knee.", createdAt: T("2026-11-19", "09:45") },
    ],
    songs: [
      { id: "so01", title: "The Rowan Song" },
      { id: "so02", title: "Down by the Orchard Gate" },
      { id: "so03", title: "Where the Cedar Grows" },
    ],
    gatherings: [
      { id: "ga01", date: "2027-02-20", time: "09:00", title: "Pond digging day", where: "The south meadow, Hollis farm", note: "Bring a spade and a friend. Soup at noon." },
      { id: "ga02", date: "2027-03-12", time: "15:00", title: "The eve", where: "The south meadow, Hollis farm", note: "Stakes, holes and the fence trench, then supper by the fire." },
      { id: "ga03", date: "2027-03-13", time: "06:10", title: "The wedding", where: "The south meadow, Hollis farm", note: "We gather at the gate before first light." },
    ],
  };

  return {
    plan: {
      v: 1,
      id: "demo",
      createdAt: T("2026-10-01", "09:00"),
      updatedAt: T("2026-11-19", "20:30"),
      couple: {
        seats: {
          a: { word: "Goddess", name: "Sarah", joined: true },
          b: { word: "God", name: "John", joined: true },
        },
        howWeMet: "We met at a seed swap in the spring of 2025. John held the last packet of lilac seed, and he gave it to Sarah.",
        children: true,
      },
      land,
      items,
      notes,
      elders: { suggestions },
      settings: { showNames: true, speakers: ["a", "b"], crowning: "each", familyDay: "08-29", holidays: false },
    },
    circle,
    day: {
      v: 1,
      date: "2027-03-13",
      time: "06:10",
      placeName: "The south meadow, Hollis farm",
      order: [],
      phase: "before",
      at: 0,
      arrived: [],
      planted: [],
      eve: {},
    },
    after: {
      v: 1,
      journal: [
        { id: "j001", name: "Sarah", by: "partner", seat: "a", text: "We walked the meadow at first light and marked the pond with flour. The frost was still in the grass.", createdAt: T("2026-11-10", "07:40") },
        { id: "j002", itemId: apples[0]?.id, name: "Anders Lindqvist", by: "guest", guestId: "g001", text: "The old tree by our gate gave more apples than we could carry this year. The graft is waiting in the cold cellar.", createdAt: T("2026-11-16", "18:20") },
        { id: "j003", name: "John", by: "partner", seat: "b", text: "Fourteen households so far, and we have not run out of people to thank.", createdAt: T("2026-11-19", "21:10") },
      ],
    },
    priv: {
      v: 1,
      emails: {},
      guestEmails: {},
      reflections: {},
      addons: {},
      gens: {
        a: 1,
        b: 1,
        invite: 1,
        elder: 1,
        guest: 1,
        households: Object.fromEntries(households.map((h) => [h.id, 1])),
      },
    },
  };
}
