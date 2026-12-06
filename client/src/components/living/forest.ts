/*
 * The food forest: 27 watercolor plants, three for each of the nine layers.
 * Sprites live in one atlas (/images/plants/food-forest-v2.avif, WebP beside it, 1024 wide;
 * food-forest-v2-sm.webp is the same atlas at 5/8 scale for phones).
 * rect = [x, y, w, h] in the full atlas. h = display height in CSS px on a
 * wide screen. ground = how far down the sprite the soil line sits (0..1),
 * so root crops and ponds sit in the land instead of on top of it.
 */

export type Plant = {
  id: string;
  name: string;
  layer: number;
  rect: [number, number, number, number];
  h: number;
  ground: number;
  note: string;
};

export const LAYERS = [
  "Canopy",
  "Sub-canopy",
  "Shrub",
  "Herbaceous",
  "Groundcover",
  "Root",
  "Climber",
  "Fungal",
  "Wetland",
] as const;

export const PLANTS: Plant[] = [
  { id: "mango", name: "Mango", layer: 1, rect: [263, 0, 339, 397], h: 220, ground: 0.93, note: "shade and sweetness for a hundred years" },
  { id: "avocado", name: "Avocado", layer: 1, rect: [606, 0, 306, 397], h: 209, ground: 0.93, note: "the butter tree" },
  { id: "coconut", name: "Coconut palm", layer: 1, rect: [0, 0, 259, 398], h: 241, ground: 0.949, note: "water, oil, rope and roof" },
  { id: "banana", name: "Banana", layer: 2, rect: [0, 402, 239, 338], h: 169, ground: 0.936, note: "a giant herb that feeds the soil" },
  { id: "papaya", name: "Papaya", layer: 2, rect: [243, 402, 236, 338], h: 174, ground: 0.945, note: "fruit in its first year" },
  { id: "cacao", name: "Cacao", layer: 2, rect: [483, 402, 233, 338], h: 164, ground: 0.936, note: "it loves the shade of taller trees" },
  { id: "coffee", name: "Coffee", layer: 3, rect: [153, 744, 191, 248], h: 113, ground: 0.899, note: "red cherries under the canopy" },
  { id: "hibiscus", name: "Hibiscus", layer: 3, rect: [348, 744, 171, 248], h: 108, ground: 0.899, note: "tea, color and pollinators" },
  { id: "blueberry", name: "Blue­berry", layer: 3, rect: [523, 744, 200, 248], h: 108, ground: 0.899, note: "a shrub that fruits for decades" },
  { id: "comfrey", name: "Comfrey", layer: 4, rect: [326, 1066, 193, 208], h: 85, ground: 0.911, note: "deep roots mine minerals for everyone" },
  { id: "lemongrass", name: "Lemon­grass", layer: 4, rect: [523, 1066, 202, 208], h: 92, ground: 0.911, note: "keeps pests guessing" },
  { id: "tulsi", name: "Holy basil", layer: 4, rect: [729, 1066, 141, 208], h: 85, ground: 0.911, note: "medicine by the doorstep" },
  { id: "strawberry", name: "Straw­berry", layer: 5, rect: [824, 1318, 196, 138], h: 53, ground: 0.848, note: "a living mulch you can eat" },
  { id: "nasturtium", name: "Nasturtium", layer: 5, rect: [0, 1530, 146, 138], h: 55, ground: 0.865, note: "peppery flowers, happy bees" },
  { id: "clover", name: "White clover", layer: 5, rect: [150, 1530, 159, 138], h: 48, ground: 0.848, note: "it pulls nitrogen from the air" },
  { id: "carrot", name: "Carrot", layer: 6, rect: [727, 744, 132, 248], h: 104, ground: 0.528, note: "sweetness stored below" },
  { id: "sweetpotato", name: "Sweet potato", layer: 6, rect: [0, 1066, 177, 248], h: 104, ground: 0.537, note: "leaves and roots, both food" },
  { id: "ginger", name: "Ginger", layer: 6, rect: [181, 1066, 141, 248], h: 104, ground: 0.593, note: "warmth from the rhizome" },
  { id: "passionfruit", name: "Passion­fruit", layer: 7, rect: [720, 402, 157, 318], h: 140, ground: 0.953, note: "a vine that climbs toward the light" },
  { id: "polebean", name: "Pole beans", layer: 7, rect: [881, 402, 140, 318], h: 140, ground: 0.953, note: "food that feeds the soil back" },
  { id: "grape", name: "Grape", layer: 7, rect: [0, 744, 149, 318], h: 140, ground: 0.953, note: "patient, generous, old" },
  { id: "oyster", name: "Oyster mush­room", layer: 8, rect: [426, 1318, 128, 148], h: 59, ground: 0.851, note: "it turns dead wood into dinner" },
  { id: "shiitake", name: "Shiitake", layer: 8, rect: [558, 1318, 133, 148], h: 57, ground: 0.816, note: "grown on fallen logs" },
  { id: "winecap", name: "Wine cap", layer: 8, rect: [695, 1318, 125, 148], h: 59, ground: 0.764, note: "the mycelium that builds the soil" },
  { id: "taro", name: "Taro", layer: 9, rect: [874, 1066, 140, 208], h: 90, ground: 0.811, note: "a staple of the wet ground" },
  { id: "lotus", name: "Lotus", layer: 9, rect: [120, 1318, 302, 205], h: 72, ground: 0.591, note: "rooted in mud, open to the sky" },
  { id: "cattail", name: "Cattail", layer: 9, rect: [0, 1318, 116, 208], h: 92, ground: 0.829, note: "it cleans the water as it grows" },
];

