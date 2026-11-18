/*
 * The food forest: 27 watercolor plants, three for each of the nine layers.
 * Sprites live in one atlas (/images/plants/food-forest.webp, 1024 wide;
 * food-forest-sm.webp is the same atlas at 5/8 scale for phones).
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
  { id: "mango", name: "Mango", layer: 1, rect: [245, 0, 321, 379], h: 210, ground: 0.95, note: "shade and sweetness for a hundred years" },
  { id: "avocado", name: "Avocado", layer: 1, rect: [570, 0, 288, 379], h: 200, ground: 0.95, note: "the butter tree" },
  { id: "coconut", name: "Coconut palm", layer: 1, rect: [0, 0, 241, 380], h: 230, ground: 0.97, note: "water, oil, rope and roof" },
  { id: "banana", name: "Banana", layer: 2, rect: [0, 384, 221, 320], h: 160, ground: 0.96, note: "a giant herb that feeds the soil" },
  { id: "papaya", name: "Papaya", layer: 2, rect: [225, 384, 218, 320], h: 165, ground: 0.97, note: "fruit in its first year" },
  { id: "cacao", name: "Cacao", layer: 2, rect: [447, 384, 215, 320], h: 155, ground: 0.96, note: "it loves the shade of taller trees" },
  { id: "coffee", name: "Coffee", layer: 3, rect: [135, 708, 173, 230], h: 105, ground: 0.93, note: "red cherries under the canopy" },
  { id: "hibiscus", name: "Hibiscus", layer: 3, rect: [312, 708, 153, 230], h: 100, ground: 0.93, note: "tea, color and pollinators" },
  { id: "blueberry", name: "Blue­berry", layer: 3, rect: [469, 708, 182, 230], h: 100, ground: 0.93, note: "a shrub that fruits for decades" },
  { id: "comfrey", name: "Comfrey", layer: 4, rect: [127, 1012, 175, 190], h: 78, ground: 0.95, note: "deep roots mine minerals for everyone" },
  { id: "lemongrass", name: "Lemon­grass", layer: 4, rect: [306, 1012, 184, 190], h: 84, ground: 0.95, note: "keeps pests guessing" },
  { id: "tulsi", name: "Holy basil", layer: 4, rect: [494, 1012, 123, 190], h: 78, ground: 0.95, note: "medicine by the doorstep" },
  { id: "strawberry", name: "Straw­berry", layer: 5, rect: [632, 1246, 178, 120], h: 46, ground: 0.9, note: "a living mulch you can eat" },
  { id: "nasturtium", name: "Nasturtium", layer: 5, rect: [814, 1246, 128, 120], h: 48, ground: 0.92, note: "peppery flowers, happy bees" },
  { id: "clover", name: "White clover", layer: 5, rect: [0, 1437, 141, 120], h: 42, ground: 0.9, note: "it pulls nitrogen from the air" },
  { id: "carrot", name: "Carrot", layer: 6, rect: [655, 708, 114, 230], h: 96, ground: 0.53, note: "sweetness stored below" },
  { id: "sweetpotato", name: "Sweet potato", layer: 6, rect: [773, 708, 159, 230], h: 96, ground: 0.54, note: "leaves and roots, both food" },
  { id: "ginger", name: "Ginger", layer: 6, rect: [0, 1012, 123, 230], h: 96, ground: 0.6, note: "warmth from the rhizome" },
  { id: "passionfruit", name: "Passion­fruit", layer: 7, rect: [666, 384, 139, 300], h: 132, ground: 0.98, note: "a vine that climbs toward the light" },
  { id: "polebean", name: "Pole beans", layer: 7, rect: [809, 384, 122, 300], h: 132, ground: 0.98, note: "food that feeds the soil back" },
  { id: "grape", name: "Grape", layer: 7, rect: [0, 708, 131, 300], h: 132, ground: 0.98, note: "patient, generous, old" },
  { id: "oyster", name: "Oyster mush­room", layer: 8, rect: [288, 1246, 110, 130], h: 52, ground: 0.9, note: "it turns dead wood into dinner" },
  { id: "shiitake", name: "Shiitake", layer: 8, rect: [402, 1246, 115, 130], h: 50, ground: 0.86, note: "grown on fallen logs" },
  { id: "winecap", name: "Wine cap", layer: 8, rect: [521, 1246, 107, 130], h: 52, ground: 0.8, note: "the mycelium that builds the soil" },
  { id: "taro", name: "Taro", layer: 9, rect: [621, 1012, 122, 190], h: 82, ground: 0.84, note: "a staple of the wet ground" },
  { id: "lotus", name: "Lotus", layer: 9, rect: [0, 1246, 284, 187], h: 66, ground: 0.6, note: "rooted in mud, open to the sky" },
  { id: "cattail", name: "Cattail", layer: 9, rect: [747, 1012, 98, 190], h: 84, ground: 0.86, note: "it cleans the water as it grows" },
];

/* The scroll painting publishes how far it has traveled, so plants can grow
 * in the painted land and travel with it. */
type Listener = (offset: number, height: number) => void;
const listeners = new Set<Listener>();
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
