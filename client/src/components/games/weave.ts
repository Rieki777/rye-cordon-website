/*
 * What happens in "The game that remembers", without the drawing: who is at
 * the table, what the village can still do, and the one line that says so.
 * Every line is written from the board as it stands after the move, and
 * server/weave.test.ts plays thousands of games to hold each one to it.
 * Rye's voice. No em-dashes.
 */

export type Mode = "heads" | "woven";

export interface Player {
  id: string;
  name: string;
  role: string;
  /** the wood it's cut from: the face and the side */
  wood: [string, string];
  knows: string[];
  present: boolean;
  isRye?: boolean;
  isNew?: boolean;
}

export const PRACTICES = [
  { id: "decide", label: "How we decide", color: "#e8b04a" },
  { id: "treasury", label: "The treasury", color: "#a87646" },
  { id: "ledger", label: "The ledger", color: "#8b7fc0" },
  { id: "water", label: "Water and soil", color: "#3f8583" },
  { id: "welcome", label: "Welcoming newcomers", color: "#6b9a4a" },
  { id: "quests", label: "The quest board", color: "#d8879a" },
];
export const ALL = PRACTICES.length;

const START: Player[] = [
  { id: "ana", name: "Ana", role: "gardener", wood: ["#8fa86a", "#5c7a3f"], knows: ["water"], present: true },
  { id: "kai", name: "Kai", role: "builder", wood: ["#a87646", "#6b4726"], knows: ["water", "quests"], present: true },
  { id: "rye", name: "Rye", role: "game designer", wood: ["#e8b04a", "#b57a22"], knows: ["decide", "treasury", "ledger", "welcome", "quests"], present: true, isRye: true },
  { id: "mira", name: "Mira", role: "steward", wood: ["#4f9a98", "#235553"], knows: ["welcome"], present: true },
  { id: "leo", name: "Leo", role: "bookkeeper", wood: ["#a79bd6", "#6a5ea0"], knows: ["ledger"], present: true },
];

const NEWCOMERS = [
  { id: "nia", name: "Nia" },
  { id: "tomas", name: "Tomás" },
];

export const INTRO: Record<Mode, string> = {
  heads: "Right now the village's know-how lives in people's heads, and most of it in mine. Send me on sabbatical and see what happens.",
  woven:
    "Now everything the village knows gets woven into a codex, one living book anyone can read. Watch the threads flow into it, then send me away.",
};

export interface State {
  mode: Mode;
  players: Player[];
  /** the practices written in the codex */
  codex: string[];
  story: string;
  /** how many practices were still alive when Rye left, each way of playing */
  left: Partial<Record<Mode, number>>;
}

export type Move = { do: "tick" } | { do: "toggle"; id: string } | { do: "invite" } | { do: "mode"; mode: Mode } | { do: "reset" };

/** "water and soil, and the quest board": a comma where one of the two is already a pair */
export const list = (items: string[], word: "and" | "or") =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")}${word === "and" && items.length === 2 && items[0].includes(" and ") ? "," : ""} ${word} ${items[items.length - 1]}`;

export const names = (ids: string[]) => PRACTICES.filter((p) => ids.includes(p.id)).map((p) => p.label.toLowerCase());

const COUNT = ["none", "one", "two", "three", "four"];

/** what nobody can do any more, kept short: the board already shows every name */
const nobody = (lost: string[]) =>
  lost.length === ALL ? "any of it" : lost.length > 3 ? `${lost[0]}, ${lost[1]} or ${COUNT[lost.length - 2]} more practices` : list(lost, "or");

/** what the village can still do: what the people here know, and what the codex holds */
export const alive = (s: Pick<State, "mode" | "players" | "codex">) =>
  new Set([...(s.mode === "woven" ? s.codex : []), ...s.players.filter((p) => p.present).flatMap((p) => p.knows)]);

/** the next thing time brings, and after how long: never before what was just said can be read */
export function nextTick(s: State): { after: number; then: State } | null {
  if (s.mode === "woven") {
    // one more practice is woven into the codex
    const k = s.players.filter((p) => p.present).flatMap((p) => p.knows).find((x) => !s.codex.includes(x));
    if (k) return { after: 720, then: { ...s, codex: [...s.codex, k] } };
    if (s.story === INTRO.woven) return { after: 2600, then: { ...s, story: "Every practice is in the codex. Anyone can pick up any thread now. Go on, send me away." } };
  }
  const learner = s.players.find((p) => p.present && p.isNew && p.knows.length < 2);
  if (!learner) return null;
  // without a codex they learn from whoever is here and has time (I don't)
  const teachers = s.players.filter((p) => p.present && p.id !== learner.id && !p.isRye);
  const taught = [...new Set(s.mode === "woven" ? s.codex : teachers.flatMap((p) => p.knows))].filter((x) => !learner.knows.includes(x)).slice(0, 2 - learner.knows.length);
  if (!taught.length) return null;
  // what they learned, said once: "water and soil from Ana, and the quest board from Kai"
  const from = new Map<string, string[]>();
  for (const k of taught) {
    const who = s.mode === "woven" ? "the codex" : (teachers.find((p) => p.knows.includes(k))?.name ?? "");
    from.set(who, [...(from.get(who) ?? []), k]);
  }
  const lesson = Array.from(from, ([who, ks]) => `${list(names(ks), "and")} from ${who}`).join(", and ");
  return {
    after: 4200,
    then: {
      ...s,
      players: s.players.map((p) => (p.id === learner.id ? { ...p, knows: [...p.knows, ...taught] } : p)),
      // the line is about them only while nothing else has happened since they sat down
      story: s.story.startsWith(learner.name) ? `${learner.name} learned ${lesson}.` : s.story,
    },
  };
}

