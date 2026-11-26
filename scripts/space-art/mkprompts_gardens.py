# Writes the prompt files for the second set of sheets: the three gardens through the seasons,
# the forest floor, and strict plan views of the small homestead things.
# Original art only: no artist names, no logos, no text in the image.
import os

HERE = os.path.dirname(os.path.abspath(__file__))

PATCH = (
    "A sprite sheet of 12 patches of garden ground in a 4 by 3 grid. Every patch is drawn in strict plan view, looking STRAIGHT DOWN from the sky "
    "as a bird or a drone camera sees it, exactly like a patch of forest floor seen from above: a flat, round-ish carpet of leaves and flowers "
    "with an irregular soft edge and clear white space around it. No plant is seen from the side: no stems standing up, no trunks, no horizon, no perspective. "
    "A bean pole tipi appears only as a tiny ring of pole tips with leaves around it. A young tree appears only as a small round leafy crown. "
    "The first eight (the top two rows) are patches of a mixed polyculture food garden {when}: no beds, no rows and no straight lines at all, "
    "a dense blended tapestry of many different plants growing together, filling the whole patch: {poly} "
    "Every patch is different. It reads as abundance, like a flowering meadow you can eat, seen from above. "
    "The last four (the bottom row) are small patches of annual vegetables on bare turned brown earth, seen from straight above: {annual} "
    "The brown turned soil shows between and around the plants."
)

P = {
    "garden-spring": PATCH.format(
        when="in spring",
        poly="fresh pale green seedlings and young leaves, lettuce and radish rosettes, peas climbing a small pole tipi, chives in lilac flower, strawberry plants in white flower, tulips and forget-me-nots, young kale, a small currant bush in new leaf, and in two of the patches a very young fruit tree in pink blossom. A little dark soil still shows between the plants.",
        annual="one of small squash seedlings on low mounds, one of short corn shoots seen from above as small star-shaped rosettes, one of pea shoots and lettuce, one of young salad greens with a few marigold seedlings.",
    ),
    "garden-summer": PATCH.format(
        when="in high summer",
        poly="leafy greens and lettuces, big squash leaves with yellow flowers, climbing beans on a small pole tipi, feathery carrot and dill tops, calendula, nasturtium and borage flowers, herbs, kale, tomatoes with red fruit, a small berry bush, and in two of the patches a very young fruit tree with a small round green crown.",
        annual="one of sprawling squash with a few orange fruits, one small block of corn seen from above as star-shaped leaf rosettes with tassels, one tangle of beans and greens, one of mixed flowers and salad greens.",
    ),
    "garden-autumn": PATCH.format(
        when="in autumn",
        poly="golds, ambers and rusts among the last greens: ripe pumpkins and squash on fading vines, seed heads, red and purple kale, sunflowers gone to seed, dried bean pods on a small pole tipi, marigolds, chard with red stems, fallen leaves, and in two of the patches a very young fruit tree with a small golden crown.",
        annual="one of orange pumpkins on withered vines, one small block of dry corn stalks seen from above, one of dried bean vines and chard, one of marigolds and autumn greens.",
    ),
    "garden-winter": PATCH.format(
        when="resting in winter",
        poly="straw and leaf mulch in pale gold and soft brown covering most of the ground, with hardy kale, leeks and a few evergreen herbs showing green, bare stems and dry seed heads, a bare pole tipi, a light dusting of frost, and in two of the patches a very young fruit tree with bare branches.",
        annual="each a patch of turned earth under straw mulch: one with a few leeks, one with corn stubble, one with kale, one with only straw and a few dry stems.",
    ),
    "garden-rows": (
        "A sprite sheet of 4 rectangular kitchen gardens in a 2 by 2 grid, each seen from directly above with the long side horizontal: "
        "the same garden of straight parallel vegetable beds with narrow straw paths between them, in four seasons. "
        "Top left, spring: dark soil beds with rows of small green seedlings, lettuce rosettes and pea shoots. "
        "Top right, summer: full green rows of cabbages, lettuces, carrots, beans and chard with a few flowers at the ends. "
        "Bottom left, autumn: rows of pumpkins, red and purple kale, leeks and fading yellow leaves. "
        "Bottom right, winter: the beds covered in pale straw mulch with two rows of leeks and kale and a light frost."
    ),
    "floor": (
        "A sprite sheet of 8 patches of forest floor in a 4 by 2 grid, each seen from directly above, each an irregular soft-edged patch about the same size "
        "with clear white space around it. Top row, the green season: four patches of woodland floor with ferns seen from above as green rosettes, moss, "
        "wild strawberry and violets, a few small mushrooms and scattered twigs on soft brown leaf mould. Bottom row, autumn: four patches of fallen leaves "
        "in gold, amber, red and brown lying thick on the ground, with clusters of mushrooms seen from above as round caps, a few acorns and twigs, "
        "and one or two faded ferns."
    ),
    "topdown": (
        "A sprite sheet of 12 small homestead objects in a 4 by 3 grid. Every one is drawn in strict plan view, looking STRAIGHT DOWN from the sky as on an "
        "architect's site plan, so only tops and roofs are visible: no side walls, no fronts, no legs, no perspective. They are: a round stone well "
        "(a ring of stones around a dark circle of water, with a small wooden crossbeam over it); a round rainwater tank (a circular ribbed metal lid with a small hatch); "
        "a log beehive (only its small pitched bark roof, a rounded rectangle with a ridge line down the middle); three such beehive roofs together; "
        "a bird nest box (only its small square wooden roof); a closed wooden field gate (a long thin wooden bar between two round post tops); "
        "a hen house (a small pitched shingle roof with a ridge line and a tiny ramp); a goat shelter (a simple lean-to plank roof with straw spilling out along one side); "
        "a wooden bench (three parallel planks); a woven straw skep beehive (concentric coiled rings); a compost heap (a round mound of brown and green); "
        "and a tree stump (rings of wood)."
    ),
    "round": (
        "A sprite sheet of 8 small round buildings in a 4 by 2 grid. Every one is drawn in strict plan view, looking STRAIGHT DOWN from the sky as on an "
        "architect's site plan, so only the round roof is visible: no walls, no doors, no perspective. They are: a roundhouse with a conical thatched reed roof "
        "(rings of thatch around a small smoke hole at the center); a roundhouse with a conical wood-shingle roof; a round cob house with a living green sod roof "
        "and a small round skylight; a yurt with a pale canvas roof and a round crown ring at its center; a round tool shed with a conical plank roof; "
        "a round stone store with a slate roof; a small round greenhouse dome of glass panes with plants showing inside; and a round hen house with a small "
        "conical shingle roof."
    ),
}
for k, v in P.items():
    open(os.path.join(HERE, "prompts", k + ".txt"), "w", encoding="utf-8").write(v + "\n")
print("ok", len(P))
