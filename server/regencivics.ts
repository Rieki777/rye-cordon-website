/*
 * Live signal from the running Game. Pulls two PUBLIC tRPC queries off
 * regencivics.earth (the same data anonymous visitors see): the current
 * season and the active land projects. Cached in memory for a few minutes
 * and fully fail-silent, so the personal site never depends on the other
 * service being up. If anything goes wrong we return null and the strip
 * simply doesn't render.
 */

const BASE =
  process.env.REGENCIVICS_BASE_URL ?? "https://regencivics.earth";
const CACHE_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 3500;

export interface LiveStatus {
  season: { name: string; slug: string } | null;
  projectCount: number;
  projects: Array<{ name: string; location: string | null }>;
}

let cache: { at: number; value: LiveStatus | null } | null = null;

async function callPublicQuery(path: string): Promise<unknown> {
  const input = encodeURIComponent(JSON.stringify({ "0": { json: null } }));
  const url = `${BASE}/api/trpc/${path}?batch=1&input=${input}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as Array<{
      result?: { data?: { json?: unknown } };
    }>;
    return body?.[0]?.result?.data?.json ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getLiveStatus(): Promise<LiveStatus | null> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_MS) return cache.value;

  try {
    const [seasonRaw, projectsRaw] = await Promise.all([
      callPublicQuery("game.currentSeason"),
      callPublicQuery("community.activeLandProjects"),
    ]);

    const season =
      seasonRaw && typeof seasonRaw === "object"
        ? {
            name: String((seasonRaw as Record<string, unknown>).name ?? ""),
            slug: String((seasonRaw as Record<string, unknown>).slug ?? ""),
          }
        : null;

    const projectsArr = Array.isArray(projectsRaw)
      ? (projectsRaw as Array<Record<string, unknown>>)
      : [];
    const projects = projectsArr
      .filter((p) => p && typeof p.projectName === "string")
      .map((p) => ({
        name: String(p.projectName),
        location: p.location ? String(p.location) : null,
      }));

    // Nothing usable came back. Treat as unavailable.
    if (!season && projects.length === 0) {
      cache = { at: now, value: null };
      return null;
    }

    const value: LiveStatus = {
      season,
      projectCount: projects.length,
      projects: projects.slice(0, 6),
    };
    cache = { at: now, value };
    return value;
  } catch {
    cache = { at: now, value: null };
    return null;
  }
}
