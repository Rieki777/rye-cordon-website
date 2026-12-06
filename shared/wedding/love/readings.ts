/*
 * What each part of a chart means, in plain words (lane 6a, December 2026).
 *
 * Every sentence here is this app's own, written for Space of Love. The names
 * are the systems' own: the six Human Design line names (Investigator, Hermit,
 * Martyr, Opportunist, Heretic, Role Model) are Ra Uru Hu's; the line words per
 * sphere (in ./geneKeys.ts, LINE_WORDS) are Richard Rudd's, as genekeys.com
 * shows them. No description here is copied from a book or a site.
 *
 * Rye's ruling of 2026-12-04: speak personally about the read and how it
 * relates to co-creating a space of love; both line names on every sphere,
 * Attraction, Core and EQ included; no health and no money claims. The words
 * that read hard on their own (Sterility, Frigidity, Shame, Meanness and the
 * like) are only ever shown as the name Gene Keys gives a pattern, beside the
 * Human Design line name and a kind sentence about what it looks like and what
 * helps (`SPHERE_LINE_ABOUT`, `PATTERN_SPHERES`).
 *
 * The words "gift" and "Gift" stay out of this file: in Space of Love a gift is
 * what a guest brings to the planting, and the charts never borrow the word.
 */

import type { Center, HdType, Authority, Sphere } from "./geneKeys";

/* ---------------- the six lines ---------------- */

/** Human Design's names for the six lines (Ra Uru Hu), with a one line description of our own. */
export const HD_LINES: Record<number, { name: string; about: string }> = {
  1: { name: "Investigator", about: "Digs in first: firm ground comes from having looked into things properly." },
  2: { name: "Hermit", about: "Natural talent that grows in time alone, and comes out when someone calls it by name." },
  3: { name: "Martyr", about: "Learns by trying: what breaks shows what holds, and nothing tried is wasted." },
  4: { name: "Opportunist", about: "Life opens through the people already close: friendship is the door." },
  5: { name: "Heretic", about: "The one others turn to for a practical answer, best with a clear way to step back out." },
  6: { name: "Role Model", about: "Three stages of life: trying things, stepping back to watch, then living what was learned." },
};

/** What a line held between two people brings to them, and what to do when neither holds it. */
export const LINE_BETWEEN: Record<number, { held: string; open: string }> = {
  1: { held: "Someone who studies before leaping, so plans for the land rest on what was looked into.", open: "Nobody digs in by nature. Before a big choice on the land, read up or ask someone who knows the soil and the water." },
  2: { held: "Someone with talent that grows in quiet, who needs time alone and to be called out.", open: "Neither of you needs much time alone by nature. Still make room for quiet: a space of love has corners for one person." },
  3: { held: "Someone who learns by trying, so a failed bed or a dead tree is a lesson, never a verdict.", open: "Neither of you learns best by trial and error. Make a small corner to experiment in, where nothing has to work." },
  4: { held: "Someone whose life moves through friends, who brings the circle and the neighbours in.", open: "Neither of you lives mostly through friends. Invite people on purpose: the planting needs a circle." },
  5: { held: "Someone others turn to for practical answers, who solves things for the many.", open: "Neither of you is the natural fixer for others. When the circle asks for answers, it is fine to say you are learning too." },
  6: { held: "Someone who watches from a step back and comes to live as an example.", open: "Neither of you stands back by nature. Now and then, sit and watch the land for an hour without changing anything." },
};

/* ---------------- the spheres ---------------- */

/** A tagline per sphere, in our words, said of anyone (the page is read about yourself and about your partner). */
export const SPHERE_TAGLINE: Record<Sphere, string> = {
  lifesWork: "the work of this life",
  evolution: "what life keeps teaching",
  radiance: "what makes the light come on",
  purpose: "what deeply fulfils",
  attraction: "what draws others in",
  iq: "how the mind works best",
  eq: "how feelings are met",
  sq: "how the heart opens",
  core: "what lies at the center",
  culture: "how the whole is served",
  pearl: "what is brought that lasts",
};

