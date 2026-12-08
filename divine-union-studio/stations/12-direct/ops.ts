// applyEdlOps (WP 1.4): Redo notes and the critic's fixes come back as EDL
// ops, never a new EDL. Pure: the model part in, the changed model part out,
// or every op that doesn't apply. Check runs on the result (check.ts).
import type { EdlOp, ModelEdl } from "../../shared/edl.ts";

export type OpsResult = { ok: true; model: ModelEdl } | { ok: false; errors: string[] };

export function applyEdlOps(model: ModelEdl, ops: readonly EdlOp[]): OpsResult {
  const m: ModelEdl = structuredClone(model);
  const errors: string[] = [];
  const segAt = (id: string) => m.segments.findIndex((s) => s.id === id);
  const insertAfter = <T>(list: T[], item: T, idx: number) => list.splice(idx + 1, 0, item);
  ops.forEach((op, n) => {
    const at = `op ${n + 1} (${op.op})`;
    switch (op.op) {
      case "set_segment": {
        const i = segAt(op.segment);
        if (i < 0) return void errors.push(`${at}: no segment ${op.segment}`);
        m.segments[i] = { ...m.segments[i]!, ...op.set };
        return;
      }
      case "drop_segment": {
        const i = segAt(op.segment);
        if (i < 0) return void errors.push(`${at}: no segment ${op.segment}`);
        if (m.segments.length === 1) return void errors.push(`${at}: a piece keeps at least one segment`);
        m.segments.splice(i, 1);
        for (const l of m.variants.lengths) l.drop_segments = l.drop_segments.filter((d) => d !== op.segment);
        for (const h of m.variants.hooks) if (h.open_segment === op.segment) h.open_segment = null;
        m.framing.per_segment = m.framing.per_segment.filter((x) => x.segment !== op.segment);
        m.framing.shots = m.framing.shots.filter((x) => x.segment !== op.segment);
        return;
      }
      case "add_segment": {
        if (segAt(op.segment.id) >= 0) return void errors.push(`${at}: segment ${op.segment.id} exists`);
        const i = op.after === null ? -1 : segAt(op.after);
        if (op.after !== null && i < 0) return void errors.push(`${at}: no segment ${op.after}`);
        insertAfter(m.segments, op.segment, i);
        return;
      }
      case "move_segment": {
        const i = segAt(op.segment);
        if (i < 0) return void errors.push(`${at}: no segment ${op.segment}`);
        if (op.after === op.segment) return void errors.push(`${at}: a segment can't follow itself`);
        const [seg] = m.segments.splice(i, 1);
        const j = op.after === null ? -1 : segAt(op.after);
        if (op.after !== null && j < 0) {
          m.segments.splice(i, 0, seg!);
          return void errors.push(`${at}: no segment ${op.after}`);
        }
        insertAfter(m.segments, seg!, j);
        return;
      }
      case "set_beat": {
        const b = m.beats.find((x) => x.id === op.beat);
        if (!b) return void errors.push(`${at}: no beat ${op.beat}`);
        Object.assign(b, op.set);
        return;
      }
      case "add_beat":
        if (m.beats.some((x) => x.id === op.beat.id)) return void errors.push(`${at}: beat ${op.beat.id} exists`);
        m.beats.push(op.beat);
        return;
      case "remove_beat": {
        const before = m.beats.length;
        m.beats = m.beats.filter((x) => x.id !== op.beat);
        if (m.beats.length === before) errors.push(`${at}: no beat ${op.beat}`);
        return;
      }
      case "set_captions":
        m.captions = { ...m.captions, ...op.set };
        return;
      case "set_framing":
        if (op.segment === null) m.framing.default = op.mode;
        else if (segAt(op.segment) < 0) errors.push(`${at}: no segment ${op.segment}`);
        else m.framing.per_segment = [...m.framing.per_segment.filter((x) => x.segment !== op.segment), { segment: op.segment, mode: op.mode }];
        return;
      case "set_hook": {
        const h = m.variants.hooks.find((x) => x.id === op.hook);
        if (h) {
          h.hook_card = op.hook_card;
          h.open_segment = op.open_segment;
        } else m.variants.hooks.push({ id: op.hook, hook_card: op.hook_card, open_segment: op.open_segment });
        return;
      }
      case "set_version": {
        const v = m.versions.find((x) => x.platform === op.platform);
        if (!v) return void errors.push(`${at}: no ${op.platform} version`);
        Object.assign(v, op.set);
        return;
      }
      case "add_version":
        if (m.versions.some((x) => x.platform === op.version.platform)) return void errors.push(`${at}: ${op.version.platform} has a version; use set_version`);
        m.versions.push(op.version);
        if (!m.variants.aspects.includes(op.version.aspect)) m.variants.aspects.push(op.version.aspect);
        return;
      case "set_length": {
        const missing = op.drop_segments.find((d) => segAt(d) < 0);
        if (missing) return void errors.push(`${at}: no segment ${missing}`);
        const l = m.variants.lengths.find((x) => x.id === op.length);
        if (l) l.drop_segments = [...op.drop_segments];
        else m.variants.lengths.push({ id: op.length, drop_segments: [...op.drop_segments] });
        return;
      }
      case "set_sound":
        m.sound = { ...m.sound, ...op.set };
        return;
      case "remove_fill": {
        const before = m.fills.length;
        m.fills = m.fills.filter((f) => f.id !== op.fill);
        if (m.fills.length === before) errors.push(`${at}: no fill ${op.fill}`);
        return;
      }
    }
  });
  return errors.length ? { ok: false, errors } : { ok: true, model: m };
}
