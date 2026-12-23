/*
 * Reading the small JSON files the site keeps in its bucket (the shared
 * forest, his narrations, the Studio's reel). Only one answer means "nothing
 * saved yet": the bucket saying the file was never written. A dropped
 * connection used to read as an empty list too, and the next save then wrote
 * that empty list over everything. A failed read throws instead, and whoever
 * asked must not save until a read has worked.
 */

/** true when the bucket says the file was never written */
export function neverSaved(e: unknown): boolean {
  const err = e as { name?: string; $metadata?: { httpStatusCode?: number } } | null;
  return err?.name === "NoSuchKey" || err?.name === "NotFound" || err?.$metadata?.httpStatusCode === 404;
}

/** One saved file through `parse`, `empty` when it was never written. Throws when it can't be read or isn't JSON. */
export async function readSaved<T>(read: () => Promise<string>, parse: (raw: unknown) => T, empty: T): Promise<T> {
  let text: string;
  try {
    text = await read();
  } catch (e) {
    if (neverSaved(e)) return empty;
    throw e;
  }
  return parse(JSON.parse(text));
}