/**
 * The spheres whose Gene Keys words name a pattern with two ends, the first
 * what it looks like under strain, the second what it grows into. Their words
 * are shown only as "Gene Keys calls this pattern ..." beside the line's
 * Human Design name and the sentence in `SPHERE_LINE_ABOUT`.
 */
export const PATTERN_SPHERES: ReadonlySet<Sphere> = new Set<Sphere>(["attraction", "eq", "core"]);

/** One plain sentence per line of each sphere: what it looks like in a life, and for the pattern spheres what helps. */
export const SPHERE_LINE_ABOUT: Record<Sphere, readonly string[]> = {
  lifesWork: [
    "Work that grows from a firm base built alone first, then shared.",
    "Work that goes best when it flows easily and nobody is watching or pushing.",
    "Work that keeps changing shape: trying, adjusting, finding what holds.",
    "Work that reaches people through friends and steady relationships.",
    "Work that others bring their problems to: practical answers for many.",
    "Work that becomes an example: living it is the teaching.",
  ],
  evolution: [
    "Learning to stand on one's own ground and trust it.",
    "Learning through closeness: what a partner mirrors back.",
    "Learning by doing: energy spent and experience gained.",
    "Learning to belong: love that widens into a circle of friends.",
    "Learning to carry the hopes other people place on one lightly, and to set down those that are not one's own.",
    "Learning to let go of control and let life teach.",
  ],
  radiance: [
    "Shines brightest after time alone; quiet fills it back up.",
    "Shines in one close bond: a partner who sees it lights it up.",
    "Shines in lively give and take, trying things with others.",
    "Shines among friends, in the warmth of familiar people.",
    "Shines when making a difference others can see.",
    "Shines when caring for something living as it grows.",
  ],
  purpose: [
    "Fulfilled through the body at work: hands in soil, carrying, building.",
    "Fulfilled by being at ease in oneself, standing tall without effort.",
    "Fulfilled by moving: walking the land, dancing, changing place.",
    "Fulfilled by slowing down enough to feel each breath and each person.",
    "Fulfilled by saying what is true, out loud, in one's own words.",
    "Fulfilled by living on purpose, with a clear sense of why.",
  ],
  attraction: [
    "This is about the spark between people, not the body. Unsure of itself, the spark goes quiet and plays safe; with trust it brings new life to whatever it touches. What helps: feeling secure before opening up.",
    "A strong pull of desire. Under strain it grasps; at ease it becomes warm, wholehearted passion. What helps: slowing down so the wanting is shared.",
    "Curious and drawn to variety. Under strain it is restless; at ease it is light and playful. What helps: keeping play and surprise alive inside the bond.",
    "Warmth that waits for friendship first. Under strain it closes and cools; at ease it is deeply romantic. What helps: time, tenderness, and being known before being close.",
    "Draws others in strongly. Under strain people feel held by expectations; at ease it is simply sensual, at home in the senses. What helps: clear agreements and freedom on both sides.",
    "High hopes in love. Under strain they turn to disappointment; at ease they become open, innocent trust. What helps: letting the real person be enough.",
  ],
  iq: [
    "Thinks best slowly and deeply, alone with a question.",
    "Thinks in sudden flashes; best left free and unhurried.",
    "Thinks by trying ideas out and changing course.",
    "Thinks best in conversation with people it trusts.",
    "Thinks in useful solutions: what works is what counts.",
    "Thinks from a step back, seeing the whole.",
  ],
  eq: [
    "How feelings are met starts with how one feels about oneself. When that is low it undoes its own good moments; when steady it meets others from real self respect. What helps: kind words said to oneself first.",
    "Strong feelings come out fast. Under strain they come out sharp; at ease they come out gracious, polite even in disagreement. What helps: one slow breath before answering.",
    "Feels for others easily. Overloaded, it switches off; at ease it stays warm without drowning. What helps: knowing when to step out and rest.",
    "Big hearted with friends. When hurt it can turn cutting; at ease it is simply kind. What helps: saying the hurt plainly before it sours.",
    "Alert to how people are treated. Under strain it turns dismissive; at ease it gives respect and is given it. What helps: speaking to the person, never about them.",
    "Sees people at their best. When let down it withdraws and feels apart; at ease it honours what is sacred in each person. What helps: staying in the room a little longer.",
  ],
  sq: [
    "The heart opens once it feels sure and safe.",
    "The heart opens when it is not held too tight.",
    "The heart opens through shared enjoyment: food, play, the senses.",
    "The heart opens in a circle where it is wanted.",
    "The heart opens when it can guide and be guided.",
    "The heart opens slowly, and stays open.",
  ],
  core: [
    "At the center, feelings get pushed down until they come out sideways; when safe, there is plain honesty. What helps: one person to tell the truth to without being judged.",
    "At the center, a habit of saying it is fine when it is not; when safe, a real and easy calm. What helps: naming the hard thing out loud, once.",
    "At the center, old embarrassment that wants to hide; when safe, a warm humour that lightens a room. What helps: laughing together, never at each other.",
    "At the center, a fear of being turned away, so it turns away first; when safe, deep gentleness. What helps: hearing that the door stays open.",
    "At the center, blame carried, its own and other people's; when safe, it forgives easily. What helps: making amends, then letting the matter rest.",
    "At the center, a pull to withdraw for protection; when safe, a quiet, steady care for others. What helps: company that asks nothing back.",
  ],
  culture: [
    "Serves the whole by standing as itself, one clear example.",
    "Serves the whole through one to one bonds.",
    "Serves the whole in a small team that tries things together.",
    "Serves the whole by linking people who should meet.",
    "Serves the whole by offering practical solutions to many.",
    "Serves the whole by seeing how all the parts fit.",
  ],
  pearl: [
    "Brings the most by keeping things simple.",
    "Brings the most when its natural talent is seen and called on.",
    "Brings the most by marking good moments with others.",
    "Brings the most by sharing freely with friends and neighbours.",
    "Brings the most when trusted to lead in what it knows.",
    "Brings the most by living close to the land and its seasons.",
  ],
};

