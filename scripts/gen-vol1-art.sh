#!/usr/bin/env bash
# Volume I art: "A Day in the Life of a ReGen NeighborGood".
# Same style anchor as Volume II so the series reads as one painted world.
# One image per spread, each graded to its hour of the day arc.
set -u
export PATH="$PATH:/c/Users/taren/.local/bin"
GEN=~/.claude/skills/nano-banana-pro/scripts/generate_image.py
OUT=client/public/images/book

STYLE="Hand-painted watercolor and soft gouache storybook illustration, warm and luminous, visible cold-press paper texture, soft edges, painterly and gentle, NOT photorealistic, no text or lettering anywhere. Same painted world and palette as a warm solarpunk regenerative village storybook: lush temperate food forest, earthen and timber homes, people of many ages and skin tones, animals living easily alongside them."

gen () {
  local name="$1"; shift
  if [ -f "$OUT/$name.webp" ]; then echo "skip $name"; return; fi
  echo "=== $name"
  uv run "$GEN" --prompt "$STYLE

Scene: $*" --filename "$OUT/$name.png" --resolution 2K 2>&1 | tail -1
}

gen "v1-cover-neighborgood" \
"Golden midday. A wide establishing view of a whole thriving NeighborGood village in a green valley: earthen and timber homes with living roofs tucked among food forest, a winding spring-fed creek, a natural swimming pond, a stone climbing tower on a hill, a central community pavilion, families and children and many animals moving through it. Deep abundance and peace. A cover illustration, generous open sky."

gen "v1-01-prelude" \
"Soft neutral daylight. A quiet writing nook inside an earthen home: a simple wooden desk by a round window looking out over rolling green food forest hills, an open notebook and pencil, a cup of herbal tea steaming, a cat or crow on the sill. Contemplative, the feeling of someone sitting down to write a letter to the past."

gen "v1-02-wake-up" \
"Pre-dawn indigo and rose, hour 0600. A family of three waking in a cosy earthen bedroom whose wall opens into a greenhouse of green leaves and vines. A man and woman eye-gazing tenderly, a toddler stirring between them. Soft moss floor, first birdsong light."

gen "v1-03-garden-greenhouse" \
"Gold-green early morning, hour 0615. Inside a lush attached greenhouse with live moss floors and hand-shaped clay mosaic floors: berry bushes and fruit heavy with blueberry, raspberry, strawberry, kale, greens, limes. A toddler with a fistful of berries and a huge grin. A man with a wicker basket picking breakfast, mid-delight over one impossibly plump purple-pink raspberry."

gen "v1-04-food-forest" \
"Bright morning light. Stepping out beneath a living trellis of apple trees woven with grape vines and beans into a rainbow canopy. Beyond, rolling hills of dense food forest. A crow perched on a man's shoulder, three squirrels beside a pile of acorns at the base of a great oak, a fox peeking from behind a chestnut tree. Chestnut trees thirty feet tall."

gen "v1-05-sunrise-tower" \
"Warm gold sunrise, hour 0717. A twenty foot tower of roughly stacked mossy stones on a hilltop, built as a climbing wall. A couple at the top holding hands, faces to the first direct rays cresting distant mountains. Below them a valley of food forest in morning mist. Soft barefoot paths of moss winding up the hill."

gen "v1-06-morning-swim" \
"Clear bright morning, hour 0900. A natural swimming pond with glassy water, geese and ducks resting on the surface, water lilies and filtering plants at the edges. Two swimmers mid-joy in the clean water, drinking as they swim. A spring-fed creek weaving away toward other homesteads."

gen "v1-07-play-bear" \
"High clear midday, hour 0930. A grassy meadow beside a natural swimming pond. A young bear barrelling out of the food forest and splashing into the water beside a delighted, giggling toddler. A father laughing on the shore. Beavers and ducks nearby. Total ease between the humans and the animals."

gen "v1-08-massage-pergola" \
"Warm high noon. An open-sided pergola beside a pond and community orchard, draped in flowering vines, with a massage table inside and a small greenhouse of aloe and avocado attached. A person gathering lavender, roses and lemongrass at the shore. A flock of geese performing acrobatics as they land on the water."

gen "v1-09-journey-center" \
"Early afternoon, hour 1400. A soft mossy walking path through dense food forest. A llama grazing on the planted walkway greens being hugged by a traveller. A group of thirty humans of all ages walking a Learning Journey through the trees behind. Otters bursting from the bushes. A child riding an alpaca. Playful and full of life."

gen "v1-10-community-center" \
"Afternoon, hour 1430. A large round community centre with a high vaulted timber roof and arched doorways, seen from outside across fifteen acres of artfully stewarded edible landscaping and a pond ringed with flowering water plants. People coming and going, a build site to one side with an earthen EarthShip home rising. Hundreds of species of flowers."

gen "v1-11-food-circle" \
"Amber late afternoon, hour 1630. A community potluck food circle: a long table laden with foraged and homegrown dishes, mushroom skewers, breads, bowls of greens and fruit. Villagers of every age arriving with gifts of food gathered on the walk over. Heads bowed for a moment of shared gratitude over the meal."

gen "v1-12-play-with-son" \
"Honey golden hour, hour 1700. A father and small son lying face to face on a soft moss patch in a meadow by a pond, eyes locked, both smiling enormously. A crow landing beside them to pick at a bowl of berries. Fireflies beginning. Deep, quiet love."

gen "v1-13-sunset-climb" \
"Violet and orange sunset, hour 1926. A family walking up a gentle hill path through berry thickets toward a ceremonial ground, gathering magenta berries in a basket. Mountain goats watching from a higher ridge. The last sliver of sun going down over a valley washed in deep twilight. Woodsmoke drifting from just over the crest."

gen "v1-14-fire-ceremony" \
"Deep blue night with firelight orange, hour 2000. A full moon ceremony: a great fire built for biochar with little smoke, two hundred villagers dancing, a drum circle, someone passing a plate of cacao balls and fermented medicinal drinks. Joy, movement, music, ecstatic community celebration under a full moon."

gen "v1-15-wolf-howl-night" \
"Deep night, full moon, stars. The dance stopped, the whole village standing utterly still with faces turned up toward a dark ridge where a wolf pack silhouettes howl. Many villagers howling back, heads thrown back. Then a family walking home under an enormous field of stars and the Milky Way, shooting stars overhead, a sleeping child on a shoulder."

echo "=== vol1 done"
