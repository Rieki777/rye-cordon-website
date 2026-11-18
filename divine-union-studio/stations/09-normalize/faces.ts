// Faces (WP 1.3, analyze; spike S5): YuNet (face_detection_yunet_2023mar,
// MIT, opencv_zoo) through onnxruntime-node on the CPU, at 5 fps on the
// proxy. Exposure aims at the faces' luma; 1.5's reframe follows the face
// diarization says is talking. When the model or the runtime is missing,
// NoFaceDetector keeps the fallback: exposure on the center region, and the
// reframe takes the speaker's side from diarization with a center crop.
import { existsSync } from "node:fs";

/** A face in one frame, in 0-1 of the frame; its mean luma (0-1); the speaker diarization says is talking then. */
export type FaceBox = { t: number; x: number; y: number; w: number; h: number; score: number; luma: number; speaker: number | null };

export interface FaceDetector {
  /** "none", or the model's name. */
  readonly name: string;
  /** The frame size it wants, as bgr24. */
  readonly frame: { width: number; height: number };
  /** Faces in one bgr24 frame of `frame` size. */
  detect(bgr: Buffer, t: number): Promise<FaceBox[]>;
}

export class NoFaceDetector implements FaceDetector {
  readonly name = "none";
  readonly frame = { width: 640, height: 360 };
  async detect(): Promise<FaceBox[]> {
    return [];
  }
}

export const YUNET_SIZE = 640;
export const YUNET_MODEL = "face_detection_yunet_2023mar.onnx";
/** Where the image keeps the model (Dockerfile), unless FACE_MODEL_PATH says otherwise. */
export const DEFAULT_FACE_MODEL = `/opt/models/${YUNET_MODEL}`;

/** What the detector needs from onnxruntime: one run of named tensors. Tests pass a fake. */
export type OrtLike = {
  run(feeds: Record<string, { data: Float32Array; dims: number[] }>): Promise<Record<string, { data: Float32Array | ArrayLike<number> }>>;
};

type Raw = { x1: number; y1: number; x2: number; y2: number; score: number };

/**
 * YuNet's outputs to boxes in input pixels, as OpenCV's FaceDetectorYN
 * decodes them: per stride 8, 16 and 32, one anchor per grid cell; score is
 * sqrt(cls * obj); the box center is (col + dx, row + dy) * stride, the size
 * exp(dw, dh) * stride.
 */
export function decodeYunet(out: Record<string, { data: ArrayLike<number> }>, size = YUNET_SIZE, minScore = 0.6): Raw[] {
  const boxes: Raw[] = [];
  for (const stride of [8, 16, 32]) {
    const cls = out[`cls_${stride}`]?.data;
    const obj = out[`obj_${stride}`]?.data;
    const bbox = out[`bbox_${stride}`]?.data;
    if (!cls || !obj || !bbox) continue;
    const cols = size / stride;
    for (let i = 0; i < cls.length; i++) {
      const c = Math.min(1, Math.max(0, cls[i] as number));
      const o = Math.min(1, Math.max(0, obj[i] as number));
      const score = Math.sqrt(c * o);
      if (score < minScore) continue;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = (col + (bbox[i * 4] as number)) * stride;
      const cy = (row + (bbox[i * 4 + 1] as number)) * stride;
      const w = Math.exp(bbox[i * 4 + 2] as number) * stride;
      const h = Math.exp(bbox[i * 4 + 3] as number) * stride;
      boxes.push({ x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2, score });
    }
  }
  return nms(boxes, 0.3);
}