/* ---------------- the 64 gates ---------------- */

/** Each gate in our own words: a short theme, and how it tends to show up in a shared life on the land. */
export const GATES: Record<number, { theme: string; about: string }> = {
  1: { theme: "creative self expression", about: "A need to make things in an original way. Give it a corner of the land or the design to shape alone." },
  2: { theme: "a sense of direction", about: "Knows where things should go without always knowing why. Worth trusting when paths and beds are placed." },
  3: { theme: "new beginnings out of chaos", about: "Starts are messy and settle into order. The first season is allowed to be untidy." },
  4: { theme: "answers and explanations", about: "Comes up with explanations fast. They are ideas to try, not settled truth." },
  5: { theme: "rhythm and timing", about: "Likes a steady daily pattern. Shared routines at the same hour help a lot." },
  6: { theme: "closeness and emotional boundaries", about: "Decides who comes close. Tension eases once feelings have had time to settle." },
  7: { theme: "guiding the way", about: "A natural sense of where a group should head, best used when asked." },
  8: { theme: "contributing something of one's own", about: "Wants to add something distinct to the whole. Let it be seen in the design." },
  9: { theme: "focus on detail", about: "Can stay with small tasks a long time: sowing seed, pruning, lists." },
  10: { theme: "being true to oneself", about: "Behaves as itself and loves itself that way. Nobody needs to be someone else here." },
  11: { theme: "ideas and images", about: "Full of ideas. Not every idea needs acting on; sharing them is often enough." },
  12: { theme: "careful expression", about: "Speaks well when the mood is right. Waiting for the mood is wiser than forcing the words." },
  13: { theme: "listening", about: "People tell this one their stories. A good keeper of a couple's memories." },
  14: { theme: "power to build resources", about: "Steady energy for the work that makes the land abundant." },
  15: { theme: "love of people, and changing rhythms", about: "Its pace swings, sometimes busy, sometimes slow. Both belong." },
  16: { theme: "skill through practice", about: "Gets good through repetition and enthusiasm. A craft practised together suits it." },
  17: { theme: "opinions and how things fit", about: "Has a view on how things should be organised. Offered as a view, it is welcome." },
  18: { theme: "correcting what can be better", about: "Sees what could be improved. Said with care, after what already works, it helps." },
  19: { theme: "sensing needs", about: "Feels what others need: food, warmth, closeness. Its own needs matter as much." },
  20: { theme: "the present moment", about: "Lives in the now, and speaks and acts on what is happening today." },
  21: { theme: "running one's own domain", about: "Likes charge of its own area. A part of the land to run itself suits it." },
  22: { theme: "grace and openness", about: "Opens when the mood is right. A gentle hour does more than a hard talk." },
  23: { theme: "saying what is new, simply", about: "Explains new insights. When it tells matters more than the words." },
  24: { theme: "turning a thought until it clears", about: "Turns things over again and again. Quiet time lets it land on a knowing." },
  25: { theme: "innocence and love for all life", about: "Loves living things without conditions: a natural warmth with animals and plants." },
  26: { theme: "persuading and passing things on", about: "Good at selling an idea. Worth checking that what is promised is what is true." },
  27: { theme: "caring for others", about: "Looks after others, and needs looking after too." },
  28: { theme: "finding what is worth the struggle", about: "Needs life to mean something. A shared purpose keeps it going." },
  29: { theme: "saying yes and seeing it through", about: "Commits fully, so what it says yes to matters." },
  30: { theme: "longing and new feelings", about: "A fire of wanting. The desire is part of the point, not only the having." },
  31: { theme: "leading through influence", about: "People follow its lead when they have asked for it." },
  32: { theme: "what will last", about: "An instinct for what will endure and what will fail, useful when choosing trees and plans." },
  33: { theme: "retreat and remembering", about: "Needs to step back and be private, then tells what it learned." },
  34: { theme: "raw power to act", about: "Strong working energy when busy with what it truly answers to." },
  35: { theme: "wanting new experience", about: "Craves the next experience: travel, new skills, a new season on the land." },
  36: { theme: "learning through ups and downs", about: "Goes through hard times and grows wiser from each. It needs patience, not fixing." },
  37: { theme: "friendship and family bonds", about: "Holds a household together through warmth and fair agreements." },
  38: { theme: "standing up for what matters", about: "Stubborn in a good cause. Choosing which stands are worth it is the art." },
  39: { theme: "a provoking spirit", about: "Stirs people to feel and move: teasing that wakes things up." },
  40: { theme: "aloneness after work", about: "Works hard for the people it loves, then needs time alone." },
  41: { theme: "dreams and the start of new experience", about: "Imagines what could be. Daydreams are where a design begins." },
  42: { theme: "finishing what was started", about: "Brings cycles to an end, good at seeing a planting season through." },
  43: { theme: "inner insight", about: "Sudden knowing that is hard to explain. It needs time to find words." },
  44: { theme: "remembering patterns", about: "Senses what worked and what did not before, and reads people well." },
  45: { theme: "gathering and providing", about: "Wants to provide for the group and to have a say in how things are shared." },
  46: { theme: "delight in being here, in the body", about: "Being in the right place at the right time. The land itself matters to this one." },
  47: { theme: "making sense of the past", about: "Sorts memories until they make sense. The pressure eases when it stops forcing." },
  48: { theme: "depth", about: "Wants to understand things to the bottom. Worry eases with practice." },
  49: { theme: "principles and change", about: "Knows what it will and will not accept. Change comes when a principle is crossed." },
  50: { theme: "values and care for the group", about: "Holds the values that keep a household safe and fed." },
  51: { theme: "courage and surprise", about: "Jolts things awake, and is brave when surprised." },
  52: { theme: "stillness", about: "Can sit still and focus for a long time, and gets restless when it cannot." },
  53: { theme: "starting new things", about: "Loves beginnings. Paired with someone who finishes, much gets done." },
  54: { theme: "the drive to rise", about: "Ambitious for the whole household, and wants to see things grow." },
  55: { theme: "spirit and moods", about: "Moods come and go like weather, and joy comes back." },
  56: { theme: "storytelling", about: "Tells stories that stir people: good at the welcome and the toast." },
  57: { theme: "intuition in the moment", about: "A quiet inner voice that speaks once. Listen the first time." },
  58: { theme: "joy in making things better", about: "Lively energy for improving the world around it." },
  59: { theme: "breaking down walls between people", about: "Draws closeness out of others. Intimacy grows around it." },
  60: { theme: "accepting limits", about: "Works within limits until something new breaks through. Patience with what is." },
  61: { theme: "inner truth and wonder", about: "Wonders about the big questions, and brings inspiration more than answers." },
  62: { theme: "details and naming things", about: "Names and lists things precisely: good for plant labels and plans." },
  63: { theme: "doubt and questions", about: "Questions everything. Doubt is how it tests ideas, not a lack of trust." },
  64: { theme: "images and memories", about: "A mind full of pictures. Clarity comes in its own time." },
};

