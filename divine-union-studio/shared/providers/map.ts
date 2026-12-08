// Turning our input into a model's input (fal and Replicate models each name
// their parameters differently), and finding the media links in an answer.
import type { ResolvedInput } from "./adapter.ts";
import type { InputMapping } from "./routes.ts";

/** The route's params, with each mapped input written under the model's name for it. */
export function mapInputs(input: ResolvedInput, mapping: InputMapping, params: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...params };
  for (const [ours, field] of Object.entries(mapping)) {
    const value = (input as Record<string, unknown>)[ours];
    if (value === undefined || value === null || field === undefined) continue;
    const { name, as } = typeof field === "string" ? { name: field, as: undefined } : field;
    if (as === "string") out[name] = String(value);
    else if (as === "s") out[name] = `${value}s`;
    else if (as === "array") out[name] = Array.isArray(value) ? value : [value];
    else if (as === "seconds") out[name] = Math.round(Number(value));
    else out[name] = value;
  }
  return out;
}

/** Every media link in an answer: objects with a url, and bare https strings. */
export function findMediaUrls(value: unknown): { url: string; contentType?: string }[] {
  const found: { url: string; contentType?: string }[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") {
      if (/^https?:\/\//.test(v)) found.push({ url: v });
      return;
    }
    if (Array.isArray(v)) {
      for (const item of v) walk(item);
      return;
    }
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (typeof o.url === "string" && /^https?:\/\//.test(o.url)) {
        const ct = typeof o.content_type === "string" ? o.content_type : typeof o.contentType === "string" ? o.contentType : undefined;
        found.push(ct ? { url: o.url, contentType: ct } : { url: o.url });
        return;
      }
      for (const item of Object.values(o)) walk(item);
    }
  };
  walk(value);
  return found;
}
