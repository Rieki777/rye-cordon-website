// The package run (WP 1.6b): one capped Claude run per piece writes each
// platform's title, caption, hashtags, first comment and alt text, in the
// lane's voice, with the lane's bible and its package-stage lessons per
// platform. Kayfabe rules go in only for Divine Union (the lane wall).
//
// Money: the run reserves in the ledger under the job's paid-call key with
// maxTurns and maxBudgetUsd, and its parsed output is checkpointed in R2
// under that key, so a retry of the job never pays twice. A lint failure
// retries once with the errors (a second paid step, also checkpointed),
// then code trims what is left and notes it.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { describeStop, runAgent, stopped, type AgentDeps, type AgentRunner } from "../../shared/agent.ts";
import type { BlobStore } from "../../shared/blob.ts";
import { callKeyFile } from "../../shared/checkpoint.ts";
import type { Config } from "../../shared/config.ts";
import { plainJsonSchema } from "../../shared/contract.ts";
import type { Db } from "../../shared/db/client.ts";
import type { Edl, WordIndex } from "../../shared/edl.ts";
import { timeline } from "../../shared/edl.ts";
import type { Flag } from "../../shared/flags.ts";
import { paidCallKey } from "../../shared/jobs.ts";
import { lanePrompt, loadLearningDocs } from "../../shared/learning-docs.ts";
import { lessonText, lessonsFor, recordLessonsUsed, usedLessons, type Lesson } from "../../shared/lessons.ts";
import { laneOf, type LaneId } from "../../shared/lanes.ts";
import { PLATFORM_IDS, PROFILES, type PlatformId } from "../../shared/platforms.ts";
import type { PieceRow } from "../../shared/pieces.ts";
import { DATA_RULE, fence } from "../10-plan/route.ts";
import { RUN_CAPS_USD } from "../10-plan/estimate.ts";
import { chaptersBlock, type PackageChapter } from "./chapters.ts";
import { SEARCH_LANES, SEARCH_PREFIX_CHARS, hashtagLimit, lintPackage, trimPackage, type LintContext, type LintIssue, type PackageText } from "./lint.ts";

/** The package run's caps (CLAUDE.md rule 5; the estimate prices it at RUN_CAPS_USD.package). */
export const PACKAGE_CAPS = { maxTurns: 3, maxBudgetUsd: RUN_CAPS_USD.package } as const;

export type CopyDeps = { db: Db; blobs: BlobStore; agent: AgentRunner; config: Config };

const PlatformCopy = z.object({
  platform: z.enum(PLATFORM_IDS),
  title: z.string().nullable(),
  description: z.string(),
  hashtags: z.array(z.string()),
  first_comment: z.string().nullable(),
  alt_text: z.string().nullable(),
});
export const CopyOutput = z.object({ search_phrase: z.string().nullable(), platforms: z.array(PlatformCopy) });
export type CopyOutput = z.infer<typeof CopyOutput>;

/** What each surface asks of its copy (the social plan 3.2, editorial rules; the limits are the profile's). */
const COPY_NOTES: Partial<Record<PlatformId, string>> = {
  youtube_long: "the title promises what the cold open delivers; the caption's first two lines carry the point",
  youtube_short: "the title is the hook; the caption points to the related long piece if there is one",
  tiktok: "one or two caption lines, search words people type, 3 to 5 hashtags; links don't work here",
  instagram_reel: "two to four caption lines, the first stands alone; written for sending to one person",
  facebook_reel: "plain words, ends with one community question",
  facebook_video: "plain words, ends with one community question",
  linkedin: "600 to 1,300 characters, the first two lines carry the point; any link goes in the first comment",
  x: "one or two lines; any link goes in the first comment",
  threads: "conversational, one topic tag",
  pinterest: "keywords people search, no hashtags",
  bluesky: "one or two lines",
};