/* ---------------- the 36 channels ---------------- */

/** Each channel in our own words, keyed "a-b" as ./geneKeys.ts CHANNELS lists them. */
export const CHANNEL_ABOUT: Record<string, { title: string; about: string }> = {
  "64-47": { title: "making sense of the past", about: "Pictures and memories turned over until they mean something." },
  "61-24": { title: "awareness", about: "Inner wondering that circles until a knowing arrives." },
  "63-4": { title: "logic", about: "Doubt and answers tested against each other until a pattern holds." },
  "17-62": { title: "organising", about: "Opinions laid out in details others can check." },
  "43-23": { title: "structuring insight", about: "Unusual insights put simply enough for others to grasp." },
  "11-56": { title: "curiosity", about: "Ideas and stories gathered, then told to stir people." },
  "31-7": { title: "leading the way", about: "Sees the way forward, and is heard when invited to lead." },
  "8-1": { title: "inspiration", about: "Creative self expression offered as a contribution to others." },
  "33-13": { title: "the witness", about: "Listens, remembers, and later tells what was learned." },
  "20-10": { title: "awakening", about: "Being true to oneself out loud, in the moment." },
  "45-21": { title: "stewardship", about: "Looking after the material side for the household: tools, land, who does what." },
  "16-48": { title: "talent", about: "Depth plus practice: skill that grows through repetition." },
  "20-57": { title: "the inner voice spoken", about: "Intuition put into words right away." },
  "12-22": { title: "openness", about: "Feeling put into words, with mood and timing shaping how it lands." },
  "35-36": { title: "new experience", about: "Hunger for new experience, and the feeling wisdom that comes after." },
  "20-34": { title: "busy now", about: "Power expressed straight away in action." },
  "25-51": { title: "initiation", about: "Courage to step into the unknown, often with a jolt." },
  "2-14": { title: "keeping the direction", about: "Knows where to go, and has the steady power to take others there." },
  "15-5": { title: "rhythm", about: "In tune with natural flows and timing: routines that follow the seasons." },
  "46-29": { title: "discovery", about: "Commits fully and learns from where the commitment leads." },
  "10-34": { title: "living one's convictions", about: "Power used to live by what one believes." },
  "10-57": { title: "living true", about: "An intuitive sense for what to keep and what to let go, to live as oneself." },
  "26-44": { title: "passing on what works", about: "Remembers what worked before and passes it on persuasively." },
  "37-40": { title: "community", about: "The bargain of support: one works for the household and is cared for in return." },
  "50-27": { title: "preserving", about: "Caring for others and holding the values that keep a household safe." },
  "57-34": { title: "instinct and strength", about: "Intuition in the moment, with the strength to act on it at once." },
  "32-54": { title: "ambition with instinct", about: "The drive to rise, with a sense for what will last." },
  "28-38": { title: "struggle for meaning", about: "A stubborn search for what makes life worth the effort." },
  "18-58": { title: "making things better", about: "A joyful drive to correct and improve what is around." },
  "42-53": { title: "cycles", about: "Beginning things and seeing them through to the end." },
  "3-60": { title: "something new from limits", about: "Accepts limits and works within them until something new arrives." },
  "9-52": { title: "concentration", about: "Still, focused energy for detailed work over long stretches." },
  "59-6": { title: "intimacy", about: "Breaking down the walls between people, and a feel for the right moment to come close." },
  "19-49": { title: "belonging", about: "Sensing needs, and the principles that decide who belongs: food, home, shelter." },
  "39-55": { title: "moods and spirit", about: "Moods that rise and fall, and the spirit they stir in others." },
  "41-30": { title: "dreaming", about: "Feeling and desire for new experience: dreaming the next thing." },
};