function iou(a: Raw, b: Raw): number {
  const ix = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
  const iy = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  const inter = ix * iy;
  const union = (a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - inter;
  return union > 0 ? inter / union : 0;
}

export function nms(boxes: readonly Raw[], threshold: number): Raw[] {
  const kept: Raw[] = [];
  for (const b of [...boxes].sort((x, y) => y.score - x.score)) if (kept.every((k) => iou(k, b) <= threshold)) kept.push(b);
  return kept;
}

/** A bgr24 frame (w x h, w the long side scaled to 640) to YuNet's 1x3x640x640 input: BGR planes, 0-255, padded with 0. */
export function yunetTensor(bgr: Buffer, w: number, h: number): Float32Array {
  const S = YUNET_SIZE;
  const t = new Float32Array(3 * S * S);
  for (let y = 0; y < Math.min(h, S); y++) {
    for (let x = 0; x < Math.min(w, S); x++) {
      const k = (y * w + x) * 3;
      t[y * S + x] = bgr[k] as number;
      t[S * S + y * S + x] = bgr[k + 1] as number;
      t[2 * S * S + y * S + x] = bgr[k + 2] as number;
    }
  }
  return t;
}

/** Mean BT.709 luma (0-1) of a bgr24 frame inside a box in pixels. */
export function boxLuma(bgr: Buffer, w: number, h: number, b: { x1: number; y1: number; x2: number; y2: number }): number {
  let s = 0;
  let n = 0;
  for (let y = Math.max(0, Math.floor(b.y1)); y < Math.min(h, Math.ceil(b.y2)); y++) {
    for (let x = Math.max(0, Math.floor(b.x1)); x < Math.min(w, Math.ceil(b.x2)); x++) {
      const k = (y * w + x) * 3;
      s += 0.0722 * (bgr[k] as number) + 0.7152 * (bgr[k + 1] as number) + 0.2126 * (bgr[k + 2] as number);
      n++;
    }
  }
  return n ? Math.round((s / n / 255) * 1e4) / 1e4 : 0;
}

export class YunetDetector implements FaceDetector {
  readonly name = "yunet-2023mar";
  readonly frame: { width: number; height: number };
  private readonly session: OrtLike;
  private readonly minScore: number;

  /** frame: the proxy's shape with its long side at 640 (640x360 for 16:9, 360x640 for 9:16). */
  constructor(session: OrtLike, frame: { width: number; height: number }, minScore = 0.6) {
    this.session = session;
    this.frame = frame;
    this.minScore = minScore;
  }

  async detect(bgr: Buffer, t: number): Promise<FaceBox[]> {
    const { width: w, height: h } = this.frame;
    const out = await this.session.run({ input: { data: yunetTensor(bgr, w, h), dims: [1, 3, YUNET_SIZE, YUNET_SIZE] } });
    const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
    return decodeYunet(out, YUNET_SIZE, this.minScore)
      .map((b) => ({ x1: Math.max(0, b.x1), y1: Math.max(0, b.y1), x2: Math.min(w, b.x2), y2: Math.min(h, b.y2), score: b.score }))
      .filter((b) => b.x2 > b.x1 && b.y2 > b.y1)
      .map((b) => ({ t, x: r4(b.x1 / w), y: r4(b.y1 / h), w: r4((b.x2 - b.x1) / w), h: r4((b.y2 - b.y1) / h), score: r4(b.score), luma: boxLuma(bgr, w, h, b), speaker: null }));
  }
}

/** The frame a detector wants for a proxy of this shape: long side 640. */
export function detectorFrame(width: number, height: number): { width: number; height: number } {
  const s = YUNET_SIZE / Math.max(width, height);
  const even = (x: number) => Math.max(2, 2 * Math.round((x * s) / 2));
  return { width: even(width), height: even(height) };
}

/**
 * YuNet when onnxruntime-node and the model are there; else the fallback,
 * with the reason. Loaded lazily, so a process that never analyzes never
 * loads the runtime.
 */
export async function loadFaceDetector(proxy: { width: number; height: number }, modelPath = process.env.FACE_MODEL_PATH?.trim() || DEFAULT_FACE_MODEL): Promise<{ detector: FaceDetector; why: string | null }> {
  if (!existsSync(modelPath)) return { detector: new NoFaceDetector(), why: `no face model at ${modelPath}` };
  try {
    const ort = (await import("onnxruntime-node")) as unknown as {
      InferenceSession: { create(path: string, opts?: Record<string, unknown>): Promise<{ run(f: Record<string, unknown>): Promise<Record<string, { data: Float32Array }>> }> };
      Tensor: new (type: string, data: Float32Array, dims: number[]) => unknown;
    };
    const s = await ort.InferenceSession.create(modelPath, { intraOpNumThreads: 2, interOpNumThreads: 1 });
    const session: OrtLike = {
      run: (feeds) => s.run(Object.fromEntries(Object.entries(feeds).map(([k, v]) => [k, new ort.Tensor("float32", v.data, v.dims)]))),
    };
    return { detector: new YunetDetector(session, detectorFrame(proxy.width, proxy.height)), why: null };
  } catch (err) {
    return { detector: new NoFaceDetector(), why: `onnxruntime-node won't load: ${err instanceof Error ? err.message : String(err)}` };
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
