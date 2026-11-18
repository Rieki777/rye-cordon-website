// Faces (WP 1.3, analyze). Spike S5 picks the detector (onnxruntime-node
// with YuNet at 5 fps on the 540p proxy); both are downloads Rye has to
// approve, so M1 ships the plan's fallback first: no detector, exposure on
// the center region's luma, and the reframe takes the speaker's side from
// diarization with a center crop (fit framing for two-shots). A detector
// plugs in behind this interface without changing signals.json's shape.

/** A face in one frame, in 0-1 of the frame, and the speaker diarization says is talking then. */
export type FaceBox = { t: number; x: number; y: number; w: number; h: number; score: number; speaker: number | null };

export interface FaceDetector {
  /** "none", or the model's name and version. */
  readonly name: string;
  /** Faces in one rgb24 frame. */
  detect(rgb: Buffer, width: number, height: number, t: number): Promise<FaceBox[]>;
}

export class NoFaceDetector implements FaceDetector {
  readonly name = "none";
  async detect(): Promise<FaceBox[]> {
    return [];
  }
}

/** Which speaker is talking at t, from the transcript's utterances. */
export function speakerAt(utterances: readonly { start: number; end: number; speaker: number }[], t: number): number | null {
  return utterances.find((u) => t >= u.start && t < u.end)?.speaker ?? null;
}

/**
 * Faces with the speaker diarization gives at their time. With two faces and
 * one voice, the speaker goes to no face in particular: the reframe falls
 * back to fit framing rather than guess.
 */
export function withSpeakers(faces: readonly FaceBox[], utterances: readonly { start: number; end: number; speaker: number }[]): FaceBox[] {
  const byTime = new Map<number, FaceBox[]>();
  for (const f of faces) byTime.set(f.t, [...(byTime.get(f.t) ?? []), f]);
  return [...byTime.values()].flatMap((group) => group.map((f) => ({ ...f, speaker: group.length === 1 ? speakerAt(utterances, f.t) : null })));
}