/** A platform's limits and asks as the prompt lists them. */
export function platformBrief(platforms: readonly PlatformId[]): string {
  return platforms
    .map((id) => {
      const p = PROFILES[id];
      const t = p.text;
      const parts = [
        t.titleMax === null ? "no title (null)" : `title up to ${t.titleMax} characters${t.titleForbidden.length ? `, never ${t.titleForbidden.join(" or ")}` : ""}`,
        `caption up to ${t.descriptionMax} ${t.descriptionUnit === "bytes" ? "bytes (an emoji is 4)" : "characters"} with its hashtags`,
        hashtagLimit(p) === null ? "hashtags: a few" : `at most ${hashtagLimit(p)} hashtags`,
        t.firstComment.supported ? "a first comment" : "no first comment (null)",
        COPY_NOTES[id] ?? null,
      ].filter(Boolean);
      return `- ${id} (${p.label}): ${parts.join("; ")}`;
    })
    .join("\n");
}

/** Divine Union only: what its packages may never say (kayfabe.md; CLAUDE.md rule 2). */
const KAYFABE_PACKAGE_RULES = [
  "# Kayfabe in the packages",
  "- The absurdity is the tell: no word that names the joke anywhere viewers read, in any field or hashtag.",
  "- Hashtags lean further into the sincerity (Rye, 2026-11-21): earnest, self-serious tags like #purewisdom, #divineguidance and #fieldtransmission, never one that says it's a joke.",
  "- Every price clears the absurdity floor, or is in an absurd unit or duration, or isn't there.",
  "- Nothing sells, in any field or hashtag: no booking call, no payment app or handle, no phone or email, no link. It stays in character.",
  "- The first comment also names no price.",
  "- Rye's real name, his other lanes and his sites never appear. His character here is Brad Gardens.",
  "- No real health claim. Claims about auras, fields and lifetimes only.",
].join("\n");

/** The words of the cut in play order: what the piece says. */
export function spokenText(edl: Pick<Edl, "segments" | "variants">, words: WordIndex): string {
  return timeline(edl)
    .map((t) =>
      words
        .range(t.segment.in_word, t.segment.out_word)
        .map((w) => w.text)
        .join(" "),
    )
    .join(" / ");
}

async function packageLessons(db: Db, lane: LaneId, platforms: readonly PlatformId[]): Promise<Lesson[]> {
  const seen = new Map<number, Lesson>();
  for (const platform of platforms) for (const l of await lessonsFor(db, { lane, stage: "package", platform })) seen.set(l.id, l);
  return [...seen.values()];
}

export type CopyScene = {
  piece: Pick<PieceRow, "id" | "orderId" | "lane" | "series" | "format">;
  intent: string;
  lengthSec: number;
  edl: Edl;
  words: WordIndex;
  platforms: readonly PlatformId[];
  chapters: Partial<Record<PlatformId, PackageChapter[]>>;
  /** G5: Rye's whole brief for the order (stations/10-plan/clarify.ts orderBrief). Left out: the prompt says none. */
  brief?: string;
};

