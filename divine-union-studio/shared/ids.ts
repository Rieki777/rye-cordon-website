import { ulid } from "ulid";

export const newSourceId = (): string => ulid();

export const clipIdFor = (sourceId: string, n: number): string =>
  n === 0 ? `${sourceId}-long` : `${sourceId}-c${String(n).padStart(2, "0")}`;

export const clipCode = (seq: number, n: number): string => (n === 0 ? `#${seq}-long` : `#${seq}-${n}`);

/** Parses what Rye types: "42", "#42", "42-1", "#42-long". */
export function parseCode(input: string): { seq: number; n: number | null } | null {
  const m = /^#?(\d+)(?:-(\d+|long))?$/.exec(input.trim());
  if (!m) return null;
  const n = m[2] === undefined ? null : m[2] === "long" ? 0 : Number(m[2]);
  return { seq: Number(m[1]), n };
}
