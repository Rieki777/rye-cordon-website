# Writes the prompt files for the third set of sheets: homes in seven looks, the small buildings
# in the same hopeful, earthen, living-roofed style, and the plants that grow at the water's edge.
# Original art only: no artist names, no logos, no text in the image.
import os

HERE = os.path.dirname(os.path.abspath(__file__))
PLAN = (
    "Every one is drawn in strict plan view, looking STRAIGHT DOWN from the sky as on an architect's site plan, so only roofs are visible: "
    "no walls, no doors, no perspective. The style is an elegant, hopeful, nature-loving future: organic flowing forms, glazed ceramic and "
    "earthen roofs, living roofs, a little glass, small solar petals. Elegant, never cartoonish. "
)
P = {
    "homes-domes": (
        "A sprite sheet of 8 homes in a 4 by 2 grid. " + PLAN +
        "Top row: four different glazed ceramic dome homes. Each is one round dome roof seen from above, glazed in soft celadon, cream, pale turquoise "
        "or warm terracotta, with a spiral or petal pattern flowing out from a round glass skylight at its center, a small arc of solar petals on one side, "
        "and a rain chain leading to a small round water basin beside it. Bottom row: four different clusters of two or three linked domes of different sizes "
        "(a large dome joined to one or two smaller ones by short flowing curved passages), in a luminous pearly glaze of cream, celadon and pale gold, "
        "with round skylights and a small roof garden on one of the domes."
    ),
    "homes-earth": (
        "A sprite sheet of 12 homes in a 4 by 3 grid. " + PLAN +
        "Top row: four earthships, each a long home with the long side horizontal: along the lower long side a straight band of glazed sun-facing glass panes "
        "with green plants showing behind the glass, and along the upper long side a curved berm of earth and grass rising over the roof, a planted living roof, "
        "two round skylights and a few small solar panels. Middle row: four round cob houses, each a round earthen house with a living green roof of grasses and "
        "wildflowers, a round skylight at the center and a soft sculpted earthen rim. Bottom row: two bamboo pavilions (an eight-sided or round roof woven of "
        "split bamboo in a spiral basket weave, golden tan with green bamboo ribs), then two timber roundhouses (a conical roof of wooden shakes with a small smoke cap, warm brown)."
    ),
    "small-buildings": (
        "A sprite sheet of 8 small homestead buildings in a 4 by 2 grid. " + PLAN +
        "They are: a round gazebo of living woven willow, a ring of leafy crowns around an open center; a small round earthen bath house with a glazed ceramic dome "
        "and a tiny steam vent; an oval summer sleeping shelter with a roof woven of bamboo and reed; a small round hen house with a living green roof and a little ramp; "
        "a goat shelter with a curved woven roof and straw spilling out along one side; a round garden shed of cob with a living green roof; "
        "a long workshop with a planted roof and a row of solar shingles; and a small geodesic greenhouse dome of glass panes with plants showing inside."
    ),
    "water-edge": (
        "A sprite sheet of 18 small clumps of waterside plants in a 6 by 3 grid, each drawn in strict plan view, looking STRAIGHT DOWN from the sky exactly like a patch "
        "of forest floor seen from above: no plant is seen from the side, no stems standing up. Each is a small irregular soft-edged clump with clear white space around it. "
        "Top row: six clumps of moss and low marsh plants in different greens, some with tiny white or yellow marsh flowers. "
        "Middle row: six clumps of reeds and rushes seen from above as radiating blades in dark and light green, two with brown cattail heads and two with ferns. "
        "Bottom row: three groups of smooth mossy river stones, then three clumps of marsh marigold, iris leaves and forget-me-nots seen from above."
    ),
}
for k, v in P.items():
    open(os.path.join(HERE, "prompts", k + ".txt"), "w", encoding="utf-8").write(v + "\n")
print("ok", len(P))