export async function buildPackagePrompt(deps: CopyDeps, s: CopyScene): Promise<{ systemPrompt: string; prompt: string }> {
  const lane = laneOf(s.piece.lane);
  const docs = await loadLearningDocs(deps.db, deps.config.docsDir, lane.id);
  const lessons = await packageLessons(deps.db, lane.id, s.platforms);
  // G9: the order card names the lessons the packager used.
  await recordLessonsUsed(deps.db, s.piece.orderId, `package-${s.piece.id.slice(s.piece.id.lastIndexOf("-") + 1)}`, usedLessons(lessons));
  const versions = s.edl.versions
    .filter((v) => s.platforms.includes(v.platform))
    .map((v) => `- ${v.platform}: on-screen text ${v.onscreen_text ? `"${v.onscreen_text}"` : "none"}; ending ${v.ending.kind}${v.ending.text ? ` "${v.ending.text}"` : ""}`);
  const chapters = Object.entries(s.chapters)
    .filter(([, c]) => c && c.length)
    .map(([p, c]) => `${p}:\n${chaptersBlock(c!)}`);
  const sections = [
    DATA_RULE,
    ...docs.sections.flatMap((x) => [x.heading, x.body]),
    ...(lane.kayfabe ? [KAYFABE_PACKAGE_RULES] : []),
    "# Lessons from Rye's earlier edits to titles and captions",
    lessons.length ? lessons.map((l) => `- ${l.platform ? `[${l.platform}] ` : ""}${lessonText(l, "Rye's own words")}`).join("\n") : "(no lessons yet)",
    `# The piece ${s.piece.id}`,
    fence("piece", `${s.piece.format}, about ${Math.round(s.lengthSec)} s${s.piece.series ? `, series ${s.piece.series}` : ""}. ${s.intent}`),
    "# Rye's brief for the order",
    fence("brief", s.brief?.trim() || "(none)"),
    "# What is said in it, in order (segments split by /)",
    fence("words", spokenText(s.edl, s.words)),
    "# Each platform's version",
    versions.join("\n") || "(none)",
    ...(chapters.length ? ["# Chapters (code writes them into the description; don't repeat them)", chapters.join("\n\n")] : []),
    "# The platforms to write for",
    platformBrief(s.platforms),
    SEARCH_LANES.includes(lane.id)
      ? `# Search\nThis lane is searched. Name one search phrase and put it in the first ${SEARCH_PREFIX_CHARS} characters of each title, or of the caption where there is no title.`
      : "# Search\nNot a search lane: search_phrase is null.",
  ];
  const systemPrompt = lanePrompt(await readFile(path.join(deps.config.promptsDir, "package.md"), "utf8"), docs);
  return { systemPrompt, prompt: sections.join("\n\n") };
}

/** Where a package step's parsed output is kept, by its paid-call key. */
export const packageCheckpointKey = (orderId: string, pieceId: string, callKey: string): string => `orders/${orderId}/package/${pieceId}/calls/${callKeyFile(callKey)}`;

export class PackageRunFailed extends Error {}

const agentDepsOf = (d: CopyDeps): AgentDeps => ({ db: d.db, agent: d.agent, dailyBudgetUsd: d.config.dailyClaudeBudgetUsd, timeZone: d.config.timezone, budgets: d.config.budgets, blobs: d.blobs });

