// The Blender station's static check on a scene body, before anything is
// paid for or run (docs/plans/wp-blender.md). A body is a short list of
// Python statements that call the scene kit. This reads it as Python tokens
// and refuses anything outside the rules; the container runs the same rules
// again on Python's own AST (modal/blender_kit/guard.py), so a body this
// misreads still never runs.
//
// The rules: import only bpy, math, mathutils and kit, never "as"; no name,
// attribute or keyword argument in DENIED_NAMES; no dunder or _name; no
// f-string or bytes; no while, class, with, try, raise, global, yield, async;
// no decorator; non-ASCII only inside strings and comments; kit.<name> only
// for kit functions, bpy only down BPY_CHAINS, and none of the four modules
// passed around bare; ** only by a small number; numbers and strings capped.
import { BARE_ONLY, BPY_CHAINS, DENIED_KEYWORDS, DENIED_NAMES, KIT_API, LIMITS, MATHUTILS_NAMES, MODULES } from "./kit-api.ts";

type Tok =
  | { t: "name"; v: string; line: number }
  | { t: "num"; v: string; n: number; complex: boolean; line: number }
  | { t: "str"; v: string; prefix: string; line: number }
  | { t: "op"; v: string; line: number }
  | { t: "nl"; v: "\n"; line: number };

export type SceneCheck = { ok: true; strings: string[] } | { ok: false; problems: string[] };

const OPS = ["**=", "//=", ">>=", "<<=", "...", "->", "**", "//", "==", "!=", "<=", ">=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "@=", ":=", "<<", ">>"];
const SINGLE = "+-*/%@&|^~<>()[]{},:.;=!";

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", "\\": "\\", "'": "'", '"': '"', "0": "\0", a: "\x07", b: "\b", f: "\f", v: "\v" };

/** Python tokens, enough of them to check a scene body. Problems found while reading go into `problems`. */
function tokenize(src: string, problems: string[]): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  let line = 1;
  let depth = 0;
  const push = (tok: Tok) => out.push(tok);
  while (i < src.length) {
    const c = src[i]!;
    if (c === "\n") {
      if (depth === 0) push({ t: "nl", v: "\n", line });
      line++;
      i++;
      continue;
    }
    if (c === " " || c === "\t" || c === "\r" || c === "\f") {
      i++;
      continue;
    }
    if (c === "\\" && (src[i + 1] === "\n" || (src[i + 1] === "\r" && src[i + 2] === "\n"))) {
      i += src[i + 1] === "\n" ? 2 : 3;
      line++;
      continue;
    }
    if (c === "#") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))?.[0];
    if (word) {
      const q = src[i + word.length];
      if ((q === "'" || q === '"') && /^[rRbBuUfF]{1,2}$/.test(word)) {
        i = readString(src, i + word.length, word, line, problems, push, (n) => (line += n));
        continue;
      }
      push({ t: "name", v: word, line });
      i += word.length;
      continue;
    }
    if (c === "'" || c === '"') {
      i = readString(src, i, "", line, problems, push, (n) => (line += n));
      continue;
    }
    const num = /^(?:0[xXoObB][0-9a-fA-F_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)[jJ]?/.exec(src.slice(i))?.[0];
    if (num) {
      const complex = /[jJ]$/.test(num);
      const raw = num.replace(/[jJ]$/, "").replace(/_/g, "");
      push({ t: "num", v: num, n: Number(raw), complex, line });
      i += num.length;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i)) ?? (SINGLE.includes(c) ? c : null);
    if (op) {
      if ("([{".includes(op)) depth++;
      if (")]}".includes(op)) depth = Math.max(0, depth - 1);
      push({ t: "op", v: op, line });
      i += op.length;
      continue;
    }
    if (c.charCodeAt(0) > 127) problems.push(`line ${line}: non-ASCII outside a string`);
    else problems.push(`line ${line}: unexpected '${c}'`);
    i++;
  }
  push({ t: "nl", v: "\n", line });
  return out;
}