/* The sky fleet: seven solarpunk airships for the sky at the top of the
 * painting, where nothing grows. One atlas (/images/plants/airships.webp,
 * 2776 x 220). h = display height in CSS px on a wide screen. */
export type Ship = { id: string; name: string; rect: [number, number, number, number]; h: number; note: string };
export const SHIPS: Ship[] = [
  { id: "sunsail", name: "Sunsail balloon", rect: [0, 0, 234, 220], h: 150, note: "a glass gondola with gardens spilling over the rails" },
  { id: "twinhull", name: "Twin garden hull", rect: [237, 0, 439, 220], h: 118, note: "an orchard flying between two balloons" },
  { id: "turbine", name: "Turbine sphere", rect: [679, 0, 282, 220], h: 130, note: "it drinks the sun and the wind at once" },
  { id: "whale", name: "Sky whale", rect: [964, 0, 582, 220], h: 122, note: "a greenhouse riding under a whale of light" },
  { id: "vine", name: "Vine zeppelin", rect: [1550, 0, 595, 220], h: 112, note: "three balconies of flowers, end to end" },
  { id: "dragonfly", name: "Dragonfly explorer", rect: [2148, 0, 220, 220], h: 118, note: "a scout with a telescope and solar wings" },
  { id: "skyvillage", name: "Sky village", rect: [2371, 0, 405, 220], h: 165, note: "a whole village, taking the long way home" },
];

/* The village: ten solarpunk buildings you can place on the open land, in
 * the same watercolor and sepia ink as the plants. One sheet
 * (/images/plants/village.webp, 1024 x 727). rect = [x, y, w, h] in the
 * sheet, h = display height in CSS px on a wide screen, ground = where the
 * soil line sits (0..1), a = the article for "Placed a greenhouse". */
export type Building = {
  id: string;
  name: string;
  a: "a" | "an";
  rect: [number, number, number, number];
  h: number;
  ground: number;
  note: string;
};
export const VILLAGE_SHEET = { src: "/images/plants/village.webp", w: 1024, h: 727 };
export const BUILDINGS: Building[] = [
  { id: "cob", name: "Round cob home", a: "a", rect: [455, 542, 248, 178], h: 96, ground: 0.881, note: "earth walls that stay cool all summer" },
  { id: "hall", name: "Longhouse", a: "a", rect: [487, 332, 325, 192], h: 104, ground: 0.873, note: "where the whole village eats together" },
  { id: "greenhouse", name: "Greenhouse", a: "a", rect: [0, 332, 237, 207], h: 112, ground: 0.884, note: "tomatoes and basil all year" },
  { id: "tower", name: "Water tower", a: "a", rect: [325, 0, 216, 311], h: 168, ground: 0.931, note: "rain caught, stored and shared" },
  { id: "solar", name: "Solar array", a: "a", rect: [706, 542, 234, 178], h: 96, ground: 0.87, note: "sunlight for every home on the lane" },
  { id: "workshop", name: "Workshop", a: "a", rect: [544, 0, 297, 211], h: 114, ground: 0.918, note: "where we fix things instead of tossing them" },
  { id: "school", name: "Treehouse school", a: "a", rect: [0, 0, 322, 329], h: 178, ground: 0.932, note: "class up in the branches" },
  { id: "market", name: "Market stall", a: "a", rect: [232, 542, 220, 181], h: 98, ground: 0.893, note: "trade what you grew for what you need" },
  { id: "bath", name: "Bathhouse", a: "a", rect: [0, 542, 229, 185], h: 100, ground: 0.87, note: "warm water and slow evenings" },
  { id: "seeds", name: "Seed library", a: "a", rect: [240, 332, 244, 200], h: 108, ground: 0.903, note: "borrow a seed, bring back a handful" },
];

/* The scroll painting publishes how far it has traveled, so plants can grow
 * in the painted land and travel with it. */
type Listener = (offset: number, height: number) => void;
const listeners = new Set<Listener>();
/** bump when the paintings change, so cached copies (7 days) are not shown */
export const PAINT_V = "lum1";

export const paint = { offset: 0, height: 0, width: 0 };
export function publishPaint(offset: number, height: number, width: number) {
  paint.offset = offset;
  paint.height = height;
  paint.width = width;
  listeners.forEach((l) => l(offset, height));
}
export function onPaint(l: Listener) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
