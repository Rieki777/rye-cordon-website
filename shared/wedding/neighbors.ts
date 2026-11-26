/*
 * Wild neighbors: the wild animals a household can make room for, and the
 * home each one needs. They are welcomed, never used: a record says what the
 * animal eats and does in its own life, never what it does for us. Nobody has published an open list
 * that links wild animals to homes people can build, so this is ours, written
 * from mainstream natural history. Our own records are CC BY-SA 4.0, like the
 * plant library, and the credit is "Space of Love contributors".
 *
 * A record is a kind of animal at the level a beginner can recognize: a
 * species where one is iconic and widespread (the barn owl), otherwise a group
 * (solitary bees, small insect-eating bats). Each one says where it lives
 * (realm and climate), how it lives, how well that is known, the
 * home to build or leave, how much land it is fair to suggest it for, and the
 * GBIF backbone keys that count as this neighbor when asking who has been
 * recorded near a place.
 *
 * Nothing here is about keeping, breeding, handling or eating any animal, and
 * nothing promises a result. A line marked "unsure" is a cautious middle that
 * a person with local knowledge should check.
 *
 * Pure functions, no React and no network.
 */

import { landArea } from "./geometry";
import type { Strength } from "./guilds";
import type { Climate, Land, Plan } from "./types";

/** The seven biogeographic realms (Udvardy's, as most field guides use them). */
export type Realm = "Nearctic" | "Palearctic" | "Neotropic" | "Afrotropic" | "Indomalayan" | "Australasia" | "Oceania";
export const REALMS: Realm[] = ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"];

export type NeighborGroup = "bird" | "mammal" | "amphibian" | "reptile" | "insect" | "other";

/** What the neighbor does for a homestead. Used to give a varied spread. */
export type NeighborJob = "pollination" | "slugs" | "rodents" | "mosquitoes" | "caterpillars" | "aphids" | "insects" | "seeds" | "soil";

export const JOB_WORDS: Record<NeighborJob, string> = {
  pollination: "pollination",
  slugs: "slugs and snails",
  rodents: "mice and voles",
  mosquitoes: "mosquitoes",
  caterpillars: "caterpillars",
  aphids: "aphids",
  insects: "insects",
  seeds: "seed carrying",
  soil: "making soil",
};

export interface Neighbor {
  id: string;
  name: string;
  group: NeighborGroup;
  realms: Realm[];
  climates: Climate[];
  /** the work it does, as tags, for a varied spread */
  jobs: NeighborJob[];
  /** one plain sentence of how it lives: what it eats and does in its own life */
  job: string;
  /** how well that work is backed */
  strength: Strength;
  /** what to build or leave, concretely */
  home: string;
  /** the label for the map item: "An owl box" */
  homeLabel: string;
  /** a home this neighbor shares with a piece the designer already has: the pond, or a hedgerow */
  via?: "pond" | "hedgerow";
  /** the smallest land, in square meters, where it is fair to suggest it */
  minLandM2: number;
  /** what else it needs */
  needs: string[];
  /** GBIF backbone keys (families, genera or orders) that count as this neighbor */
  gbifTaxa: number[];
  /** one line of caution */
  care: string;
}

/** The facet GBIF counts each key under: a key's rank. */
export type GbifFacet = "classKey" | "orderKey" | "familyKey" | "genusKey";

export const NEIGHBOR_LICENSE = "Space of Love contributors, CC BY-SA 4.0";