/* ---------------- the nine centers ---------------- */

export interface CenterWords {
  /** what the center is about */
  what: string;
  /** when it is defined: what can be counted on */
  defined: string;
  /** when it is open: what it takes in */
  open: string;
  /** what an open center can hand back */
  handOver: string;
  /** between two people, when one has it defined and the other open */
  between: string;
  /** a short noun for what it gives: "moods", "working energy" */
  short: string;
}

export const CENTER_WORDS: Record<Center, CenterWords> = {
  Head: {
    what: "inspiration and the pressure of questions",
    defined: "A steady stream of questions and inspiration of its own.",
    open: "Takes in other people's questions and inspiration, and can get lost in questions that belong to someone else.",
    handOver: "questions that belong to someone else",
    between: "When a question keeps nagging, ask whose question it is.",
    short: "questions",
  },
  Ajna: {
    what: "thinking and making sense",
    defined: "A fixed, reliable way of thinking things through.",
    open: "Can see a thing from many sides, so there is no need to be certain.",
    handOver: "the pressure to have a fixed opinion",
    between: "Let the open one think out loud without being pinned to an answer.",
    short: "way of thinking",
  },
  Throat: {
    what: "speaking and getting things done",
    defined: "A consistent voice: words come in a recognisable way.",
    open: "Speaks differently with different people, and may feel pressure to talk to be noticed.",
    handOver: "the urge to fill a silence",
    between: "Leave silences unfilled; the open one speaks best when asked.",
    short: "voice",
  },
  G: {
    what: "identity, love and direction",
    defined: "A steady sense of self and direction, whoever is around.",
    open: "Identity and direction shift with people and places, so the right place and the right people matter a great deal.",
    handOver: "the need to know exactly who to be",
    between: "Choose the land by how the open one feels there: place shapes who they become.",
    short: "sense of direction",
  },
  Heart: {
    what: "willpower and promises",
    defined: "Steady willpower: can make promises and keep them, with rest in between.",
    open: "Nothing to prove, though the pull to prove something or to promise too much can be strong.",
    handOver: "promises made to prove something",
    between: "The open one promises less than the other, and that is right for them.",
    short: "willpower",
  },
  Spleen: {
    what: "instinct in the moment, and a sense of safety",
    defined: "A steady instinct for what is safe and right, right now.",
    open: "May hold on to people, places and habits longer than is good, because they feel safe.",
    handOver: "what is kept only because it is familiar",
    between: "The open one may feel safer near the other; letting go of old things is easier side by side.",
    short: "instinct",
  },
  SolarPlexus: {
    what: "feelings and moods, which move in waves",
    defined: "Feelings move in a wave of their own, and clarity comes with time.",
    open: "Takes in the feelings of people nearby and feels them strongly, and may avoid conflict to keep the peace.",
    handOver: "moods that belong to someone else",
    between: "When a mood arrives, ask whose it is before acting on it.",
    short: "moods",
  },
  Sacral: {
    what: "life force, working energy, and the gut's yes and no",
    defined: "Steady working energy that renews when spent on what it answers yes to.",
    open: "Working energy comes and goes: it is borrowed from the people around, so knowing when enough is enough takes care.",
    handOver: "work past the point of enough",
    between: "The open one stops when enough is enough, even if the other is still going strong.",
    short: "working energy",
  },
  Root: {
    what: "pressure and drive",
    defined: "A steady drive and a steady way of handling pressure.",
    open: "Feels outside pressure strongly and may rush to be free of it.",
    handOver: "hurry that belongs to someone else",
    between: "The open one does not have to match the other's pace; not everything is urgent.",
    short: "drive",
  },
};