/** Reads one string literal starting at its quote; returns the index after it. */
function readString(src: string, at: number, prefix: string, line: number, problems: string[], push: (t: Tok) => void, lines: (n: number) => void): number {
  const q = src[at]!;
  const triple = src.startsWith(q.repeat(3), at);
  const close = triple ? q.repeat(3) : q;
  const raw = /[rR]/.test(prefix);
  let i = at + close.length;
  let value = "";
  let newlines = 0;
  for (;;) {
    if (i >= src.length) {
      problems.push(`line ${line}: a string never ends`);
      break;
    }
    if (src.startsWith(close, i)) {
      i += close.length;
      break;
    }
    const c = src[i]!;
    if (c === "\n") {
      if (!triple) {
        problems.push(`line ${line}: a string never ends`);
        break;
      }
      newlines++;
    }
    if (c === "\\" && i + 1 < src.length) {
      const n = src[i + 1]!;
      if (raw) {
        value += c + n;
      } else if (n === "u" || n === "x") {
        const len = n === "u" ? 4 : 2;
        const hex = src.slice(i + 2, i + 2 + len);
        value += /^[0-9a-fA-F]+$/.test(hex) && hex.length === len ? String.fromCharCode(parseInt(hex, 16)) : n;
        i += 2 + (hex.length === len ? len : 0);
        continue;
      } else if (n === "\n") {
        newlines++;
      } else {
        value += ESCAPES[n] ?? `\\${n}`;
      }
      i += 2;
      continue;
    }
    value += c;
    i++;
  }
  lines(newlines);
  push({ t: "str", v: value, prefix, line });
  return i;
}

const DUNDER = /__/;
const isOp = (t: Tok | undefined, v: string): boolean => t?.t === "op" && t.v === v;
const isName = (t: Tok | undefined, v?: string): t is Extract<Tok, { t: "name" }> => t?.t === "name" && (v === undefined || t.v === v);
const kit = new Set<string>(KIT_API);
const mathutils = new Set<string>(MATHUTILS_NAMES);
const modules = new Set<string>(MODULES);

/** bare: a name on its own (not after a dot, not a keyword argument), where BARE_ONLY words are the builtins. */
function nameProblem(name: string, bare: boolean): string | null {
  if (DENIED_NAMES.has(name) && (bare || !BARE_ONLY.has(name))) return `'${name}' isn't allowed`;
  if (DUNDER.test(name)) return `'${name}': no dunder names`;
  if (name.startsWith("_") && name !== "_") return `'${name}': no names starting with _`;
  return null;
}

function chainProblem(chain: string): string | null {
  const [base, first = ""] = chain.split(".");
  if (base === "bpy") return BPY_CHAINS.some((p) => p.test(chain)) ? null : `'${chain}' isn't on the bpy allowlist`;
  if (base === "kit") return kit.has(first) ? null : `'kit.${first}' isn't a kit function`;
  if (base === "mathutils") return mathutils.has(first) ? null : `'mathutils.${first}' isn't allowed`;
  if (base === "math") return first && !first.startsWith("_") ? null : `'math.${first}' isn't allowed`;
  return null;
}

/** An import statement from its first token; returns the index after it. */
function checkImport(toks: Tok[], i: number, problems: string[]): number {
  const head = toks[i] as Extract<Tok, { t: "name" }>;
  let j = i + 1;
  const end = () => toks[j]?.t === "nl" || isOp(toks[j], ";") || j >= toks.length;
  if (head.v === "import") {
    while (!end()) {
      const t = toks[j];
      if (isName(t)) {
        if (!modules.has(t.v)) problems.push(`import ${t.v} isn't allowed`);
        if (isOp(toks[j + 1], ".")) problems.push(`import ${t.v}.<name> isn't allowed`);
        if (isName(toks[j + 1], "as")) problems.push(`import ${t.v} as ...: no aliases`);
      }
      j++;
    }
    return j;
  }
  // from <module> import a, b
  const mod = toks[j];
  const modName = isName(mod) ? mod.v : ".";
  if (!isName(mod) || !["math", "mathutils", "kit"].includes(mod.v) || !isName(toks[j + 1], "import")) {
    problems.push(`from ${modName} import isn't allowed`);
    while (!end()) j++;
    return j;
  }
  j += 2;
  while (!end()) {
    const t = toks[j];
    if (isOp(t, "*")) problems.push(`from ${modName} import *: name what you use`);
    if (isName(t) && t.v !== "as") {
      if (isName(toks[j + 1], "as")) problems.push(`from ${modName} import ${t.v} as ...: no aliases`);
      if (isName(toks[j - 1], "as")) {
        // the alias itself: already refused
      } else if (modName === "kit" && !kit.has(t.v)) problems.push(`'${t.v}' isn't a kit function`);
      else if (modName === "mathutils" && !mathutils.has(t.v)) problems.push(`'mathutils.${t.v}' isn't allowed`);
      else if (modName === "math" && t.v.startsWith("_")) problems.push(`'math.${t.v}' isn't allowed`);
    }
    j++;
  }
  return j;
}

