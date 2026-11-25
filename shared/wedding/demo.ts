/*
 * One complete sample wedding: Sarah, Goddess, and John, God, on a temperate
 * hectare. The public door's "walk through a sample wedding", the
 * accessibility scan and the tests all use it. Everything is fixed (ids,
 * dates, words) so it reads the same every time. Nothing here is a real
 * person, and there is no email address anywhere in it.
 */

import { dist, matureCrown } from "./geometry";
import { booksLayout, companionsFor, defaultGate, itemsFromLayout } from "./land";
import { plantById } from "./plants";
import type { ItemIn } from "./steps";
import type { Claim, Docs, Household, Item, Land, Layer, Point } from "./types";

const T = (day: string, hm = "10:00") => `${day}T${hm}:00.000Z`;

/** A fresh copy each call, so the sample can be changed freely in memory. */
export function demoDocs(): Docs {
  const place = { id: "pl001", name: "The south meadow, Hollis farm", note: "Open and sunny, with the old hedge on the west side and a spring in the low corner.", felt: "We both stopped at the same moment.", chosen: true };
  const land: Land = {
    mode: "have",
    widthM: 100,
    depthM: 100,
    hemisphere: "N",
    climate: "temperate",
    zone: 6,
    upIs: "N",
    slopeFaces: "S",
    waterRunsTo: "SE",
    windFrom: "W",
    gate: { x: 0, y: 0 },
    places: [place, { id: "pl002", name: "Grandma Rosa's back field", note: "A good field, but the road is loud and the soil is thin on the ridge." }],
  };
  land.gate = defaultGate(land);

  /* ---- the design: the books' layout, plus a child's tree and small gifts at the foot of three trees ---- */
  let n = 0;
  const nextId = () => `i${String(++n).padStart(3, "0")}`;
  const made = itemsFromLayout(booksLayout(land), { id: nextId, by: "a", at: T("2026-11-02") });
  made.forEach((it, k) => {
    it.touchedBy = k % 3 === 2 ? "b" : "a";
    it.touchedAt = T(k % 2 ? "2026-11-02" : "2026-11-03", k % 2 ? "10:00" : "19:30");
  });
  const items: Item[] = [...made];
  const byRole = (role: Item["role"]) => items.filter((i) => i.role === role);
  const byLabel = (s: string) => items.find((i) => i.label.includes(s));

  // the child's tree goes in the open ground near the orchard
  const spots = items.filter((i) => i.at && i.role !== "fence-tree" && i.role !== "fence-shrub").map((i) => ({ at: i.at as Point, r: i.area ? Math.max(i.area.w, i.area.h) / 2 + 4 : 6 }));
  let spot: Point = { x: 62, y: 92 };
  let best = Infinity;
  for (let x = 54; x <= 94; x += 2) {
    for (let y = 54; y <= 94; y += 2) {
      if (spots.some((s) => dist({ x, y }, s.at) < s.r + 3)) continue;
      const d = dist({ x, y }, { x: 62, y: 92 });
      if (d < best) {
        best = d;
        spot = { x, y };
      }
    }
  }
  const childPlant = plantById("linden");
  const child: Item = {
    id: nextId(),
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
  const rowB = items.filter((i) => i.role === "fence-tree" && i.label.includes("east fence"))[0] ?? rowA;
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
  land.boundary = [
    { x: 1, y: 1 },
    { x: 70, y: 1.5 },
    { x: 99, y: 1 },
    { x: 99, y: 99 },
    { x: 1, y: 99 },
  ];
  land.ecoregion = "Northern hardwood valleys";

  // a free spot near where we would like a piece, clear of everything already standing
  const standing = items
    .filter((i) => i.at && !i.row)
    .map((i) => ({ at: i.at as Point, r: i.area ? Math.max(i.area.w, i.area.h) / 2 : Math.max(1, matureCrown(i) / 2) }));
  const nearSpot = (pref: Point, size: number): Point => {
    let found = pref;
    let bestD = Infinity;
    for (let x = 6; x <= 94; x += 1) {
      for (let y = 6; y <= 94; y += 1) {
        const d = dist({ x, y }, pref);
        if (d >= bestD || standing.some((s) => dist({ x, y }, s.at) < s.r + size / 2 + 2)) continue;
        bestD = d;
        found = { x, y };
      }
    }
    standing.push({ at: found, r: size / 2 });
    return found;
  };
  const q = (role: Item["role"], label: string, at: Point, round: string, day: string, extra: Partial<Item> = {}) => {
    items.push({ qty: 1, ...extra, id: nextId(), role, label, at, when: "later", round, gift: { open: false }, touchedBy: "a", touchedAt: T(day, "18:10") });
  };
  q("creek", "the creek that runs down the east side", { x: 97, y: 24 }, "First spring", "2026-11-20", {
    path: [{ x: 97, y: 24 }, { x: 94.5, y: 40 }, { x: 96, y: 56 }, { x: 94.5, y: 72 }, { x: 97, y: 90 }],
  });
  q("swale", "the swale above the orchard that holds the rain", { x: 56, y: 50.5 }, "First spring", "2026-11-20", {
    path: [{ x: 56, y: 50.5 }, { x: 68, y: 51 }, { x: 80, y: 50.6 }, { x: 92, y: 51.2 }],
  });
  const tankAt = nearSpot({ x: 86, y: 55 }, 3);
  q("tank", "the rain tank by the house", tankAt, "First spring", "2026-11-20", { area: { w: 3, h: 3 } });
  const compostAt = nearSpot({ x: 63, y: 72 }, 2);
  q("compost", "the compost bays at the garden's edge", compostAt, "First spring", "2026-11-21", { area: { w: 2, h: 2 } });
  q("habitat", "An owl box in the old birch", { x: 3.5, y: 50 }, "First spring", "2026-11-21", {});
  const layerPlant = (layer: Layer, plantId: string, label: string, pref: Point, size: number, qty: number, round: string, day: string, area?: { w: number; h: number }) => {
    const p = plantById(plantId);
    const at = nearSpot(pref, size);
    q("layer-plant", label, at, round, day, { layer, plantId, qty, ...(area ? { area } : {}), ...(p ? { size: p.bareRoot ? "bare-root" : "potted" } : {}) });
  };
  layerPlant(1, "sweet-chestnut", "a sweet chestnut for the grandchildren to climb", { x: 10, y: 38 }, 8, 1, "First anniversary", "2026-11-22");
  q("layer-plant", "the elderberry by the gate, for the bees and for syrup", { x: 44, y: 93 }, "First anniversary", "2026-11-22", { layer: 3, plantId: "elderberry", qty: 2, size: "bare-root" });
  layerPlant(4, "rhubarb", "the rhubarb by the kitchen door", { x: 68, y: 49 }, 1.2, 3, "First anniversary", "2026-11-22");
  layerPlant(6, "garlic", "the garlic bed, planted on the shortest day", { x: 64, y: 80 }, 3, 40, "First autumn", "2026-11-23", { w: 3, h: 1.5 });
  q("layer-plant", "the grapevine between the house and the garden, climbing toward the sun", { x: 74, y: 60.6 }, "First anniversary", "2026-11-23", { layer: 7, plantId: "grape", qty: 2, size: "bare-root" });
  q("layer-plant", "the watercress in the shallow edge of the pond", { x: 84, y: 79 }, "First spring", "2026-11-23", { layer: 9, plantId: "watercress", qty: 6, area: { w: 4, h: 1 }, size: "potted" });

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
