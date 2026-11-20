// A fake miner and Director for tests that walk pieces through the flow
// (WP 1.4): each answers from what its prompt shows, the way the real runs
// read it, so a test needs no hand-made output for every chunk, batch and
// piece. Install with agent.otherwise(studioResponder()).
import type { AgentRequest, AgentResult } from "../../shared/agent.ts";
import { success } from "./fake-agent.ts";
// M1 1.6b: the packager answers clean copy for the platforms its prompt lists.
import { packageResponder } from "./fake-package.ts";

const all = (re: RegExp, text: string): RegExpExecArray[] => [...text.matchAll(re)];

function mineChunk(req: AgentRequest): unknown {
  const type = /Moment types[^`]*`([a-z_]+)`/.exec(req.prompt)?.[1] ?? "insight";
  const pieces = /# The pieces this lane is making\n\n([\s\S]*?)(?:\n\n#|$)/.exec(req.prompt)?.[1] ?? "";
  const fits = all(/^- (\S+):/gm, pieces).map((m) => m[1]!);
  const ids = all(/^(s\d+:L\d+) @/gm, req.prompt).map((m) => m[1]!);
  const candidates = [];
  // Every line alone, then every two lines together: more candidates than slots, as the real miner finds.
  // Single lines rate 3, pairs 2 (the miner's own strength, which caps a chunk's candidates).
  for (const id of ids) candidates.push({ from: id, to: id, premise: `line ${id}`, type, stands_alone: true, fits, strength: 3 });
  for (let i = 0; i + 1 < ids.length; i += 2) candidates.push({ from: ids[i]!, to: ids[i + 1]!, premise: `pair ${ids[i]}`, type, stands_alone: true, fits, strength: 2 });
  return { candidates };
}

function mineJudge(req: AgentRequest): unknown {
  const items = all(/^- ([a-z_]+):/gm, req.prompt).map((m) => m[1]!);
  const codes = all(/^## (c\d+)$/gm, req.prompt).map((m) => m[1]!);
  return { scores: codes.map((code) => ({ code, ...Object.fromEntries(items.map((k) => [k, 3])) })) };
}

function mineSelect(req: AgentRequest): unknown {
  if (req.systemPrompt.startsWith("You are a stranger")) {
    return { verdicts: all(/^## (p\d+)$/gm, req.prompt).map((m) => ({ code: m[1]!, stands_alone: true, why: "it makes sense alone" })) };
  }
  const cands = all(/^## (c\d+) video (\d+),/gm, req.prompt).map((m) => ({ code: m[1]!, video: Number(m[2]) }));
  const used = new Set<string>();
  const pieces = all(/^- (\S+-p\d+[a-z]?): videos ([\d, ]+)(; spans videos)?$/gm, req.prompt).map((m) => {
    const videos = m[2]!.split(",").map((v) => Number(v.trim()));
    const take = (video: number) => {
      const c = cands.find((x) => x.video === video && !used.has(x.code));
      if (c) used.add(c.code);
      return c;
    };
    const outline = (m[3] ? videos.map(take) : [take(videos[0]!)]).filter((c): c is { code: string; video: number } => !!c).map((c) => ({ code: c.code, angles: [] }));
    return { piece_id: m[1]!, outline };
  });
  return { pieces };
}

function direct(req: AgentRequest): unknown {
  const [, padMin] = /pads (\d+) to (\d+) ms/.exec(req.prompt) ?? [];
  const kitMin = Number(padMin ?? 120);
  const maxWords = Number(/at most (\d+) words/.exec(req.prompt)?.[1] ?? 6);
  const lead = Number(/lead at most (\d+) frames/.exec(req.prompt)?.[1] ?? 2);
  const policy = /pause policy (\w+)/.exec(req.prompt)?.[1] === "keep" ? "keep" : "natural";
  const grade = /grade (\S+);/.exec(req.prompt)?.[1] ?? "lane";
  const segments = all(/^moment (\d+) \(video \d+, (s\d+)\): (s\d+:w\d+)-(s\d+:w\d+), room before (\d+) ms, after (\d+) ms, end hold (\d+) ms/gm, req.prompt).map((m) => ({
    id: `g${m[1]}`,
    src: m[2]!,
    in_word: m[3]!,
    out_word: m[4]!,
    pad_in_ms: Math.min(kitMin, Number(m[5])),
    pad_out_ms: Math.min(kitMin, Number(m[6])),
    fade_ms: 30,
    audio_from: m[2]!,
    hold_after_ms: Number(m[7]),
    protected_pauses: Number(m[7]) > 0 ? [{ after_word: m[4]!, ms: Number(m[7]) }] : [],
  }));
  const platforms = all(/^- ([a-z_]+): [^,]+, renders (\S+) .*?endings: ([a-z_, ]+)/gm, req.prompt).map((m) => ({ platform: m[1]!, aspect: m[2]!, ending: m[3]!.split(",")[0]!.trim() }));
  const piece = /^# The piece \S+-(p\d+[a-z]?)$/m.exec(req.prompt)?.[1] ?? "p";
  const hooks = platforms.map((_, i) => ({ id: `h${i + 1}`, hook_card: `${piece.toUpperCase()}, the ${["first", "second", "third", "fourth", "fifth", "sixth"][i] ?? "next"} way in.`, open_segment: null }));
  return {
    segments,
    framing: { default: "auto", per_segment: [], per_aspect: [], shots: [] },
    captions: { mode: "calm", emphasis: [], max_words: maxWords, lead_frames: lead },
    beats: [],
    sound: { voice: "lane", bed: null, bed_db: -13, hits: [] },
    grade,
    pause_policy: policy,
    variants: { hooks: hooks.length ? hooks : [{ id: "h1", hook_card: null, open_segment: null }], lengths: [{ id: "full", drop_segments: [] }], aspects: [...new Set(platforms.map((p) => p.aspect))] },
    versions: platforms.map((p, i) => ({ platform: p.platform, hook: `h${i + 1}`, length: "full", aspect: p.aspect, onscreen_text: `${piece.toUpperCase()} line ${i + 1} on screen.`, ending: { kind: p.ending, text: null }, recaption_of: null })),
    fills: [],
    chapters: [],
    approve_odds: 0.6,
  };
}

/** Answers mine_chunk, mine_judge, mine_select, direct, direct_revise and package runs; null for anything else. */
export function studioResponder(): (req: AgentRequest) => AgentResult | null {
  return (req) => {
    switch (req.purpose) {
      case "mine_chunk":
        return success(mineChunk(req), 0.05, 1);
      case "mine_judge":
        return success(mineJudge(req), 0.03, 1);
      case "mine_select":
        return success(mineSelect(req), 0.04, 1);
      case "direct":
        return success(direct(req), 0.1, 2);
      case "direct_revise":
        return success({ ops: [], approve_odds: 0.5 }, 0.05, 1);
      case "package":
        return success(packageResponder(/search phrase and put it/.test(req.prompt) ? "aura tax" : null)(req.prompt), 0.05, 1);
      default:
        return null;
    }
  };
}