/**
 * Checks a scene body. ok: it may run, and `strings` is every string literal
 * in it (the only words the kit will draw, which the lane's lint reads).
 * Otherwise every rule it broke, each once.
 */
export function validateScene(body: string): SceneCheck {
  const problems: string[] = [];
  if (body.length > LIMITS.chars) problems.push(`the body is ${body.length} characters, over ${LIMITS.chars}`);
  if (body.split("\n").length > LIMITS.lines) problems.push(`the body is over ${LIMITS.lines} lines`);
  if (!body.trim()) problems.push("the body is empty");
  const toks = tokenize(body, problems);
  const strings = new Set<string>();
  let lineStart = true;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]!;
    const prev = toks[i - 1];
    const startsLine = lineStart;
    lineStart = t.t === "nl" || isOp(t, ";");
    if (t.t === "nl") continue;
    if (t.t === "str") {
      if (/[fF]/.test(t.prefix)) problems.push(`line ${t.line}: no f-strings`);
      if (/[bB]/.test(t.prefix)) problems.push(`line ${t.line}: no bytes`);
      if (t.v.length > LIMITS.string) problems.push(`line ${t.line}: a string is over ${LIMITS.string} characters`);
      if (t.v.includes("NodeScript")) problems.push(`line ${t.line}: no script nodes`);
      strings.add(t.v);
      continue;
    }
    if (t.t === "num") {
      if (t.complex) problems.push(`line ${t.line}: no complex numbers`);
      else if (!Number.isFinite(t.n) || Math.abs(t.n) > LIMITS.number) problems.push(`line ${t.line}: the number ${t.v} is over ${LIMITS.number}`);
      continue;
    }
    if (t.t === "op") {
      if (t.v === "@" && startsLine) problems.push(`line ${t.line}: no decorators`);
      if (t.v === "**" || t.v === "**=") {
        const unpacking = t.v === "**" && (isOp(prev, "(") || isOp(prev, ",") || isOp(prev, "{"));
        if (!unpacking) {
          let k = i + 1;
          if (isOp(toks[k], "-") || isOp(toks[k], "+")) k++;
          const exp = toks[k];
          const after = toks[k + 1];
          const simple = exp?.t === "num" && !exp.complex && Math.abs(exp.n) <= LIMITS.power && !isOp(after, "**") && !isOp(after, "(") && !isOp(after, ".");
          if (!simple) problems.push(`line ${t.line}: ** takes a number up to ${LIMITS.power} on its right`);
        }
      }
      continue;
    }
    // A name.
    const name = t.v;
    if (DENIED_KEYWORDS.has(name)) {
      problems.push(`line ${t.line}: no ${name}`);
      continue;
    }
    if (name === "import" || name === "from") {
      if (!startsLine) problems.push(`line ${t.line}: ${name} only starts a statement`);
      i = checkImport(toks, i, problems) - 1;
      continue;
    }
    const keyword = isOp(toks[i + 1], "=") && (isOp(prev, "(") || isOp(prev, ","));
    const p = nameProblem(name, !isOp(prev, ".") && !keyword);
    if (p) {
      problems.push(`line ${t.line}: ${p}`);
      continue;
    }
    if (modules.has(name) && !isOp(prev, ".")) {
      const parts = [name];
      let j = i + 1;
      while (isOp(toks[j], ".") && isName(toks[j + 1])) {
        parts.push((toks[j + 1] as Extract<Tok, { t: "name" }>).v);
        j += 2;
      }
      if (parts.length === 1) problems.push(`line ${t.line}: '${name}' must be used as ${name}.<name>, not passed around`);
      else {
        const cp = chainProblem(parts.join("."));
        if (cp) problems.push(`line ${t.line}: ${cp}`);
      }
    }
  }
  const unique = [...new Set(problems)];
  return unique.length ? { ok: false, problems: unique } : { ok: true, strings: [...strings].sort() };
}
