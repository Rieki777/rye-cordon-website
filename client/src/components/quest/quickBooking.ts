/*
 * The Storyteller's quick booking form, for organizers who won't record a
 * voice note between meetings. Its fields fold into the same answers array
 * /api/quest already takes (at most 4 items of { prompt, text }), so the
 * server schema never changes. Rye's voice. No em-dashes.
 */

export interface QuickBooking {
  event: string;
  dates: string;
  city: string;
  audience: string;
  talk: string;
  format: string;
  budget: string;
  notes: string;
}

export type QuickField = keyof QuickBooking;

export const EMPTY_QUICK: QuickBooking = { event: "", dates: "", city: "", audience: "", talk: "", format: "", budget: "", notes: "" };

export const HELP_ME_CHOOSE = "Help me choose";
export const FORMATS = ["Keynote", "Workshop", "Panel", "Podcast or interview", "Multi-day intensive"];

/** Required fields in the order they appear, so focus goes to the first one missing. */
export const QUICK_REQUIRED: QuickField[] = ["event", "dates", "city", "audience"];

const MESSAGES: Partial<Record<QuickField, string>> = {
  event: "Add the event's name, so I know where I'd be speaking",
  dates: "Add a date or a range, even a rough one",
  city: "Add the city, or write online",
  audience: "Add a rough audience size, like 40 or 2,000",
};

export function quickErrors(q: QuickBooking): Partial<Record<QuickField, string>> {
  const out: Partial<Record<QuickField, string>> = {};
  for (const f of QUICK_REQUIRED) if (!q[f].trim()) out[f] = MESSAGES[f];
  return out;
}

const lines = (...pairs: Array<[string, string]>) =>
  pairs
    .filter(([, v]) => v.trim())
    .map(([k, v]) => `${k}: ${v.trim()}`)
    .join("\n");

/** Map the form into the quest's answers, keeping only the non-empty ones. */
export function quickAnswers(q: QuickBooking): Array<{ prompt: string; text: string }> {
  return [
    { prompt: "Event and date", text: lines(["Event", q.event], ["Date", q.dates], ["Kind of session", q.format], ["Talk", q.talk]) },
    { prompt: "City and audience", text: lines(["City", q.city], ["Audience size", q.audience]) },
    { prompt: "Budget range", text: q.budget.trim() },
    { prompt: "Anything else I should know?", text: q.notes.trim() },
  ].filter((a) => a.text);
}

/** the same words as one piece of writing, for someone who fills in part of the form and then tells me the rest by voice */
export const quickNote = (q: QuickBooking) =>
  [
    lines(["Event", q.event], ["Date", q.dates], ["Kind of session", q.format], ["Talk", q.talk], ["City", q.city], ["Audience size", q.audience], ["Budget range", q.budget]),
    q.notes.trim(),
  ]
    .filter(Boolean)
    .join("\n");

/** a ticket on /speaking names its kind of session in the note ("Kind of session: Panel."): the form then picks it from the list */
export const formatInNote = (note: string): string | undefined => FORMATS.find((f) => note.trim() === `Kind of session: ${f}.`);

/** "Book this talk" on /speaking sends the talk's name in the note: here it picks that talk in the list */
export function talkInNote(note: string, titles: string[]): string | undefined {
  return titles.find((t) => note.trim() === `I'd love your talk "${t}".`);
}