/** The wild neighbors, in no particular order. */
export const NEIGHBORS: Neighbor[] = [
  {
    id: "barn-owl",
    name: "Barn owls",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["rodents"],
    job: "Hunts mice, voles and rats at night over open ground, and raises its young in a dark, quiet hollow.",
    strength: "well shown",
    home: "A barn owl box about 40 by 40 by 60 cm inside, with an entrance hole about 15 cm across, set 4 to 5 m up inside a barn or on a sturdy post or tree trunk, facing away from the weather, with rough grass beside it.",
    homeLabel: "An owl box",
    minLandM2: 20000,
    needs: ["rough grass to hunt over", "a quiet barn, post or old tree to nest in", "dark nights", "no rat poison anywhere nearby"],
    // Tytonidae
    gbifTaxa: [5292],
    care: "Never use rat poison, because it passes up to the owl. Some places protect owl nests, so check local rules before putting up a box.",
  },
  // unsure: hole sizes differ between small owl species, so I chose a middle size and the person should read up on the owls of their place
  {
    id: "small-owls",
    name: "Small owls",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["rodents", "insects"],
    job: "Hunt moths, beetles, mice and voles in the dark, and roost by day in old trees.",
    strength: "widely practiced",
    home: "A small owl box with an entrance hole about 8 cm across, 3 to 5 m up on a tree trunk with a clear flight path, or an old hollow tree left standing where it is safe.",
    homeLabel: "A small owl box",
    minLandM2: 3000,
    needs: ["old trees or a hollow trunk", "dark nights", "some open ground with long grass", "no poisons"],
    // Strigidae
    gbifTaxa: [9348],
    care: "Check local rules before putting up a box for a protected owl. Keep boxes out of reach of cats.",
  },
  // unsure: the box shape that suits kestrels differs by continent, so I gave a middle size
  {
    id: "kestrels",
    name: "Kestrels and small falcons",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["rodents", "insects"],
    job: "Hover over open ground looking for voles, mice and big insects such as grasshoppers.",
    strength: "widely practiced",
    home: "A kestrel box about 30 cm square and 40 cm tall, with a round hole about 8 cm across (or an open front where the local kestrels prefer it), 4 to 6 m up on a post or a barn gable looking over open ground.",
    homeLabel: "A kestrel box",
    minLandM2: 10000,
    needs: ["open grass or meadow to hunt over", "a high, quiet perch", "no rodent poison"],
    // Falco
    gbifTaxa: [2480996],
    care: "Keep it clear of cats and of busy doorways. Check local rules, since some falcons are protected.",
  },
  {
    id: "swallows",
    name: "Swallows and martins",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["mosquitoes", "insects"],
    job: "Catch midges, flies and other flying insects over fields and water, and build mud nests under eaves.",
    strength: "well shown",
    home: "A ledge or small shelf about 15 cm wide under the eaves or inside an open barn, a muddy puddle edge in spring for nest mud, and old nests left in place.",
    homeLabel: "A nest shelf for swallows",
    minLandM2: 200,
    needs: ["open sky and open ground", "mud in spring", "a dry ledge under a roof", "no insect sprays"],
    // Hirundinidae
    gbifTaxa: [5248],
    care: "Leave nests alone while birds are using them. A board fixed under the nest can catch droppings.",
  },
  // unsure: boxes work best for a few species and in some regions only, so I called the claim tradition
  {
    id: "swifts",
    name: "Swifts and swiftlets",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["insects", "mosquitoes"],
    job: "Spend nearly their whole lives in the air feeding on flying insects, and come down only to nest under roofs.",
    strength: "tradition says",
    home: "A swift box at least 5 m up under the eaves of a house or barn, with a clear flight path in front of it. Where chimney swifts live, an old open chimney or a tower does the same work.",
    homeLabel: "A swift box",
    minLandM2: 300,
    needs: ["a tall building or old chimney", "open sky", "no insect sprays"],
    // Apodidae
    gbifTaxa: [2993],
    care: "Swifts come back to the same place each year, so leave a used box where it is.",
  },
  {
    id: "tits",
    name: "Tits and chickadees",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Afrotropic", "Indomalayan"],
    climates: ["cold", "temperate", "mediterranean", "subtropical"],
    jobs: ["caterpillars", "insects"],
    job: "Raise their young on caterpillars and small insects, flying back to the nest hundreds of times a day in spring.",
    strength: "well shown",
    home: "A nest box with a round hole about 28 mm across, 1.5 to 4 m up on a tree or wall, out of the afternoon sun and facing away from the wind. Add a small pile of dead leaves and old stems below.",
    homeLabel: "A small nest box",
    minLandM2: 100,
    needs: ["a few trees or tall shrubs", "caterpillars on native plants", "no insect sprays"],
    // Paridae
    gbifTaxa: [9327],
    care: "Keep boxes away from cats. Clean one out in late winter, once the birds have gone.",
  },
  {
    id: "wrens",
    name: "Wrens",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Neotropic"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["insects"],
    job: "Pick spiders, beetles and small caterpillars out of thick low plants and brush.",
    strength: "widely practiced",
    home: "A brush pile or a thick low shrub for roosting, and for those who like a box, a wren box with a hole about 28 mm across, 1.5 to 3 m up in dense cover.",
    homeLabel: "A brush pile for wrens",
    minLandM2: 100,
    needs: ["thick low cover", "leaf litter", "no insect sprays"],
    // Troglodytidae
    gbifTaxa: [9355],
    care: "Keep cats away from low nests. Some wrens use old boxes, so leave a spent nest until winter.",
  },
  {
    id: "bluebirds",
    name: "Bluebirds",
    group: "bird",
    realms: ["Nearctic"],
    climates: ["cold", "temperate", "mediterranean", "subtropical"],
    jobs: ["insects", "caterpillars"],
    job: "Catch grasshoppers, beetles and caterpillars in short grass and meadows.",
    strength: "widely practiced",
    home: "A nest box with a round hole about 38 mm across, about 1.5 m up on a post at the edge of open grass, with the post smooth so climbers cannot reach it.",
    homeLabel: "A bluebird box",
    minLandM2: 2000,
    needs: ["short grass and meadow", "a few perches", "no insect sprays"],
    // Sialia
    gbifTaxa: [2490934],
    care: "Check the box through the season. Check local rules before putting up a box.",
  },
  {
    id: "robins-flycatchers",
    name: "Robins, redstarts and flycatchers",
    group: "bird",
    realms: ["Palearctic", "Afrotropic", "Indomalayan", "Australasia"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["insects"],
    job: "Catch beetles, flies and caterpillars, often by watching from a low perch.",
    strength: "widely practiced",
    home: "An open-fronted nest box 1 to 2 m up, hidden in ivy, a thick shrub or against a wall, with a perch nearby.",
    homeLabel: "A half-open nest box",
    minLandM2: 100,
    needs: ["thick shrubs or ivy", "low perches", "leaf litter", "no insect sprays"],
    // Muscicapidae
    gbifTaxa: [9322],
    care: "Keep boxes out of reach of cats. Do not trim hedges while birds are nesting.",
  },
  {
    id: "phoebes",
    name: "Phoebes and tyrant flycatchers",
    group: "bird",
    realms: ["Nearctic", "Neotropic"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["insects", "mosquitoes"],
    job: "Snap flying insects out of the air from a fence post or branch.",
    strength: "widely practiced",
    home: "A nest shelf about 15 cm square under a porch roof or eave, with bare mud or fibers nearby, and a post or branch to watch from.",
    homeLabel: "A nest shelf for phoebes",
    minLandM2: 200,
    needs: ["open ground and perches", "a dry ledge under a roof", "mud for the nest", "no insect sprays"],
    // Tyrannidae
    gbifTaxa: [5291],
    care: "Leave a used nest in place until the birds have gone.",
  },
  // unsure: treecreepers use bark slot boxes instead, so the box here is for nuthatches only
  {
    id: "nuthatches",
    name: "Nuthatches and treecreepers",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Indomalayan"],
    climates: ["cold", "temperate", "mediterranean", "subtropical"],
    jobs: ["insects", "seeds"],
    job: "Search bark crevices for insects and their eggs all winter, and tuck seeds away to eat later.",
    strength: "widely practiced",
    home: "Old trees with rough bark left standing, a mix of oaks, pines or other large trees, and a nest box with a hole about 32 mm across, 3 to 5 m up on a trunk.",
    homeLabel: "A nuthatch box",
    minLandM2: 2000,
    needs: ["old trees with rough bark", "nut and seed trees", "no insect sprays"],
    // Sittidae
    gbifTaxa: [5283],
    care: "Leave dead standing wood where it is safe. Nuthatches plaster the hole with mud, so do not clean it out.",
  },
  {
    id: "woodpeckers",
    name: "Woodpeckers",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["insects", "seeds"],
    job: "Dig beetle grubs out of dead wood, and the old holes they leave become homes for owls, bats and bees.",
    strength: "widely practiced",
    home: "A dead standing tree left where it is safe to fall, or a trunk at least 30 cm across set upright in the ground as a post.",
    homeLabel: "A standing dead tree",
    minLandM2: 1000,
    needs: ["dead standing wood", "old trees", "no poisons"],
    // Picidae
    gbifTaxa: [9333],
    care: "Only leave a dead tree where it cannot fall on a home, a path or a fence. If in doubt, ask a local tree worker.",
  },
  {
    id: "sunbirds",
    name: "Sunbirds",
    group: "bird",
    realms: ["Afrotropic", "Indomalayan", "Australasia"],
    climates: ["mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["pollination", "insects"],
    job: "Sip nectar from tubular flowers, carrying pollen from bloom to bloom, and catch small insects for their young.",
    strength: "widely practiced",
    home: "A tangle of unclipped shrubs and flowers with tubular blooms through every season, with a dripping water source close by.",
    homeLabel: "A sunbird flower patch",
    minLandM2: 100,
    needs: ["flowers through the season", "dense shrubs for nests", "water", "no poisons"],
    // Nectariniidae
    gbifTaxa: [5259],
    care: "Keep cats away from low nests. Choose plants native to your place.",
  },
  {
    id: "hummingbirds",
    name: "Hummingbirds",
    group: "bird",
    realms: ["Nearctic", "Neotropic"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["pollination", "insects"],
    job: "Sip nectar from tubular flowers, carrying pollen as they go, and catch small insects and spiders too.",
    strength: "widely practiced",
    home: "Tubular flowers through the whole season, a few shrubs or small trees for nests, and a gentle drip or mist of water, all in one sunny spot.",
    homeLabel: "A hummingbird flower patch",
    minLandM2: 100,
    needs: ["flowers through the season", "shrubs and small trees for nests", "water", "no poisons"],
    // Trochilidae
    gbifTaxa: [5289],
    care: "Plants do this work better than feeders. Choose flowers native to your place, and keep cats in at nesting time.",
  },
  {
    id: "honeyeaters",
    name: "Honeyeaters",
    group: "bird",
    realms: ["Australasia", "Oceania"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["pollination", "insects"],
    job: "Visit native flowers for nectar, carrying pollen as they go, and catch insects for their young.",
    strength: "widely practiced",
    home: "A thick planting of native nectar shrubs and trees such as grevilleas, banksias and eucalypts, with dense prickly shrubs below for nests.",
    homeLabel: "A honeyeater flower patch",
    minLandM2: 500,
    needs: ["native nectar flowers", "dense prickly shrubs", "water", "no poisons"],
    // Meliphagidae
    gbifTaxa: [9319],
    care: "Keep cats in at night. Choose plants native to your own part of the land.",
  },
  // unsure: the research on white-eyes taking aphids is thin, so I called the work practiced rather than shown
  {
    id: "white-eyes",
    name: "White-eyes",
    group: "bird",
    realms: ["Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["insects", "pollination"],
    job: "Search through leaves for small insects such as aphids and scale insects, and sip from flowers on the way.",
    strength: "widely practiced",
    home: "A thick hedge or shrub layer of native plants with fruit and flowers, close to a tree or two.",
    homeLabel: "A hedge for white-eyes",
    via: "hedgerow",
    minLandM2: 300,
    needs: ["native shrubs and fruit", "thick leafy cover", "no insect sprays"],
    // Zosteropidae
    gbifTaxa: [9359],
    care: "Keep cats away from low nests.",
  },
  {
    id: "fruit-doves",
    name: "Fruit doves and fruit pigeons",
    group: "bird",
    realms: ["Indomalayan", "Australasia", "Oceania"],
    climates: ["subtropical", "tropical"],
    jobs: ["seeds"],
    job: "Eat forest fruits whole and drop the seeds far away, where new trees can start.",
    strength: "well shown",
    home: "Native fruiting trees left to grow tall, with a dense canopy and thick shrubs under them. There is no box to build.",
    homeLabel: "Fruit trees for pigeons",
    minLandM2: 5000,
    needs: ["native fruiting trees", "dense canopy", "quiet", "no hunting nearby"],
    // Ptilinopus, Ducula
    gbifTaxa: [2495499, 2495933],
    care: "Keep dogs and cats away from the forest floor in nesting season.",
  },
  {
    id: "thrushes",
    name: "Thrushes and blackbirds",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["slugs", "seeds"],
    job: "Turn over leaf litter for worms, snails and beetles, and carry berry seeds to new places.",
    strength: "widely practiced",
    home: "A thick hedgerow or shrub layer of native berry plants with fallen leaves left under it.",
    homeLabel: "A hedge for thrushes",
    via: "hedgerow",
    minLandM2: 200,
    needs: ["leaf litter", "native berry shrubs", "damp soil", "no slug pellets"],
    // Turdidae
    gbifTaxa: [5290],
    care: "Never use slug pellets, because they poison the thrush.",
  },
  {
    id: "jays",
    name: "Jays",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Neotropic"],
    climates: ["cold", "temperate", "mediterranean", "subtropical"],
    jobs: ["seeds"],
    job: "Bury acorns and nuts, and the ones they forget grow into oaks and other trees.",
    strength: "well shown",
    home: "Oaks, hazels or other nut trees growing in a mixed woodland edge, with room to bury seeds in open soil nearby.",
    homeLabel: "A nut tree grove for jays",
    minLandM2: 2000,
    needs: ["nut and acorn trees", "open soil for burying", "mixed woodland edge"],
    // Garrulus, Cyanocitta, Aphelocoma, Perisoreus
    gbifTaxa: [2482462, 2482592, 2482394, 2482435],
    care: "No box is needed. Nut trees can take many years to bear.",
  },
  {
    id: "warblers",
    name: "Warblers",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["caterpillars", "insects"],
    job: "Pick caterpillars, aphids and small insects off leaves, especially in spring.",
    strength: "well shown",
    home: "A hedgerow of native shrubs and small trees with tall grass at its foot, left unclipped through the nesting season.",
    homeLabel: "A hedge for warblers",
    via: "hedgerow",
    minLandM2: 300,
    needs: ["thick shrubs", "tall grass", "caterpillars on native plants", "no insect sprays"],
    // Phylloscopidae, Parulidae, Acrocephalidae, Sylviidae
    gbifTaxa: [6100963, 5263, 6101019, 5285],
    care: "Do not trim the hedge while birds are nesting.",
  },
  // unsure: the work is real but the home is only a habitat, so I called it tradition
  {
    id: "cuckoos",
    name: "Cuckoos",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["caterpillars"],
    job: "Eat hairy caterpillars that most other birds leave alone.",
    strength: "tradition says",
    home: "A hedgerow and edge of native trees and shrubs where caterpillars live, with some tall trees to call from.",
    homeLabel: "A hedge for cuckoos",
    via: "hedgerow",
    minLandM2: 3000,
    needs: ["caterpillars on native plants", "trees and hedges", "no insect sprays"],
    // Cuculidae
    gbifTaxa: [9309],
    care: "No box or cage helps a cuckoo. Plant, and wait.",
  },
  {
    id: "bulbuls",
    name: "Bulbuls and fruit-eating songbirds",
    group: "bird",
    realms: ["Afrotropic", "Indomalayan"],
    climates: ["subtropical", "tropical"],
    jobs: ["seeds", "insects"],
    job: "Eat fruit and carry the seeds, and take insects for their young.",
    strength: "widely practiced",
    home: "Native fruiting shrubs and small trees planted in a thick edge, with a tall tree or two to perch in.",
    homeLabel: "A fruit hedge for songbirds",
    via: "hedgerow",
    minLandM2: 500,
    needs: ["native fruiting shrubs", "perches", "water", "no poisons"],
    // Pycnonotidae
    gbifTaxa: [5277],
    care: "Choose plants native to your place. Keep cats away from nests.",
  },
  {
    id: "tanagers",
    name: "Tanagers and fruit-eating songbirds",
    group: "bird",
    realms: ["Nearctic", "Neotropic"],
    climates: ["subtropical", "tropical"],
    jobs: ["seeds", "insects"],
    job: "Eat forest fruits and carry the seeds, and take insects too.",
    strength: "widely practiced",
    home: "A planting of native fruiting trees and shrubs, with thick low growth and flowers.",
    homeLabel: "A fruit planting for tanagers",
    via: "hedgerow",
    minLandM2: 1000,
    needs: ["native fruiting trees", "thick cover", "water", "no poisons"],
    // Thraupidae
    gbifTaxa: [9352],
    care: "Choose plants native to your place.",
  },
  // unsure: two families grouped as one neighbor because they do the same work in their own regions
  {
    id: "fantails",
    name: "Fantails and drongos",
    group: "bird",
    realms: ["Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["mediterranean", "subtropical", "tropical", "temperate"],
    jobs: ["insects"],
    job: "Dart out from a perch to snap flies, moths and other flying insects.",
    strength: "widely practiced",
    home: "A sheltered edge of trees and shrubs with low perches such as a post, a branch or a fence, and some open air beside them.",
    homeLabel: "A perch edge for fantails",
    minLandM2: 500,
    needs: ["perches over open air", "thick shrubs for nests", "no insect sprays"],
    // Rhipiduridae, Dicruridae
    gbifTaxa: [5712, 9310],
    care: "Keep cats away from low nests.",
  },
  {
    id: "fairywrens",
    name: "Fairywrens and thornbills",
    group: "bird",
    realms: ["Australasia"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["insects"],
    job: "Hop through low thick plants for spiders, ants and small insects.",
    strength: "widely practiced",
    home: "A thick patch of native low shrubs and tussock grass, left unclipped, with some prickly shrubs mixed in for cover.",
    homeLabel: "A thick shrub patch for fairywrens",
    minLandM2: 300,
    needs: ["thick low shrubs", "tussock grass", "no cats nearby"],
    // Maluridae, Acanthizidae
    gbifTaxa: [5251, 3241751],
    care: "Fairywrens are easy for cats and foxes to take. Keep a cat inside, and leave the ground cover uncleared.",
  },
  // unsure: many kingfishers also eat fish, so I named only the land-hunting ones and kept the work to lizards and large insects
  {
    id: "kingfishers-land",
    name: "Kookaburras and tree kingfishers",
    group: "bird",
    realms: ["Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["mediterranean", "temperate", "subtropical", "tropical"],
    jobs: ["insects"],
    job: "Drop from a perch onto lizards, large insects and small prey in grass.",
    strength: "widely practiced",
    home: "A tall dead branch or a post at the edge of a clearing as a perch, and big old trees with hollows left standing.",
    homeLabel: "A perch post for kingfishers",
    minLandM2: 5000,
    needs: ["old trees with hollows", "open ground", "quiet"],
    // Halcyonidae, Alcedinidae
    gbifTaxa: [3242349, 2984],
    care: "Keep the perch away from windows. Leave hollow trees where it is safe.",
  },
  {
    id: "nightjars",
    name: "Nightjars and frogmouths",
    group: "bird",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["insects"],
    job: "Catch moths and beetles in the dark on silent wings.",
    strength: "widely practiced",
    home: "A patch of bare, stony or leaf-littered ground at the edge of woodland, left alone through the nesting season, and no bright lights at night.",
    homeLabel: "A bare patch for nightjars",
    minLandM2: 5000,
    needs: ["open bare ground", "dark nights", "woodland edge"],
    // Caprimulgidae, Podargidae
    gbifTaxa: [5225, 9337],
    care: "They nest on the ground, so keep dogs and mowers away from the patch in the nesting season.",
  },
  // unsure: hoopoes use boxes in some parts of Europe and little elsewhere
  {
    id: "hoopoes",
    name: "Hoopoes",
    group: "bird",
    realms: ["Palearctic", "Afrotropic", "Indomalayan"],
    climates: ["mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["insects", "soil"],
    job: "Probe short grass and bare soil for grubs, crickets and beetles.",
    strength: "widely practiced",
    home: "A nest box with a hole about 7 cm across, 2 to 4 m up on a wall or old tree, beside short grass or bare soil.",
    homeLabel: "A hoopoe box",
    minLandM2: 2000,
    needs: ["short grass or bare soil", "an old wall or tree", "no insect sprays"],
    // Upupidae
    gbifTaxa: [5293],
    care: "Check local rules before putting up a box.",
  },
  {
    id: "insect-bats",
    name: "Small insect-eating bats",
    group: "mammal",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["mosquitoes", "insects"],
    job: "Hunt moths, beetles, mosquitoes and other flying insects through the night, and sleep by day in a crevice or roost.",
    strength: "widely practiced",
    home: "A bat box about 60 cm tall with a rough landing board, facing the morning sun, set 4 to 6 m up on a wall or pole in an open spot, and old hollow trees left standing where it is safe.",
    homeLabel: "A bat box",
    minLandM2: 300,
    needs: ["water to drink", "hedges or trees to follow", "dark nights", "no insect sprays"],
    // Vespertilionidae, Molossidae, Rhinolophidae, Emballonuridae, Hipposideridae, Miniopteridae
    gbifTaxa: [9368, 5719, 5449, 9615, 3239753, 7456382],
    care: "Never handle a bat. If one is on the ground, ask a local group that cares for wild animals. Check local rules before putting up a bat box.",
  },
  {
    id: "flying-foxes",
    name: "Flying foxes and fruit bats",
    group: "mammal",
    realms: ["Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["subtropical", "tropical"],
    jobs: ["pollination", "seeds"],
    job: "Visit flowers and fruit at night, carrying pollen and seeds over long distances.",
    strength: "well shown",
    home: "Large native flowering and fruiting trees left standing, with big old trees nearby for roosting. There is no box to build.",
    homeLabel: "Fruit trees for flying foxes",
    minLandM2: 5000,
    needs: ["native flowering and fruiting trees", "big old roost trees", "dark nights"],
    // Pteropodidae
    gbifTaxa: [9367],
    care: "Never handle a bat, and keep nets and barbed wire off fruit trees, where bats get caught.",
  },
  {
    id: "hedgehogs",
    name: "Hedgehogs",
    group: "mammal",
    realms: ["Palearctic", "Afrotropic", "Indomalayan"],
    climates: ["temperate", "mediterranean", "subtropical", "arid", "cold"],
    jobs: ["slugs", "insects"],
    job: "Roam at night eating slugs, snails, beetles and caterpillars.",
    strength: "widely practiced",
    home: "A hedgehog house about 40 cm square under a thick hedge, with a tunnel entrance about 13 cm wide, a pile of leaves and logs beside it, and a gap 13 cm square at the foot of fences so they can pass.",
    homeLabel: "A hedgehog house",
    minLandM2: 300,
    needs: ["a thick hedge or shrubs", "a leaf and log pile", "gaps in fences", "no slug pellets", "a shallow dish of water"],
    // Erinaceidae
    gbifTaxa: [5722],
    care: "Never use slug pellets or poisons, and check long grass and bonfire piles before cutting or burning. Keep a hedgehog house away from cats and dogs.",
  },
  {
    id: "shrews",
    name: "Shrews",
    group: "mammal",
    realms: ["Nearctic", "Palearctic", "Afrotropic", "Indomalayan"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["slugs", "insects"],
    job: "Hunt in leaf litter and long grass for beetles, slugs, snails and grubs, all day and night.",
    strength: "widely practiced",
    home: "Long grass left uncut, a thick litter of leaves, and a log pile, with no box to build.",
    homeLabel: "Long grass for shrews",
    minLandM2: 100,
    needs: ["leaf litter", "long grass", "damp soil", "no poisons"],
    // Soricidae
    gbifTaxa: [5534],
    care: "Keep cats away from the long grass. Mow the patch only once a year, late in the season.",
  },
  // unsure: glider box dimensions differ by species, so I chose a middle size
  {
    id: "gliders",
    name: "Gliders and small possums",
    group: "mammal",
    realms: ["Australasia"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["pollination", "insects"],
    job: "Visit flowers at night, carrying pollen, and eat insects and tree sap.",
    strength: "widely practiced",
    home: "A nest box about 30 cm tall with an entrance hole about 4 cm across, 3 to 5 m up a tree, filled with dry leaves, and old hollow trees left standing.",
    homeLabel: "A glider nest box",
    minLandM2: 5000,
    needs: ["old hollow trees", "native flowering trees", "connected trees to glide between", "no poisons"],
    // Petauridae, Pseudocheiridae
    gbifTaxa: [5458, 9374],
    care: "Check local rules and local box guides before putting up a box.",
  },
  {
    id: "tree-squirrels",
    name: "Tree squirrels",
    group: "mammal",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["seeds"],
    job: "Bury nuts and seeds across the ground, and the ones they forget become trees.",
    strength: "well shown",
    home: "A mix of nut and seed trees such as oaks, hickories and hazels, with hollow old trees left standing where they are safe.",
    homeLabel: "Nut trees for squirrels",
    minLandM2: 3000,
    needs: ["nut and seed trees", "old hollow trees", "water"],
    // Sciurus, Tamiasciurus, Callosciurus
    gbifTaxa: [2437489, 2437279, 2437392],
    care: "Squirrels will raid fruit and nuts, so plant enough to share.",
  },
  // unsure: the benefit is real but depends on how a farm is run, so I put the hen warning in the care line
  {
    id: "weasels",
    name: "Weasels and stoats",
    group: "mammal",
    realms: ["Nearctic", "Palearctic"],
    climates: ["cold", "temperate", "mediterranean"],
    jobs: ["rodents"],
    job: "Hunt voles and mice by following them down their holes.",
    strength: "well shown",
    home: "A rock pile or log pile about 1.5 m across with narrow gaps, in a spot that is not mowed, and rough grass around it.",
    homeLabel: "A rock pile for weasels",
    minLandM2: 5000,
    needs: ["rough grass", "stone or log piles", "no rodent poison"],
    // Mustela
    gbifTaxa: [2433922],
    care: "They can take hens, so keep a henhouse closed and sealed at night. Never use rodent poison.",
  },
  // unsure: a wild animal that roams widely, so this is only worth offering on a bigger piece of land
  {
    id: "echidnas",
    name: "Echidnas",
    group: "mammal",
    realms: ["Australasia"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["insects", "soil"],
    job: "Dig small cone-shaped holes for ants and termites, which turns and opens the soil.",
    strength: "tradition says",
    home: "Logs, rocks and leaf litter left in a quiet part of the land, with no digging near them and the ground left unmowed.",
    homeLabel: "A log and rock patch for echidnas",
    minLandM2: 10000,
    needs: ["ants and termites", "logs and rocks", "quiet", "no poisons"],
    // Tachyglossidae
    gbifTaxa: [5941],
    care: "Keep dogs away. Never move a wild echidna.",
  },
  // unsure: mostly seen on larger and more remote land
  {
    id: "bandicoots",
    name: "Bandicoots",
    group: "mammal",
    realms: ["Australasia"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["insects", "soil"],
    job: "Dig small holes for grubs, beetles and worms, which opens the soil.",
    strength: "tradition says",
    home: "A dense patch of tussock grass and low shrubs for shelter, with leaf litter and logs left where they fall.",
    homeLabel: "A tussock patch for bandicoots",
    minLandM2: 5000,
    needs: ["thick low cover", "leaf litter", "no cats or dogs loose at night"],
    // Peramelidae
    gbifTaxa: [5478],
    care: "They are easy for cats, dogs and foxes to take. Check local rules.",
  },
  // unsure: the family covers several animals with different needs
  {
    id: "marsupial-mice",
    name: "Small insect-eating marsupials",
    group: "mammal",
    realms: ["Australasia"],
    climates: ["temperate", "mediterranean", "subtropical", "arid"],
    jobs: ["insects"],
    job: "Hunt beetles, spiders and other small insects by night in leaf litter and low shrubs.",
    strength: "tradition says",
    home: "A thick patch of native low shrubs and tussock grass, with rocks and fallen logs, left unmowed.",
    homeLabel: "A shrub and log patch for marsupial mice",
    minLandM2: 3000,
    needs: ["leaf litter", "logs and rocks", "thick low cover", "no cats loose at night"],
    // Antechinus, Sminthopsis, Dasyuridae
    gbifTaxa: [2435365, 2435386, 5452],
    care: "Keep cats indoors at night.",
  },
  {
    id: "opossums",
    name: "Opossums",
    group: "mammal",
    realms: ["Nearctic", "Neotropic"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["slugs", "insects"],
    job: "Eat slugs, snails, beetles and fallen fruit as they pass through at night.",
    strength: "widely practiced",
    home: "A brush pile or a hollow log in a quiet corner, with a thick shrub layer and a shallow dish of water nearby.",
    homeLabel: "A brush pile for opossums",
    minLandM2: 2000,
    needs: ["thick cover", "a water source", "dark nights"],
    // Didelphidae
    gbifTaxa: [5455],
    care: "Keep any henhouse sealed at night. Never handle one.",
  },
  // unsure: only worth offering on larger forest land
  {
    id: "agoutis",
    name: "Agoutis and forest rodents",
    group: "mammal",
    realms: ["Neotropic"],
    climates: ["subtropical", "tropical"],
    jobs: ["seeds"],
    job: "Bury big seeds and nuts, and the ones they forget become new trees.",
    strength: "well shown",
    home: "Native nut and big-seed trees left to grow, with leaf litter and thick forest cover beneath them.",
    homeLabel: "Seed trees for agoutis",
    minLandM2: 10000,
    needs: ["big-seeded native trees", "leaf litter", "quiet", "no hunting"],
    // Dasyprocta, Myoprocta
    gbifTaxa: [2437573, 2437588],
    care: "Choose plants native to your place.",
  },
  {
    id: "frogs",
    name: "Frogs",
    group: "amphibian",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["slugs", "mosquitoes", "insects"],
    job: "Eat slugs, snails and flying insects at night, and their tadpoles graze on algae in the water.",
    strength: "widely practiced",
    home: "A pond with a shallow sloping edge, no fish, a few water plants, and a log pile or stones beside it for damp cover.",
    homeLabel: "A frog pond",
    via: "pond",
    minLandM2: 30,
    needs: ["still water without fish", "plants at the edge", "damp cover nearby", "no poisons"],
    // Anura
    gbifTaxa: [952],
    care: "Never move frogspawn or frogs in from other places, because it can spread disease. Keep the pond free of fish.",
  },
  {
    id: "tree-frogs",
    name: "Tree frogs",
    group: "amphibian",
    realms: ["Nearctic", "Neotropic", "Australasia", "Palearctic"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["mosquitoes", "insects"],
    job: "Climb at night to catch flies, moths and other insects, and sing in the wet season.",
    strength: "widely practiced",
    home: "A pond with leafy plants at its edge, no fish, and tall reeds and shrubs close beside it for climbing.",
    homeLabel: "A pond for tree frogs",
    via: "pond",
    minLandM2: 30,
    needs: ["still water without fish", "tall plants at the edge", "damp shade", "no poisons"],
    // Hylidae
    gbifTaxa: [6735],
    care: "Never move frogs in from other places. Keep the pond free of fish.",
  },
  {
    id: "toads",
    name: "Toads",
    group: "amphibian",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["slugs", "insects"],
    job: "Eat slugs, snails, beetles and ants after dark.",
    strength: "widely practiced",
    home: "A toad abode: an upturned clay pot with a notch cut in the rim, in damp shade, with a pond and a log pile nearby.",
    homeLabel: "A toad abode",
    minLandM2: 100,
    needs: ["a pond", "damp shade", "leaf litter", "no slug pellets"],
    // Bufonidae
    gbifTaxa: [6727],
    care: "In Australia and on some islands, cane toads are a harm. Only welcome the native toads of your place, and never move one.",
  },
  {
    id: "newts-salamanders",
    name: "Newts and salamanders",
    group: "amphibian",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Indomalayan"],
    climates: ["cold", "temperate", "mediterranean", "subtropical"],
    jobs: ["slugs", "insects"],
    job: "Eat slugs, worms and insect larvae in damp places and ponds.",
    strength: "widely practiced",
    home: "A pond with a shallow sloping edge and no fish, with a damp log pile or stone pile beside it, and long grass around.",
    homeLabel: "A pond for newts",
    via: "pond",
    minLandM2: 50,
    needs: ["still water without fish", "damp log and stone piles", "leaf litter", "no poisons"],
    // Caudata
    gbifTaxa: [953],
    care: "Do not move them. Check local rules, since many are protected.",
  },
  {
    id: "geckos",
    name: "Geckos",
    group: "reptile",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["mediterranean", "subtropical", "tropical", "arid", "temperate"],
    jobs: ["insects", "mosquitoes"],
    job: "Hunt moths, mosquitoes and small insects on walls and ceilings at night.",
    strength: "widely practiced",
    home: "A slim crevice about 2 cm wide behind a board or in a stack of flat stones on a warm wall, and a dimmed or shaded outdoor light, so insects come but the light is not harsh.",
    homeLabel: "A gecko crevice",
    minLandM2: 100,
    needs: ["warm walls", "small crevices", "night insects", "no insect sprays"],
    // Gekkonidae, Phyllodactylidae, Sphaerodactylidae, Diplodactylidae
    gbifTaxa: [5666, 5789853, 5789478, 3238758],
    care: "Never pick one up by the tail. Cats are a danger to them.",
  },
  {
    id: "lizards",
    name: "Lizards and skinks",
    group: "reptile",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["mediterranean", "subtropical", "tropical", "arid", "temperate"],
    jobs: ["insects", "slugs"],
    job: "Hunt beetles, flies, crickets and snails in the sun.",
    strength: "widely practiced",
    home: "A rock pile about 1 m across and 50 cm high with gaps in it, in the sun, beside a patch of bare sandy ground and a few low plants.",
    homeLabel: "A lizard rock pile",
    minLandM2: 100,
    needs: ["sun", "rock gaps for shelter", "bare sandy ground", "no poisons"],
    // Scincidae, Lacertidae, Phrynosomatidae, Agamidae
    gbifTaxa: [9115, 5201, 5016, 9199],
    care: "Never grab one by the tail. Keep cats away from the pile.",
  },
  {
    id: "blue-tongues",
    name: "Blue-tongued skinks",
    group: "reptile",
    realms: ["Australasia"],
    climates: ["temperate", "mediterranean", "subtropical", "arid"],
    jobs: ["slugs"],
    job: "Eat snails, slugs and fallen fruit, and bask in the sun close to cover.",
    strength: "widely practiced",
    home: "A log pile and a thick patch of low plants in the sun, with a rock pile or hollow log beside it.",
    homeLabel: "A log pile for skinks",
    minLandM2: 500,
    needs: ["logs and rocks", "long grass", "sun", "no snail bait"],
    // Tiliqua
    gbifTaxa: [2462502],
    care: "Never use snail bait, and keep dogs away from the pile.",
  },
  {
    id: "slow-worms",
    name: "Slow worms",
    group: "reptile",
    realms: ["Palearctic"],
    climates: ["cold", "temperate", "mediterranean"],
    jobs: ["slugs"],
    job: "Hunt slugs and soft insects in long grass and under cover.",
    strength: "widely practiced",
    home: "A sheet of corrugated tin or a board lying in long grass, in the sun, with a compost heap and a log pile beside it.",
    homeLabel: "A cover board for slow worms",
    minLandM2: 200,
    needs: ["long grass", "warm cover", "damp soil", "no slug pellets"],
    // Anguis
    gbifTaxa: [2448256],
    care: "Keep cats away from the board. Slow worms are legless lizards and not snakes.",
  },
  // unsure: the snakes of each region are different, so this record is only a start and the person should learn the snakes of their own place
  {
    id: "rat-snakes",
    name: "Rat snakes and pythons",
    group: "reptile",
    realms: ["Nearctic", "Palearctic", "Indomalayan", "Australasia"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["rodents"],
    job: "Hunt mice and rats along walls and in woodpiles.",
    strength: "tradition says",
    home: "A log pile and a rock pile with deep gaps in a quiet corner of the land, with a compost heap nearby for warmth.",
    homeLabel: "A log pile for snakes",
    minLandM2: 5000,
    needs: ["quiet cover", "warm piles", "no rodent poison"],
    // Pantherophis, Elaphe, Ptyas, Morelia
    gbifTaxa: [2455614, 8870734, 2457336, 2465049],
    care: "Never handle a snake. Learn which snakes near you are harmful, and ask a local group that cares for wild animals.",
  },
  // unsure: depends on which snakes live near the land
  {
    id: "grass-snakes",
    name: "Grass snakes and garter snakes",
    group: "reptile",
    realms: ["Nearctic", "Palearctic"],
    climates: ["cold", "temperate", "mediterranean", "subtropical"],
    jobs: ["slugs"],
    job: "Eat frogs, slugs and small fish near ponds and damp grass.",
    strength: "widely practiced",
    home: "A compost heap or heap of rotting leaves in a warm spot near a pond, with long grass around it.",
    homeLabel: "A warm heap for snakes",
    minLandM2: 1000,
    needs: ["a pond", "long grass", "warm heaps", "no poisons"],
    // Natrix, Thamnophis
    gbifTaxa: [8971388, 2457825],
    care: "Never handle a snake. Learn which snakes near you are harmful, and ask a local group that cares for wild animals.",
  },
  {
    id: "solitary-bees",
    name: "Solitary bees that nest in hollow stems",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["pollination"],
    job: "Visit flowers all season and carry pollen. Each female builds her own nest and lays her eggs alone.",
    strength: "well shown",
    home: "A bee hotel: a block of untreated wood or a bundle of hollow stems, with holes 4 to 8 mm wide and 10 to 15 cm deep, facing the morning sun about 1 m up and kept dry under a roof edge. Hollow stems left standing over winter also work.",
    homeLabel: "A bee hotel",
    minLandM2: 2,
    needs: ["flowers through the season", "mud or leaf bits for nests", "a dry sunny wall", "no insect sprays"],
    // Megachilidae, Hylaeus
    gbifTaxa: [7911, 1349360],
    care: "Replace paper tubes each year or use ones that open, so mold and mites do not build up. Do not hang a hotel in full shade.",
  },
  {
    id: "ground-bees",
    name: "Ground-nesting bees",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["pollination"],
    job: "Visit flowers and carry pollen, and their nest holes open and air the soil.",
    strength: "well shown",
    home: "A patch of bare, well-drained sandy ground about 1 m across, facing the sun, or a bank of bare earth, left unmulched and not trodden.",
    homeLabel: "A bare sandy patch for bees",
    minLandM2: 5,
    needs: ["flowers through the season", "bare, dry soil", "sun", "no insect sprays"],
    // Andrenidae, Halictidae, Melittidae, Colletidae
    gbifTaxa: [7901, 7908, 4345, 7905],
    care: "Do not mulch or dig the patch in the nesting months. They are gentle, and rarely sting.",
  },
  {
    id: "bumblebees",
    name: "Bumblebees",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Indomalayan"],
    climates: ["cold", "temperate", "mediterranean"],
    jobs: ["pollination"],
    job: "Visit flowers even in cool, damp weather, and buzz the pollen loose from tomato and berry flowers.",
    strength: "well shown",
    home: "A patch of long tussock grass, an old mouse hole or a sunny, sheltered bank left alone, with flowers from early spring to fall. A box put out for them is rarely used.",
    homeLabel: "A tussock patch for bumblebees",
    minLandM2: 100,
    needs: ["flowers from spring to fall", "tussock grass", "undisturbed banks", "no insect sprays"],
    // Bombus
    gbifTaxa: [1340278],
    care: "Do not move bumblebee colonies in from other places.",
  },
  // unsure: keeping them is a skill, so the work is a start here and the person should learn from a local group
  {
    id: "stingless-bees",
    name: "Native stingless bees",
    group: "insect",
    realms: ["Neotropic", "Afrotropic", "Indomalayan", "Australasia"],
    climates: ["subtropical", "tropical", "arid"],
    jobs: ["pollination"],
    job: "Visit many kinds of flowers and carry pollen, and live together in small, gentle colonies.",
    strength: "widely practiced",
    home: "A log or a hollow wooden box with a small entrance, placed in dappled shade under a roof, near flowers, on a post out of the rain.",
    homeLabel: "A log home for stingless bees",
    minLandM2: 10,
    needs: ["flowers through the season", "dappled shade", "a dry roofed spot", "no insect sprays"],
    // Tetragonula, Melipona, Trigona, Scaptotrigona, Plebeia, Austroplebeia
    gbifTaxa: [1344522, 1340042, 7541754, 1345654, 1345534, 1339488],
    care: "Learn the stingless bees of your own place first, and never carry a colony across regions. Ask a local bee group.",
  },
  {
    id: "carpenter-bees",
    name: "Carpenter bees",
    group: "insect",
    realms: ["Nearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia"],
    climates: ["mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["pollination"],
    job: "Visit big, deep flowers and carry pollen, and can open flowers smaller bees cannot.",
    strength: "widely practiced",
    home: "A dead standing tree or a post of untreated wood left in the sun, with soft, dry wood where they can dig their nests.",
    homeLabel: "A dead wood post for bees",
    minLandM2: 100,
    needs: ["flowers through the season", "untreated dead wood", "sun", "no insect sprays"],
    // Xylocopa
    gbifTaxa: [1342048],
    care: "They dig into soft wood, so keep the post away from the house and from fences you value.",
  },
  {
    id: "hoverflies",
    name: "Hoverflies",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["pollination", "aphids"],
    job: "Visit flowers and carry pollen, and the larvae of many eat aphids.",
    strength: "well shown",
    home: "Flat, open flowers such as daisies and umbels across the season, a shallow pond edge or damp ground, and a patch of leaf litter and rotting wood.",
    homeLabel: "Flat flowers for hoverflies",
    minLandM2: 10,
    needs: ["open, flat flowers", "a damp spot", "leaf litter", "no insect sprays"],
    // Syrphidae
    gbifTaxa: [6920],
    care: "Do not tidy away every dead stem and leaf, because the larvae live in it.",
  },
  {
    id: "ladybirds",
    name: "Ladybugs",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["aphids"],
    job: "Eat aphids and scale insects, both as adults and as young.",
    strength: "well shown",
    home: "Hollow stems and dry seed heads left standing over winter, a pile of dry leaves and a tussock of long grass, with plants that attract aphids.",
    homeLabel: "Standing stems for ladybugs",
    minLandM2: 5,
    needs: ["standing stems", "long grass", "aphids to eat", "no insect sprays"],
    // Coccinellidae
    gbifTaxa: [7782],
    care: "Welcome the ladybugs already living here, rather than bringing new ones in.",
  },
  {
    id: "lacewings",
    name: "Lacewings",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["aphids"],
    job: "Their young eat aphids and small insects, and the adults feed on pollen and nectar.",
    strength: "widely practiced",
    home: "Flowers with pollen through the season, seed heads and dry stems left standing over winter, and a quiet leafy corner.",
    homeLabel: "Seed heads for lacewings",
    minLandM2: 5,
    needs: ["pollen and nectar flowers", "standing stems", "leaf litter", "no insect sprays"],
    // Chrysopidae
    gbifTaxa: [9265],
    care: "Winter boxes for lacewings are unproven, so spend the effort on flowers and standing stems.",
  },
  {
    id: "ground-beetles",
    name: "Ground beetles",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["slugs", "caterpillars"],
    job: "Hunt at night on the ground for slugs, snails, caterpillars and fly larvae.",
    strength: "well shown",
    home: "A beetle bank: a raised strip about 40 cm high and 1.5 m wide of tussock grass, or a pile of logs and stones, left unmown and undug.",
    homeLabel: "A beetle bank",
    minLandM2: 50,
    needs: ["tussock grass", "logs and stones", "undisturbed soil", "no insect sprays"],
    // Carabidae
    gbifTaxa: [3792],
    care: "Do not dig or till the bank. Mulch around it instead.",
  },
  {
    id: "dragonflies",
    name: "Dragonflies and damselflies",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["mosquitoes", "insects"],
    job: "Hunt midges, mosquitoes and flies in the air, and their young eat mosquito larvae in the water.",
    strength: "well shown",
    home: "A sunny pond with a shallow sloping edge, no fish, and upright reeds or stems where the young can climb out.",
    homeLabel: "A pond for dragonflies",
    via: "pond",
    minLandM2: 20,
    needs: ["still, clear water without fish", "upright reeds and stems", "sun", "no poisons"],
    // Odonata
    gbifTaxa: [789],
    care: "Keep the pond free of fish, which eat the young.",
  },
  {
    id: "diving-beetles",
    name: "Diving beetles and water bugs",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["mosquitoes"],
    job: "Hunt mosquito larvae and other small creatures in the water.",
    strength: "widely practiced",
    home: "A pond with plants in it and a shallow sloping edge, no fish, and a few stones beside it.",
    homeLabel: "A pond for water beetles",
    via: "pond",
    minLandM2: 20,
    needs: ["still water without fish", "water plants", "no poisons"],
    // Dytiscidae
    gbifTaxa: [7824],
    care: "Keep the pond free of fish. Beetles may fly in on their own.",
  },
  {
    id: "parasitoid-wasps",
    name: "Tiny parasitic wasps",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["caterpillars", "aphids"],
    job: "Lay their eggs in caterpillars and aphids, and are too small to sting a person.",
    strength: "well shown",
    home: "Small flowers with open nectar such as dill, fennel, carrot flowers, buckwheat and yarrow, grown in one patch and left to flower.",
    homeLabel: "A small flower patch for tiny wasps",
    minLandM2: 5,
    needs: ["tiny open flowers", "some caterpillars and aphids to lay in", "no insect sprays"],
    // Braconidae, Ichneumonidae
    gbifTaxa: [6910, 3512],
    care: "A few caterpillars and aphids are part of the work. Do not spray them away.",
  },
  // unsure: the wasps named do work, but the evidence on a homestead is thin
  {
    id: "digger-wasps",
    name: "Digger and mud-dauber wasps",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["mediterranean", "subtropical", "tropical", "arid", "temperate"],
    jobs: ["caterpillars", "insects"],
    job: "Hunt caterpillars, spiders and crickets to feed their young, and rarely sting.",
    strength: "tradition says",
    home: "A patch of bare sandy ground facing the sun, and a wall or beam with a little mud nearby.",
    homeLabel: "A bare patch for digger wasps",
    minLandM2: 20,
    needs: ["bare sandy ground", "mud", "flowers"],
    // Sphecidae
    gbifTaxa: [4352],
    care: "Leave their nests alone, and keep the patch away from where children play.",
  },
  {
    id: "spiders",
    name: "Spiders",
    group: "other",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["insects", "mosquitoes"],
    job: "Catch flies, mosquitoes and moths in webs and by hunting.",
    strength: "widely practiced",
    home: "Tall stems and shrubs left unclipped, a little leaf litter, and corners of sheds and fences left unswept.",
    homeLabel: "Tall stems for spiders",
    minLandM2: 2,
    needs: ["tall stems and shrubs", "leaf litter", "undisturbed corners", "no insect sprays"],
    // Araneae
    gbifTaxa: [1496],
    care: "Learn which spiders near you are harmful, and keep those away from where people sleep.",
  },
  // unsure: a gentle helper with little research behind it
  {
    id: "harvestmen",
    name: "Harvestmen (daddy longlegs)",
    group: "other",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Indomalayan"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["slugs", "aphids"],
    job: "Roam at night eating aphids, small slugs and dead insects.",
    strength: "tradition says",
    home: "A log pile, leaf litter and long grass in a damp, shaded spot.",
    homeLabel: "A damp log pile for harvestmen",
    minLandM2: 5,
    needs: ["leaf litter", "damp shade", "logs"],
    // Opiliones
    gbifTaxa: [907],
    care: "They have no bite or sting.",
  },
  {
    id: "earthworms",
    name: "Earthworms",
    group: "other",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["soil"],
    job: "Pull fallen leaves down into their burrows to eat, and the burrows let air and water into the soil.",
    strength: "well shown",
    home: "A deep mulch of leaves and wood chips over the soil, never left bare, and a compost heap on bare ground.",
    homeLabel: "Deep mulch for earthworms",
    minLandM2: 2,
    needs: ["mulch", "damp soil", "compost", "no digging", "no poisons"],
    // Lumbricidae, Megascolecidae, Eudrilidae
    gbifTaxa: [6103, 2254, 4288888],
    care: "In some northern forests earthworms are not native and do harm. Only welcome worms where they already live, and ask a local group.",
  },
  // unsure: the family of dung beetles is large, so only the best known groups are listed
  {
    id: "dung-beetles",
    name: "Dung beetles",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia"],
    climates: ["mediterranean", "subtropical", "tropical", "arid", "temperate"],
    jobs: ["soil"],
    job: "Roll and bury dung, which feeds the soil and opens it for roots.",
    strength: "well shown",
    home: "A patch of loose, bare soil beside a pasture or paddock, with dung from the land's own animals left where it falls.",
    homeLabel: "A dung patch for beetles",
    minLandM2: 3000,
    needs: ["dung from grazing animals", "loose bare soil", "no insect sprays"],
    // Geotrupidae, Onthophagus, Copris, Phanaeus, Scarabaeus, Euoniticellus
    gbifTaxa: [8495, 1089294, 4997238, 1087491, 9074838, 1094471],
    care: "Ask a local vet which medicines in the animals' dung can harm beetles.",
  },
  {
    id: "native-ants",
    name: "Native ants",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia"],
    climates: ["temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["soil", "seeds", "insects"],
    job: "Turn and air the soil, carry seeds, and eat small insects.",
    strength: "widely practiced",
    home: "A patch of bare ground and a few stones or logs left alone, with their mounds left undisturbed.",
    homeLabel: "A bare stone patch for native ants",
    minLandM2: 20,
    needs: ["bare ground", "stones and logs", "no poisons"],
    // Formicidae
    gbifTaxa: [4342],
    care: "Where fire ants or other invasive ants are a problem, ask a local group before welcoming ants.",
  },
  {
    id: "butterflies",
    name: "Butterflies",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["pollination"],
    job: "Visit flowers and carry pollen, and their caterpillars feed many birds.",
    strength: "widely practiced",
    home: "A sunny sheltered spot with flowers through the season, the native plants their caterpillars eat, and a damp mud patch with a few flat stones.",
    homeLabel: "A butterfly patch",
    minLandM2: 10,
    needs: ["nectar flowers", "caterpillar plants", "sun and shelter", "damp mud", "no insect sprays"],
    // Papilionidae, Pieridae, Nymphalidae, Lycaenidae, Hesperiidae, Riodinidae
    gbifTaxa: [9417, 5481, 7017, 5473, 6953, 1933999],
    care: "Caterpillars will chew some leaves. Plant enough to share.",
  },
  // unsure: a loved but lightly studied helper
  {
    id: "glow-worms",
    name: "Glow-worms and fireflies",
    group: "insect",
    realms: ["Nearctic", "Palearctic", "Indomalayan", "Neotropic"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical"],
    jobs: ["slugs"],
    job: "Their young hunt slugs and snails in damp grass.",
    strength: "tradition says",
    home: "A patch of long, damp grass left uncut, with a log pile, and no bright lights at night.",
    homeLabel: "Long grass for glow-worms",
    minLandM2: 50,
    needs: ["long damp grass", "dark nights", "logs", "no slug pellets"],
    // Lampyridae
    gbifTaxa: [4737],
    care: "Keep outdoor lights off or shaded at night.",
  },
  {
    id: "leaf-litter-eaters",
    name: "Millipedes and woodlice",
    group: "other",
    realms: ["Nearctic", "Palearctic", "Neotropic", "Afrotropic", "Indomalayan", "Australasia", "Oceania"],
    climates: ["cold", "temperate", "mediterranean", "subtropical", "tropical", "arid"],
    jobs: ["soil"],
    job: "Chew dead leaves and rotting wood into small pieces, which become part of the soil.",
    strength: "widely practiced",
    home: "A thick layer of dead leaves and rotting wood left under shrubs, with a log pile in damp shade.",
    homeLabel: "Leaf litter for millipedes",
    minLandM2: 2,
    needs: ["dead leaves and wood", "damp shade", "no poisons"],
    // Diplopoda, Armadillidiidae, Porcellionidae
    gbifTaxa: [361, 4572, 8899],
    care: "A few may nibble seedlings. Plant a little extra.",
  },
];

/** The facet GBIF counts each backbone key under, so the server can ask in as few requests as it can. */
export const GBIF_FACET: Record<number, GbifFacet> = {
  361: "classKey",
  789: "orderKey",
  907: "orderKey",
  952: "orderKey",
  953: "orderKey",
  1496: "orderKey",
  2254: "familyKey",
  2984: "familyKey",
  2993: "familyKey",
  3512: "familyKey",
  3792: "familyKey",
  4342: "familyKey",
  4345: "familyKey",
  4352: "familyKey",
  4572: "familyKey",
  4737: "familyKey",
  5016: "familyKey",
  5201: "familyKey",
  5225: "familyKey",
  5248: "familyKey",
  5251: "familyKey",
  5259: "familyKey",
  5263: "familyKey",
  5277: "familyKey",
  5283: "familyKey",
  5285: "familyKey",
  5289: "familyKey",
  5290: "familyKey",
  5291: "familyKey",
  5292: "familyKey",
  5293: "familyKey",
  5449: "familyKey",
  5452: "familyKey",
  5455: "familyKey",
  5458: "familyKey",
  5473: "familyKey",
  5478: "familyKey",
  5481: "familyKey",
  5534: "familyKey",
  5666: "familyKey",
  5712: "familyKey",
  5719: "familyKey",
  5722: "familyKey",
  5941: "familyKey",
  6103: "familyKey",
  6727: "familyKey",
  6735: "familyKey",
  6910: "familyKey",
  6920: "familyKey",
  6953: "familyKey",
  7017: "familyKey",
  7782: "familyKey",
  7824: "familyKey",
  7901: "familyKey",
  7905: "familyKey",
  7908: "familyKey",
  7911: "familyKey",
  8495: "familyKey",
  8899: "familyKey",
  9115: "familyKey",
  9199: "familyKey",
  9265: "familyKey",
  9309: "familyKey",
  9310: "familyKey",
  9319: "familyKey",
  9322: "familyKey",
  9327: "familyKey",
  9333: "familyKey",
  9337: "familyKey",
  9348: "familyKey",
  9352: "familyKey",
  9355: "familyKey",
  9359: "familyKey",
  9367: "familyKey",
  9368: "familyKey",
  9374: "familyKey",
  9417: "familyKey",
  9615: "familyKey",
  1087491: "genusKey",
  1089294: "genusKey",
  1094471: "genusKey",
  1339488: "genusKey",
  1340042: "genusKey",
  1340278: "genusKey",
  1342048: "genusKey",
  1344522: "genusKey",
  1345534: "genusKey",
  1345654: "genusKey",
  1349360: "genusKey",
  1933999: "familyKey",
  2433922: "genusKey",
  2435365: "genusKey",
  2435386: "genusKey",
  2437279: "genusKey",
  2437392: "genusKey",
  2437489: "genusKey",
  2437573: "genusKey",
  2437588: "genusKey",
  2448256: "genusKey",
  2455614: "genusKey",
  2457336: "genusKey",
  2457825: "genusKey",
  2462502: "genusKey",
  2465049: "genusKey",
  2480996: "genusKey",
  2482394: "genusKey",
  2482435: "genusKey",
  2482462: "genusKey",
  2482592: "genusKey",
  2490934: "genusKey",
  2495499: "genusKey",
  2495933: "genusKey",
  3238758: "familyKey",
  3239753: "familyKey",
  3241751: "familyKey",
  3242349: "familyKey",
  4288888: "familyKey",
  4997238: "genusKey",
  5789478: "familyKey",
  5789853: "familyKey",
  6100963: "familyKey",
  6101019: "familyKey",
  7456382: "familyKey",
  7541754: "genusKey",
  8870734: "genusKey",
  8971388: "genusKey",
  9074838: "genusKey",
};

export const NEIGHBOR_BY_ID: Record<string, Neighbor> = Object.fromEntries(NEIGHBORS.map((n) => [n.id, n]));

/* ---------------- which realm a place is in ---------------- */

const box = (lat: number, lon: number, south: number, north: number, west: number, east: number) => lat >= south && lat <= north && lon >= west && lon <= east;

/**
 * The biogeographic realm of a point, by simple latitude and longitude boxes,
 * good enough to pick the right list of animals and not a map to survey from.
 * The lines follow the usual field-guide borders: the Sahara's southern edge
 * and the Himalaya, the Wallace line (Wallacea counts with Australasia), and
 * Oceania for the small Pacific islands. Near a border the answer may be the
 * neighbor realm; the list is short enough that nothing breaks. Returns
 * undefined for open ocean and for Antarctica.
 */
export function realmAt(lat: number, lon: number): Realm | undefined {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
  // small Pacific islands first: Hawaii, east and south Polynesia, Fiji to Samoa, Micronesia
  if (box(lat, lon, 18, 29, -179, -154)) return "Oceania";
  if (box(lat, lon, -30, 18, -180, -107)) return "Oceania";
  if (box(lat, lon, -23, -19, 163.5, 166.4)) return "Australasia"; // New Caledonia
  if (box(lat, lon, -24, -5, 166.5, 180)) return "Oceania";
  if (box(lat, lon, 0.5, 22, 131, 180)) return "Oceania";
  // Australasia: Australia and Tasmania, New Zealand, New Guinea to the Solomons, Wallacea
  if (box(lat, lon, -44, -10, 112, 154.5)) return "Australasia";
  if (box(lat, lon, -48, -34, 165.5, 179.5)) return "Australasia";
  if (box(lat, lon, -12, 0.5, 131, 163)) return "Australasia";
  if (box(lat, lon, -11, 3, 118.8, 131)) return "Australasia";
  if (box(lat, lon, -10, -8, 116, 118.8)) return "Australasia";
  // the far north: Chukotka and Iceland are Palearctic, Greenland is Nearctic
  if (box(lat, lon, 60, 72, -180, -169.5)) return "Palearctic";
  if (box(lat, lon, 63, 67, -25, -13)) return "Palearctic";
  if (box(lat, lon, 59, 84, -75, -10)) return "Nearctic";
  // the Americas: the Bahamas, the Keys and northern Mexico need their own lines
  if (box(lat, lon, 20.5, 27.5, -79.4, -72)) return "Neotropic";
  if (box(lat, lon, 24, 25.2, -82.5, -80)) return "Nearctic";
  if (box(lat, lon, 20, 25, -118, -97.5)) return "Nearctic";
  if (box(lat, lon, 25, 84, -169.5, -52)) return "Nearctic";
  if (box(lat, lon, -56, 25, -118, -34)) return "Neotropic";
  // Europe, North Africa and Arabia north of the Sahara's southern edge
  if (box(lat, lon, 20, 84, -25, 60)) return "Palearctic";
  if (box(lat, lon, 17, 20, 52, 60)) return "Palearctic";
  // Africa south of it, Madagascar, and the western Indian Ocean islands
  if (box(lat, lon, -36, 20, -20, 52)) return "Afrotropic";
  if (box(lat, lon, -24, -4, 52, 58)) return "Afrotropic";
  // Asia: the line runs along the Himalaya and the Yangtze, then Japan is Palearctic
  if (lon > 60 && lon <= 146) {
    const edge = lon < 75 ? 31 : 30;
    if (lat >= edge && lat <= 84) return "Palearctic";
    if (lon <= 131 && lat >= -11 && lat < edge) return "Indomalayan";
  }
  if (lon > 146 && lon <= 180 && lat >= 45 && lat <= 84) return "Palearctic";
  return undefined;
}

/* ---------------- who fits this land ---------------- */

export interface NeighborOpts {
  /** the realm, when the place is known. Without it, only the widespread neighbors are offered. */
  realm?: Realm | null;
  /** how many records GBIF holds near the place, by neighbor id */
  seen?: Record<string, number>;
  /** at most this many (the best, by the spread below) */
  limit?: number;
}

/** A neighbor spread over this many realms or more is found nearly anywhere, so it is safe to offer with no place. */
export const WIDESPREAD = 4;

/** the realm of a land that has a pin, else undefined */
export function realmOfLand(land: Pick<Land, "facts">): Realm | undefined {
  const f = land.facts;
  return f ? realmAt(f.lat, f.lon) : undefined;
}

/** Whether one neighbor suits this land's climate, realm and size. */
export function fits(n: Neighbor, land: Pick<Land, "climate" | "widthM" | "depthM" | "boundary">, realm?: Realm | null): boolean {
  if (!n.climates.includes(land.climate)) return false;
  if (realm ? !n.realms.includes(realm) : n.realms.length < WIDESPREAD) return false;
  return n.minLandM2 <= landArea(land as Land);
}

/**
 * The neighbors that fit this land: its climate, its realm when a place is
 * known, and its size. Best fits come first, and the order is a spread: it
 * asks for the next neighbor with the best score after a small penalty for
 * every one of the same group and the same work already listed, so the top
 * of the list is not ten birds. A neighbor recorded near the place scores
 * higher, and one that belongs to fewer climates and realms (so it is more
 * particular to here) scores a little higher than one found everywhere.
 * The same land always gives the same list.
 */
export function neighborsFor(land: Pick<Land, "climate" | "widthM" | "depthM" | "boundary" | "facts">, opts: NeighborOpts = {}): Neighbor[] {
  const realm = opts.realm === undefined ? realmOfLand(land) : opts.realm;
  const seen = opts.seen ?? {};
  const pool = NEIGHBORS.filter((n) => fits(n, land, realm)).map((n) => {
    const count = seen[n.id] ?? 0;
    const base = (count > 0 ? 3 + Math.min(2, Math.log10(count + 1)) : 0) + 0.8 * (1 - n.realms.length / REALMS.length) + 0.4 * (1 - n.climates.length / 6) + (n.strength === "well shown" ? 1.6 : n.strength === "widely practiced" ? 0.8 : 0);
    return { n, base };
  });
  const groups: Record<string, number> = {};
  const jobs: Record<string, number> = {};
  const out: Neighbor[] = [];
  while (pool.length && (opts.limit == null || out.length < opts.limit)) {
    let best = 0;
    let bestScore = -Infinity;
    pool.forEach((p, i) => {
      const jobPenalty = p.n.jobs.reduce((s, j) => s + (jobs[j] ?? 0), 0) / Math.max(1, p.n.jobs.length);
      const score = p.base - 1.1 * (groups[p.n.group] ?? 0) - 0.7 * jobPenalty;
      if (score > bestScore + 1e-9 || (Math.abs(score - bestScore) <= 1e-9 && p.n.id < pool[best].n.id)) {
        best = i;
        bestScore = score;
      }
    });
    const [pick] = pool.splice(best, 1);
    out.push(pick.n);
    groups[pick.n.group] = (groups[pick.n.group] ?? 0) + 1;
    for (const j of pick.n.jobs) jobs[j] = (jobs[j] ?? 0) + 1;
  }
  return out;
}

/* ---------------- who already has a home on this plan ---------------- */

const PILES = ["log pile", "rock pile", "brush pile", "stone pile"];
const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
/** "An owl box" becomes "owl box" */
const homeKey = (n: Neighbor) => clean(n.homeLabel).replace(/^(a|an|the) /, "");

/** Whether a label on the map names this neighbor's home: its own words, or the same kind of pile. */
export function labelHomes(n: Neighbor, label: string): boolean {
  const l = clean(label);
  if (!l) return false;
  const key = homeKey(n);
  if (l.includes(key)) return true;
  return PILES.some((p) => key.includes(p) && l.includes(p));
}

/**
 * The ids of the neighbors that already have a home on this plan. A
 * "home for wildlife" with a label that names it counts, a pile counts for any
 * neighbor whose home is the same kind of pile, a pond is the home of those
 * who live by water, and a living fence or hedge is the home of those who
 * live in hedges.
 */
export function homesIn(plan: Pick<Plan, "items">): Set<string> {
  const items = plan.items;
  const pond = items.some((i) => i.role === "pond");
  const hedge = items.some((i) => i.role === "fence-shrub" || i.role === "fence-tree" || (i.role === "habitat" && /hedge/i.test(i.label)));
  const labels = items.filter((i) => i.role === "habitat").map((i) => i.label);
  const out = new Set<string>();
  for (const n of NEIGHBORS) {
    if ((n.via === "pond" && pond) || (n.via === "hedgerow" && hedge) || labels.some((l) => labelHomes(n, l))) out.add(n.id);
  }
  return out;
}

/** Which realm names to show, in plain words: "the Palearctic" */
export const REALM_WORDS: Record<Realm, string> = {
  Nearctic: "North America",
  Palearctic: "Europe and northern Asia",
  Neotropic: "Central and South America",
  Afrotropic: "Africa south of the Sahara",
  Indomalayan: "South and Southeast Asia",
  Australasia: "Australia, New Zealand and New Guinea",
  Oceania: "the Pacific islands",
};
