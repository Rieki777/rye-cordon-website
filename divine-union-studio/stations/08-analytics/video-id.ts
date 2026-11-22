// A post's YouTube video id, read from the link Rye pasted on Mark posted or
// /posted (shared/posts.ts keeps it). Shorts, watch, live and youtu.be links
// all carry it; anything else is null.
import { accountOfUrl, parsePostUrl } from "../../shared/posts.ts";

/** YouTube's video ids: 11 characters of letters, digits, - and _. */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export function youtubeVideoId(link: string | null | undefined): string | null {
  if (!link) return null;
  const url = parsePostUrl(link);
  if (!url || accountOfUrl(url) !== "youtube") return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);
  let id: string | null = null;
  if (host === "youtu.be" || host.endsWith(".youtu.be")) id = parts[0] ?? null;
  else if (parts[0] === "watch") id = url.searchParams.get("v");
  else if (["shorts", "live", "embed", "v"].includes(parts[0] ?? "")) id = parts[1] ?? null;
  return id && VIDEO_ID.test(id) ? id : null;
}