/** what nobody at the table remembers and the codex doesn't hold */
const missing = (s: Pick<State, "mode" | "players" | "codex">) => {
  const still = alive(s);
  return names(PRACTICES.filter((p) => !still.has(p.id)).map((p) => p.id));
};

/** every line is written from the board as it stands after the move, so the story never says what isn't so */
function toggle(s: State, id: string): State {
  const who = s.players.find((p) => p.id === id);
  if (!who) return s;
  // in a woven village nobody leaves with a practice still only in their head: whatever isn't written yet is written first
  const hurried = s.mode === "woven" && who.present && s.codex.length < ALL;
  const codex = hurried ? [...new Set([...s.codex, ...s.players.filter((p) => p.present).flatMap((p) => p.knows)])] : s.codex;
  const next: State = { ...s, codex, players: s.players.map((p) => (p.id === id ? { ...p, present: !p.present } : p)) };
  const before = missing(s);
  const lost = missing(next);

  if (!who.present) {
    const back = before.filter((x) => !lost.includes(x));
    if (!s.players.some((p) => p.present) && s.mode === "woven") {
      next.story = `${who.isRye ? "I open" : `${who.name} opens`} the codex and ${who.isRye ? "start" : "starts"} to play. The village wakes up.`;
    } else if (lost.length) {
      // the one thing I don't know is water and soil: say who does
      next.story = who.isRye ? `I'm back, and it helps. Still, nobody here remembers ${nobody(lost)}. Ana or Kai would.` : `${who.name} comes back. Still, nobody here remembers ${nobody(lost)}.`;
    } else if (!who.isRye) {
      next.story = back.length ? `${who.name} is back, and so ${back.length > 1 ? "are" : "is"} ${list(back, "and")}.` : `${who.name} comes back to the table.`;
    } else {
      next.story =
        s.mode === "woven"
          ? "I'm back. In a woven game I come home to a village that kept playing."
          : back.length
            ? "I'm back, and the village can move again. Everything still runs through me."
            : "I'm back at the table.";
    }
    return next;
  }

  if (who.isRye) next.left = { ...s.left, [s.mode]: ALL - lost.length };
  // the second way of playing, seen for the first time: the line answers what happened the other way
  const same = who.isRye && s.left[s.mode] === undefined && s.left[other(s.mode)] !== undefined ? "Same season, same sabbatical. " : "";
  if (!next.players.some((p) => p.present)) {
    next.story =
      s.mode === "woven"
        ? "Everyone has gone home. The codex remembers every practice, and it waits for someone to play."
        : "Everyone has gone home, and everything they knew went with them.";
  } else if (lost.length) {
    const start = same ? `${same}This time nobody` : `${who.isRye ? "I step away" : `${who.name} steps away`}. Nobody`;
    next.story = `${start} left remembers ${nobody(lost)}. ${lost.length >= 2 ? "The game stalls." : "The game wobbles."}`;
  } else if (!who.isRye) {
    next.story = hurried
      ? `Everyone writes down the last of what they know, and ${who.name} steps away. Nothing is lost. The game keeps playing.`
      : `${who.name} steps away. Nothing is lost. The game keeps playing.`;
  } else if (same && s.mode === "woven") {
    next.story = `${same}The codex holds everything I knew, so this time the village keeps playing.`;
  } else if (hurried) {
    next.story = "I write down the last of what I know and step away. The codex holds all of it. Play continues without me.";
  } else {
    next.story =
      s.mode === "woven"
        ? "I step away for a season. The codex holds everything I knew. Play continues without me."
        : "I step away for a season. Someone else still knows every practice. Play continues without me.";
  }
  return next;
}

/** what a newcomer finds when they sit down */
function welcome(s: State, name: string) {
  const anyone = s.players.some((p) => p.present);
  if (s.mode === "woven") {
    if (!anyone) return `${name} opens the codex and starts to play. The village wakes up.`;
    return s.codex.length < ALL ? `${name} joins and learns from the codex as it fills.` : `${name} joins and learns straight from the codex.`;
  }
  if (!anyone) return `${name} joins an empty table. There's nobody left to learn from.`;
  if (s.players.some((p) => p.isRye && p.present)) {
    return `${name} joins. They can only learn from whoever is here and has time to teach, and I'm too stretched to teach anyone.`;
  }
  const lost = missing(s);
  if (lost.length === ALL) return `${name} joins. Nobody at the table remembers how the village runs, so there's nothing to learn.`;
  return `${name} joins. The people here can teach what they know.${lost.length ? ` Nobody can teach ${nobody(lost)}.` : ""}`;
}

/** the way of playing that isn't this one */
export const other = (mode: Mode): Mode => (mode === "heads" ? "woven" : "heads");

export const fresh = (mode: Mode, left: State["left"] = {}): State => ({ mode, players: START, codex: [], story: INTRO[mode], left });

export function play(s: State, move: Move): State {
  switch (move.do) {
    case "tick":
      return nextTick(s)?.then ?? s;
    case "toggle":
      return toggle(s, move.id);
    case "invite": {
      const n = NEWCOMERS[s.players.length - START.length];
      if (!n) return { ...s, story: "The table is full for now." };
      return {
        ...s,
        players: [...s.players, { ...n, role: "newcomer", wood: ["#f3e6c8", "#c9b88f"], knows: [], present: true, isNew: true }],
        story: welcome(s, n.name),
      };
    }
    case "mode":
      return move.mode === s.mode ? s : fresh(move.mode, s.left);
    case "reset":
      return fresh("heads");
  }
}