/* ---------------- type, strategy, authority ---------------- */

export interface TypeWords {
  /** one line about the type, said of anyone */
  about: string;
  /** what tiredness or being off track tends to feel like */
  offTrack: string;
  /** what it feels like when it goes well */
  onTrack: string;
}

export const TYPE_WORDS: Record<HdType, TypeWords> = {
  Generator: { about: "Life comes to a Generator, who answers it with steady working energy.", offTrack: "frustration", onTrack: "satisfaction" },
  "Manifesting Generator": { about: "A Manifesting Generator answers life like a Generator, moves fast, and often does several things at once.", offTrack: "frustration and anger", onTrack: "satisfaction" },
  Projector: { about: "A Projector sees people and how things work clearly, and guides well when invited. Energy comes in bursts, so rest is part of the work.", offTrack: "bitterness", onTrack: "success" },
  Manifestor: { about: "A Manifestor starts things on their own impulse. Telling people first clears the way.", offTrack: "anger", onTrack: "peace" },
  Reflector: { about: "A Reflector mirrors the people and places around them, and samples everyone's energy.", offTrack: "disappointment", onTrack: "delight and surprise" },
};

/** How long each authority needs to come to clarity, slowest first, for deciding together. */
export const AUTHORITY_PACE: Record<Authority, { rank: number; takes: string; way: string }> = {
  Lunar: { rank: 5, takes: "about a month, a full turn of the moon", way: "time and talking with trusted people" },
  Emotional: { rank: 4, takes: "a night or a few, until the feeling settles", way: "feelings that settle over time" },
  Mental: { rank: 3, takes: "a few conversations in places that feel right", way: "talking it over and hearing one's own words" },
  "Self-Projected": { rank: 3, takes: "a chance to say it out loud", way: "hearing one's own voice say it" },
  "Ego Manifested": { rank: 2, takes: "a moment of honest wanting", way: "what the heart truly wants" },
  "Ego Projected": { rank: 2, takes: "a moment of honest wanting", way: "what the heart truly wants" },
  Sacral: { rank: 1, takes: "a moment: the gut answers at once", way: "the gut's yes or no, right now" },
  Splenic: { rank: 1, takes: "a moment: the first hunch", way: "a quiet first hunch" },
};

/* ---------------- sources ---------------- */

export const CREDITS = {
  /** two short lines at most, shown wherever the charts show */
  short: [
    "Gene Keys by Richard Rudd: line names as genekeys.com shows them.",
    "Human Design is the system of Ra Uru Hu. Every description here is my own.",
  ],
  link: "More at genekeys.com",
  sourcesLabel: "Sources",
  sources: [
    "The positions of the Sun, Moon and planets are worked out in this browser with astronomy-engine, by Don Cross (MIT licence).",
    "The way gates, lines, spheres, type and authority are read from them follows the open source village-os project, checked against genekeys.com, humandesignchart.org and arcanepattern.com.",
    "The 64 gates, nine centers and 36 channels are the Human Design bodygraph of Ra Uru Hu (Jovian Archive). The six line names are his.",
    "The sphere names and the line words per sphere are Richard Rudd's, from the Gene Keys (genekeys.com).",
    "Every sentence about what a line, gate, channel or center means, and every suggestion of what to try, is written by me for Space of Love.",
  ],
};
