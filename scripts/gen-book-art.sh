#!/usr/bin/env bash
# Generate chapter art for "The Long Table at Ember Glen" (governance volume).
# One image per chapter, each colour-graded to its hour of the day arc,
# all sharing one style anchor so the book reads as a single painted world.
set -u
export PATH="$PATH:/c/Users/taren/.local/bin"
GEN=~/.claude/skills/nano-banana-pro/scripts/generate_image.py
OUT=client/public/images/book

STYLE="Hand-painted watercolor and soft gouache storybook illustration, warm and luminous, visible cold-press paper texture, soft edges, painterly and gentle, NOT photorealistic, no text or lettering anywhere. Same painted world and palette as a warm solarpunk regenerative village storybook: lush temperate food forest, earthen and timber homes, people of many ages and skin tones, animals living easily alongside them."

gen () { # gen <filename> <scene prompt>
  local name="$1"; shift
  if [ -f "$OUT/$name.webp" ]; then echo "skip $name (exists)"; return; fi
  echo "=== generating $name"
  uv run "$GEN" --prompt "$STYLE

Scene: $*" --filename "$OUT/$name.png" --resolution 2K 2>&1 | tail -1
}

gen "ch1-dawn-waking" \
"Pre-dawn indigo and rose light, hour 0600. Inside a cosy earthen bedroom whose south wall is a living greenhouse: green leaves and vines pressed against glass, soft moss floor, hand-shaped clay floor mosaics. A young father sits up on a low bed, a sleeping woman beside him with one hand open on the blanket, and a toddler curled between them. First birdsong light coming through the leaves. Deep tenderness and quiet."

gen "ch2-garden-trellis" \
"Gold-green early morning light, hour 0615. A father with a wicker basket walking beneath a living trellis: seven kinds of apple tree woven overhead with grape vines and climbing beans into a ceiling of fruit and colour. A toddler stuffing berries into his grinning mouth. A crow perched on the man's shoulder. Three squirrels beside a pile of acorns at the base of a great oak. Abundance spilling everywhere."

gen "ch3-game-board" \
"Clear late-morning light, hour 1100. Inside a round community hall with a high vaulted timber roof and arched open doorways. A large glowing touchscreen on the wall shows a simple, friendly diagram of community proposals and shared resources, all soft glowing shapes and coloured dots, absolutely no readable text. Villagers of different ages gather near it, some pointing and discussing, relaxed and unhurried. Sunlight pouring through the arches onto a warm wooden floor."

gen "ch4-earthship-build" \
"High clear midday light, hour 1430. A community house-build in progress: a curved earthen wall made of rammed old tires and hemp-crete, half finished, with a sculptural rounded roofline. Six or seven people of mixed ages working together, one pounding earth into a tire with a tamper, others carrying materials and laughing. Scaffolding of lashed poles. Food forest all around, chestnut trees thirty feet tall. Sweat, warmth, easy teamwork."

gen "ch5-sweat-lodge" \
"Amber and honey late-afternoon light going toward dusk, hour 1800. A low dome sweat lodge of bent saplings covered in heavy blankets, sitting beside a still pond. Outside, a keeper tends a fire pit of glowing stones with a long wooden fork, steam and smoke rising into golden air. A few people in simple cloth wraps sit quietly on the earth nearby, heads bowed, waiting to enter. Reverent, warm, cleansing. A sense of preparation before something important."

gen "ch6-assembly-decision" \
"Violet dusk with warm lantern light, hour 1900. The heart of the story: a great long communal table under an open pavilion after a shared feast, plates cleared. Hundreds of villagers of every age listening intently. A woman standing to speak, hands open, while an elder woman seated nearby gestures over a simple hand-drawn map of a watershed laid on the table. A weathered visitor woman sits among them as an equal, listening. Faces serious, warm, engaged, nobody angry. The feeling of a whole community thinking together and about to choose generosity."

gen "ch7-fire-wolf-howl" \
"Deep blue night with firelight orange, hour 2000. A huge full moon over a ridge. Two hundred villagers around a great ceremonial fire, drums lowered, everyone standing utterly still with faces turned up toward the ridgeline, some with heads thrown back mid-howl. On the distant dark ridge, the small silhouettes of a wolf pack, howling back. Stars spilling across a cloudless sky. Awe, wildness, communion between the village and the returning wild."

gen "ch8-walking-home" \
"Deep starlit night, hour 2130. A young family walking a soft moss path home through the dark food forest, the father carrying a sleeping toddler on his shoulder, the mother beside him with a hand on his back. A shooting star crossing an enormous field of stars and the Milky Way above the trees. Fireflies. The distant glow of the ceremonial fire behind them. Peace, completion, safety."

echo "=== all done"