/** One paid step, checkpointed: a retry of the job reads the saved output and pays nothing. Only a valid output is kept. */
async function paidStep(deps: CopyDeps, s: CopyScene, step: string, prompt: { systemPrompt: string; prompt: string }, jobKey: string | undefined, spend: { usd: number }, signal?: AbortSignal): Promise<CopyOutput> {
  const callKey = jobKey ? paidCallKey(jobKey, step) : null;
  const ck = callKey ? packageCheckpointKey(s.piece.orderId, s.piece.id, callKey) : null;
  // The shared checkpoint path (runAgent): only an answer that is a package is kept, as its parsed copy.
  const res = await runAgent(agentDepsOf(deps), {
    purpose: "package",
    sourceId: s.piece.orderId,
    orderId: s.piece.orderId,
    checkpoint: ck
      ? {
          key: ck,
          accept: (o) => {
            const p = CopyOutput.safeParse(o);
            return p.success ? p.data : undefined;
          },
        }
      : false,
    lane: laneOf(s.piece.lane).id,
    model: deps.config.models.packager,
    systemPrompt: prompt.systemPrompt,
    prompt: prompt.prompt,
    jsonSchema: plainJsonSchema(CopyOutput),
    ...PACKAGE_CAPS,
    ...(callKey ? { idempotencyKey: callKey } : {}),
    ...(signal ? { signal } : {}),
  });
  spend.usd += res.outcome === "aborted" || res.outcome === "timed_out" ? PACKAGE_CAPS.maxBudgetUsd : res.costUsd;
  if (res.outcome !== "success") throw stopped(new PackageRunFailed(`the package run stopped: ${describeStop(res)}`), res);
  const parsed = CopyOutput.safeParse(res.output);
  if (!parsed.success) throw new PackageRunFailed(`the package run's answer isn't a package: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  return parsed.data;
}

/** A platform's text from the run's answer; a platform it left out gets an empty caption, which lints as an error. */
function textFor(out: CopyOutput, platform: PlatformId): PackageText {
  const c = out.platforms.find((p) => p.platform === platform);
  const p = PROFILES[platform];
  if (!c) return { title: p.text.titleMax === null ? null : "", description: "", hashtags: [], first_comment: null, alt_text: null };
  const hashtags = c.hashtags.map((h) => h.trim()).filter(Boolean).map((h) => (h.startsWith("#") ? h : `#${h}`));
  return { title: c.title, description: c.description.trim(), hashtags, first_comment: c.first_comment?.trim() || null, alt_text: c.alt_text?.trim() || null };
}

export type CopyResult = {
  searchPhrase: string | null;
  /** Each platform's final text, and its lint notes (flags plus what the trim changed). */
  byPlatform: Map<PlatformId, { text: PackageText; lint: string[] }>;
  retried: boolean;
  /** What the runs cost, checkpointed ones included (logged beside the cap, to tune it). */
  spentUsd: number;
};

export type CopyOptions = { jobKey?: string; signal?: AbortSignal; flagTriggers?: readonly Flag[]; /** Divine Union: the hosts real-offers.md lists (red-team H1). */ allowedLinks?: readonly string[] };

const issueLine = (p: PlatformId, e: LintIssue) => `- ${p}: ${e.message}`;

/**
 * The package copy for a piece: the run, the lint, one retry with the
 * errors, then the trim. Returns lint-clean text for every platform (the
 * trim's notes say what code changed).
 */
export async function writeCopy(deps: CopyDeps, s: CopyScene, opts: CopyOptions = {}): Promise<CopyResult> {
  const lane = laneOf(s.piece.lane);
  const ctxOf = (platform: PlatformId, searchPhrase: string | null): LintContext => ({
    lane,
    platform,
    searchPhrase,
    chapters: s.chapters[platform] ?? [],
    priceFloorUsd: deps.config.kayfabe.priceFloorUsd,
    allowedLinks: opts.allowedLinks ?? [],
    flagTriggers: opts.flagTriggers ?? [],
  });
  const errorsOf = (out: CopyOutput) =>
    s.platforms.flatMap((p) => lintPackage(textFor(out, p), ctxOf(p, out.search_phrase)).errors.map((e) => issueLine(p, e)));
  const prompt = await buildPackagePrompt(deps, s);
  const spend = { usd: 0 };
  let out = await paidStep(deps, s, "copy", prompt, opts.jobKey, spend, opts.signal);
  let errors = errorsOf(out);
  let retried = false;
  if (errors.length) {
    retried = true;
    const again = { ...prompt, prompt: `${prompt.prompt}\n\n# Lint errors from your first try (fix every one)\n${errors.join("\n")}\n\n# Your first try\n${fence("first_try", JSON.stringify(out))}` };
    out = await paidStep(deps, s, "copy-retry", again, opts.jobKey, spend, opts.signal);
    errors = errorsOf(out);
  }
  const byPlatform = new Map<PlatformId, { text: PackageText; lint: string[] }>();
  for (const p of s.platforms) {
    const ctx = ctxOf(p, out.search_phrase);
    const { text, notes } = trimPackage(textFor(out, p), ctx);
    byPlatform.set(p, { text, lint: [...lintPackage(text, ctx).flags, ...notes] });
  }
  const cap = PACKAGE_CAPS.maxBudgetUsd * (retried ? 2 : 1);
  console.log(`package ${s.piece.id}: $${spend.usd.toFixed(4)} of a $${cap.toFixed(2)} cap (${retried ? "the run and its lint retry" : "one run"}), ${s.platforms.length} platforms`);
  return { searchPhrase: out.search_phrase?.trim() || null, byPlatform, retried, spentUsd: spend.usd };
}
