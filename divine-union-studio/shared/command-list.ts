// Every command, in the Studio Map's groups: the one list behind the bot's
// /help all (app/commands.ts helpText) and the map's Commands section
// (docs/studio-map.html, written by `pnpm map:commands`). Change a command
// here, run `pnpm map:commands`, and republish the map; a unit test fails
// while the two differ.

export type CommandLine = {
  /** What Rye types or puts in a caption: "/drop", "#final 14-2", "pnpm drop:file". */
  cmd: string;
  /** One line, lowercase start, no full stop at the end. */
  text: string;
};

export type CommandGroup = {
  group: string;
  /** True for commands run on the laptop, not in Telegram: the map shows them, the bot's help doesn't. */
  laptop?: boolean;
  lines: readonly CommandLine[];
};

export const COMMAND_GROUPS: readonly CommandGroup[] = [
  {
    group: "Send footage",
    lines: [
      { cmd: "/drop", text: "a link to the drop page: send 5 or 6 videos and a brief at once. /drop civics picks the show; /drop logout-all signs every device out" },
      { cmd: "video + caption", text: "send a video to the bot with one line about it: it becomes an order with a plan card, like the drop page. Videos in the next minute join it. Quick clips instead keeps the old cards" },
      { cmd: "#du  #civics", text: "put one in a caption or note to pick the show" },
      { cmd: "/guide", text: "the shoot guide: light, phone settings, mic, room tone" },
      { cmd: "/idea <text>", text: "save a standalone idea" },
    ],
  },
  {
    group: "Review",
    lines: [
      { cmd: "/map", text: "the Studio Map, with what's waiting on you and what's running right now" },
      { cmd: "/review", text: "a link to the review room. /review 14 opens order 14" },
      { cmd: "/orders", text: "your last 10 orders, and quick clips videos. /order 14 shows one" },
      { cmd: "/retry order 14", text: "pick order 14 up where it stopped. /retry piece 14 2 for one piece, /retry 42 for #42" },
      { cmd: "/rush 42", text: "#42, a quick clips video (no caption, or Quick clips instead): its cards now, not Saturday. /rush alone sends every waiting card" },
      { cmd: "/kill 42", text: "stop #42, a quick clips video, and drop it" },
    ],
  },
  {
    group: "Decide and teach",
    lines: [
      { cmd: "/decide", text: "open decisions as buttons, 5 at a time. /decisions lists open ones and recent answers" },
      { cmd: "/feedback <text>", text: "a note on anything: taste becomes a lesson, process and bugs go on /backlog" },
      { cmd: "/lessons", text: "what your reviews taught the Studio. /lessons civics for one show; /lessons drop 3, /lessons refresh" },
      { cmd: "/lesson 3", text: "why the Studio follows lesson 3: its reviews, notes and history. /forget 3 drops it" },
      { cmd: "/stats", text: "how your last 30 first calls went, and how well the Studio guessed them. /stats civics for one show" },
      { cmd: "/canon", text: "the canon inbox. /canon <text> adds one; /canon approve 3, /canon reject 3" },
      { cmd: "/bible du", text: "the show's live bible as one file, to paste into any other session. /bible civics for Regen Civics" },
      { cmd: "/backlog", text: "your process and bug notes, open and planned. /backlog done 3" },
    ],
  },
  {
    group: "Post",
    lines: [
      { cmd: "/today", text: "what to post today: zips, captions and a Mark posted button (it also comes every morning)" },
      { cmd: "/posted 14-2 <link>", text: "add the link to a post you marked without one" },
      { cmd: "/posting", text: "which shows post. /posting du on, /posting du off" },
      { cmd: "/bio du tiktok <bio>", text: "check an account's bio against the tell. /bio civics <bio> for Regen Civics" },
      { cmd: "/reply <comment>", text: "paste a Divine Union comment: who it goes to, and a reply to paste" },
      { cmd: "/numbers", text: "each show's posts and YouTube numbers (it also comes Sunday mornings). /numbers civics for one show" },
    ],
  },
  {
    group: "Finish and extras",
    lines: [
      { cmd: "/resolve 14-2", text: "piece 14-2 as a DaVinci Resolve bundle, to finish by hand" },
      { cmd: "#final 14-2", text: "caption on the finished video you send back: it replaces every vertical version. #final 14-2 tiktok for one" },
      { cmd: "/blender du <brief>", text: "a 3D insert (a halo, an 11,111 counter, a made-up product on velvet): a preview still first, then Render it. 4k and 8s change size and length" },
      { cmd: "/beds sheet du", text: "10 Suno prompts for music beds" },
      { cmd: "#bed #du warm pro", text: "caption on a Suno file: adds it as a bed, with its moods and your plan" },
      { cmd: "/beds civics", text: "a show's music beds. /bed fav 12, /bed off 12, /bed tier 12 pro" },
    ],
  },
  {
    group: "Money and health",
    lines: [
      { cmd: "/budget", text: "this month's spend by show. /budget civics 200 sets a show's monthly budget" },
      { cmd: "/costs", text: "this month's spend, top providers and the biggest items. /costs order 14 for one order" },
      { cmd: "/check", text: "test every outside service live, plus a test render (a few cents)" },
      { cmd: "/backup", text: "back up the database to R2 now (it also runs every night at 3:30)" },
    ],
  },
  {
    group: "Under the hood",
    lines: [
      { cmd: "/recipes", text: "the recipe each station runs now" },
      { cmd: "/trial transcribe whisper", text: "try a new recipe in shadow; you compare both blind. /trial stop 3, /trial adopt 3" },
      { cmd: "/trials", text: "the trials and their scores" },
    ],
  },
  {
    group: "On the laptop",
    laptop: true,
    lines: [
      { cmd: "pnpm drop:file", text: "a drop from the laptop, for files too big for the phone: railway (or a /drop link), the show, a brief and the files" },
      { cmd: "pnpm youtube:auth civics", text: "one-time YouTube sign-in per channel" },
      { cmd: "pnpm look:swap C", text: "put your chosen Divine Union look into its brand kit" },
    ],
  },
];

/** The groups the bot's /help all shows: everything but the laptop's. */
export const TELEGRAM_GROUPS = COMMAND_GROUPS.filter((g) => !g.laptop);

/** "Shoot guide" from "the shoot guide": the map's style, a capital first letter. */
export const capitalized = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The map's COMMANDS array, as the page's script declares it (one group per
 * line block, plain strings, JSON-escaped). The map script writes this
 * between its two COMMANDS marker comments.
 */
export function mapCommandsScript(groups: readonly CommandGroup[] = COMMAND_GROUPS): string {
  // Inside a <script>, every < is written < so no string can close the tag.
  const str = (s: string): string => JSON.stringify(s).replace(/</g, "\\u003c");
  const blocks = groups.map((g) => {
    const items = g.lines.map((l) => `      [${str(l.cmd)}, ${str(capitalized(l.text))}]`);
    return `    { g: ${str(g.group)}, items: [\n${items.join(",\n")}\n    ]}`;
  });
  return `  var COMMANDS = [\n${blocks.join(",\n")}\n  ];`;
}
