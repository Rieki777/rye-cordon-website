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
  budget: string;
  notes: string;
}

export type QuickField = keyof QuickBooking;

export const EMPTY_QUICK: QuickBooking = { event: "", dates: "", city: "", audience: "", budget: "", notes: "" };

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
    { prompt: "Event and date", text: lines(["Event", q.event], ["Date", q.dates]) },
    { prompt: "City and audience", text: lines(["City", q.city], ["Audience size", q.audience]) },
    { prompt: "Budget range", text: q.budget.trim() },
    { prompt: "Anything else I should know?", text: q.notes.trim() },
  ].filter((a) => a.text);
}
