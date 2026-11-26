# The painted art of the Space of Love map

The map's watercolor sprites live in `client/public/images/space/` as WebP atlases, with their catalog in `client/src/components/wedding/map/atlas.ts`. This folder holds what made them, so more can be painted in the same hand.

- `prompts/`: the words each sheet was generated from. `_style.txt` is the shared style line.
- `sheets/`: the generated source sheets, on plain white.
- `gen.sh` and `genall.sh`: generate a sheet (needs `GEMINI_API_KEY` and the path to the image skill's script in `NANO_BANANA`).
- `mkprompts.py`, `mkprompts_gardens.py` and `mkprompts_homes.py`: write the prompt files. The third holds the homes in their seven looks, the small buildings in the same earthen, living-roofed style, and the plants of the water's edge.
- The first two: `mkprompts.py` and `mkprompts_gardens.py`. The second holds the gardens through the seasons (patches of mixed polyculture and of annuals on turned earth, and the garden in rows), the forest floor, and the plan views of the small homestead things.
- `prompts/extras.txt` and `sheets/extras.webp`: the mound, the gate with its living arch, the terracotta pot, saplings and stepping stones, painted from straight above.
- `build_atlas.py`: keys white to transparent, trims each sprite, packs the atlases at two sizes and writes the catalog. It reads the sheets as PNG from `gen/` (which git ignores), so convert the WebP sheets into `gen/` first.

The art is original, made for this project, and is covered by the repository's NOTICE.
