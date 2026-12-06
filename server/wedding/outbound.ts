/*
 * How often this whole server may call each outside host: so many requests a
 * minute and so many a day, counted across every design and every person.
 * The place lookup (Open-Meteo), the plant library (Permapeople) and the wild
 * neighbors (GBIF) ask here before every request. When a host's budget is
 * spent the request is not made, and the caller answers "offline" as it does
 * when the host is down, so nobody can hammer those services through us.
 *
 * The numbers are generous for real use (a design looks its place up a few
 * times, a search is cached for a day) and well under what each service asks
 * of its free users.
 */

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

export interface HostCaps {
  perMinute: number;
  perDay: number;
}

export const HOST_CAPS: Record<string, HostCaps> = {
  // ten years of daily weather in one request: the heaviest call we make
  "archive-api.open-meteo.com": { perMinute: 30, perDay: 2000 },
  "api.open-meteo.com": { perMinute: 60, perDay: 5000 },
  "permapeople.org": { perMinute: 60, perDay: 5000 },
  "api.gbif.org": { perMinute: 120, perDay: 10000 },
  // lane 6b: the written reading (Anthropic's Claude). Each call costs money, so the whole site gets twelve a day (Rye, 2026-12-05)
  "api.anthropic.com": { perMinute: 6, perDay: 12 },
};
const OTHER: HostCaps = { perMinute: 30, perDay: 2000 };

export interface Outbound {
  /** count one request to this host; false when its budget is spent (and nothing is counted) */
  take(host: string): boolean;
}

export function createOutbound(caps: Record<string, HostCaps> = HOST_CAPS, now: () => number = Date.now): Outbound {
  const seen = new Map<string, { minute: number[]; dayStart: number; day: number }>();
  return {
    take(host) {
      const h = host.toLowerCase();
      const cap = caps[h] ?? OTHER;
      const t = now();
      let s = seen.get(h);
      if (!s) seen.set(h, (s = { minute: [], dayStart: t, day: 0 }));
      if (t - s.dayStart >= DAY) {
        s.dayStart = t;
        s.day = 0;
      }
      s.minute = s.minute.filter((x) => t - x < MINUTE);
      if (s.minute.length >= cap.perMinute || s.day >= cap.perDay) return false;
      s.minute.push(t);
      s.day += 1;
      return true;
    },
  };
}

/** the one budget the whole server shares */
export const outbound: Outbound = createOutbound();

/** the host of a full address, for asking the budget */
export const hostOf = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
};
