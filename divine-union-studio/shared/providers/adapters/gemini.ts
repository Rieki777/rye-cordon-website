// The Gemini API (generativelanguage.googleapis.com/v1beta). The key goes in
// the x-goog-api-key header, never in a URL, so it can't land in a log.
// - Images: models/{model}:generateContent with responseModalities IMAGE;
//   images come back inline as base64.
// - Embeddings: models/{model}:batchEmbedContents.
// - Omni video (aistudio.google.com/docs/omni): POST /interactions, which
//   answers when the video is made. With delivery "uri" the video is a file
//   we poll (GET /files/{id}) until ACTIVE, then download with the header.
//   Extend and edit send the earlier video inline.
import type { Adapter, AdapterRequest, Done, Failed, Output, Running } from "../adapter.ts";
import { ProviderFailed, ProviderRefused } from "../errors.ts";
import { fetchInput, safeFetch, type DownloadPolicy, type Resolver } from "../download.ts";
import { ProviderHttp } from "../http.ts";
import type { Op } from "../types.ts";

export const GEMINI_API = "https://generativelanguage.googleapis.com/v1beta";

/** Where Gemini serves files: its own API (with the key) and the storage its downloads redirect to (without). */
export const GEMINI_FILE_HOSTS = ["generativelanguage.googleapis.com", "storage.googleapis.com"];

type Part = { text?: string; inlineData?: { mimeType: string; data: string }; inline_data?: { mime_type: string; data: string } };
type GenerateResponse = {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};
type Interaction = {
  id?: string;
  status?: string;
  steps?: { type?: string; content?: { type?: string; mime_type?: string; data?: string; uri?: string }[] }[];
  error?: { message?: string };
};
type FileInfo = { name?: string; state?: "PROCESSING" | "ACTIVE" | "FAILED"; mimeType?: string; error?: { message?: string } };

const OMNI_TASK: Partial<Record<Op, string>> = {
  "video.generate": "text_to_video",
  "video.imageToVideo": "image_to_video",
  "video.transform": "edit",
  "video.extend": "extend",
};

/** "files/abc", ".../v1beta/files/abc", ".../files/abc:download?alt=media" all name file abc. */
export function fileIdOf(uri: string): string | null {
  return /files\/([^/:?]+)/.exec(uri)?.[1] ?? null;
}

export class GeminiAdapter implements Adapter {
  readonly provider = "gemini" as const;
  private readonly http: ProviderHttp;
  private readonly key: string;
  private readonly fetchImpl: typeof fetch;
  private readonly resolve: Resolver | undefined;
  private readonly files: DownloadPolicy;

  constructor(opts: { key: string; fetchImpl?: typeof fetch; resolve?: Resolver }) {
    this.key = opts.key;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.resolve = opts.resolve;
    this.files = {
      hosts: GEMINI_FILE_HOSTS,
      headersFor: (u) => (u.hostname === "generativelanguage.googleapis.com" ? this.headers(false) : undefined),
    };
    this.http = new ProviderHttp("gemini", this.fetchImpl, [opts.key]);
  }

  private headers(json = true): Record<string, string> {
    return json ? { "x-goog-api-key": this.key, "Content-Type": "application/json" } : { "x-goog-api-key": this.key };
  }

  /** An input link's bytes as base64, for parts sent inline. A failure here is refused: nothing reached Gemini. */
  private async inline(url: string, signal: AbortSignal): Promise<{ mime: string; data: string }> {
    const { data, contentType } = await fetchInput(this.fetchImpl, url, signal, { resolve: this.resolve, provider: "gemini" });
    return { mime: contentType, data: data.toString("base64") };
  }

  async submit(req: AdapterRequest, signal: AbortSignal): Promise<Done | Running> {
    if (req.op === "image.generate" || req.op === "image.withRefs") return this.image(req, signal);
    if (req.op === "embed.text") return this.embed(req, signal);
    if (OMNI_TASK[req.op]) return this.video(req, signal);
    throw new ProviderRefused("gemini", `Gemini can't do ${req.op}`);
  }

  private async image(req: AdapterRequest, signal: AbortSignal): Promise<Done> {
    const parts: Part[] = [{ text: req.input.prompt ?? "" }];
    for (const url of req.input.refs ?? []) {
      const { mime, data } = await this.inline(url, signal);
      parts.push({ inline_data: { mime_type: mime, data } });
    }
    const imageConfig = req.input.aspectRatio ? { aspectRatio: req.input.aspectRatio } : undefined;
    const { body } = await this.http.json<GenerateResponse>(
      `${GEMINI_API}/models/${encodeURIComponent(req.model)}:generateContent`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseModalities: ["IMAGE"], ...(imageConfig ? { imageConfig } : {}), ...req.params },
        }),
      },
      signal,
      `Gemini ${req.model}`,
    );
    if (body.promptFeedback?.blockReason) throw new ProviderRefused("gemini", `Gemini blocked the prompt: ${body.promptFeedback.blockReason}`);
    const outputs: Output[] = [];
    for (const part of body.candidates?.flatMap((c) => c.content?.parts ?? []) ?? []) {
      const inline = part.inlineData ?? (part.inline_data ? { mimeType: part.inline_data.mime_type, data: part.inline_data.data } : null);
      if (inline?.data) outputs.push({ data: Buffer.from(inline.data, "base64"), contentType: inline.mimeType });
    }
    if (outputs.length === 0) {
      const reason = body.candidates?.[0]?.finishReason ?? "no image in the answer";
      throw new ProviderFailed("gemini", `Gemini made no image (${reason})`);
    }
    return { state: "done", providerJobId: null, outputs, units: req.pricePer === "image" ? outputs.length : undefined };
  }

  private async embed(req: AdapterRequest, signal: AbortSignal): Promise<Done> {
    const texts = req.input.texts ?? [];
    const { body } = await this.http.json<{ embeddings?: { values: number[] }[] }>(
      `${GEMINI_API}/models/${encodeURIComponent(req.model)}:batchEmbedContents`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({ requests: texts.map((text) => ({ model: `models/${req.model}`, content: { parts: [{ text }] }, ...req.params })) }),
      },
      signal,
      `Gemini ${req.model}`,
    );
    const vectors = (body.embeddings ?? []).map((e) => e.values);
    if (vectors.length !== texts.length) throw new ProviderFailed("gemini", `Gemini returned ${vectors.length} embeddings for ${texts.length} texts`);
    return { state: "done", providerJobId: null, outputs: [], data: vectors };
  }

  private async video(req: AdapterRequest, signal: AbortSignal): Promise<Done | Running> {
    const { prompt = "", image, video, durationSec, aspectRatio } = req.input;
    const media: Record<string, string>[] = [];
    for (const [type, url] of [["image", image], ["video", video]] as const) {
      if (!url) continue;
      const { mime, data } = await this.inline(url, signal);
      media.push({ type, data, mime_type: mime });
    }
    const { resolution, ...rest } = req.params;
    const body = {
      model: req.model,
      input: media.length ? [...media, { type: "text", text: prompt }] : prompt,
      response_format: {
        type: "video",
        delivery: "uri",
        ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
        ...(resolution ? { resolution } : {}),
        ...(durationSec ? { duration: `${Math.round(durationSec)}s` } : {}),
      },
      generation_config: { video_config: { task: OMNI_TASK[req.op] } },
      store: false,
      stream: false,
      background: false,
      ...rest,
    };
    const { body: it } = await this.http.json<Interaction>(
      `${GEMINI_API}/interactions`,
      { method: "POST", headers: this.headers(), body: JSON.stringify(body) },
      signal,
      `Gemini ${req.model}`,
    );
    if (it.status === "failed") throw new ProviderFailed("gemini", this.http.scrub(`Gemini Omni failed: ${it.error?.message ?? "no reason given"}`));
    const out = it.steps?.filter((s) => s.type === "model_output").flatMap((s) => s.content ?? []).find((c) => c.type === "video");
    if (!out) throw new ProviderFailed("gemini", "Gemini Omni answered with no video");
    const id = it.id ?? null;
    if (out.data) return { state: "done", providerJobId: id, outputs: [{ data: Buffer.from(out.data, "base64"), contentType: out.mime_type ?? "video/mp4" }] };
    const file = out.uri ? fileIdOf(out.uri) : null;
    if (!file) throw new ProviderFailed("gemini", "Gemini Omni answered with a video link we can't read");
    return { state: "running", providerJobId: id ?? `files/${file}`, handle: { file, interaction: id, mime: out.mime_type ?? "video/mp4" } };
  }

  async poll(handle: Record<string, unknown>, signal: AbortSignal): Promise<Done | Running | Failed> {
    const file = String(handle.file ?? "");
    if (!file) throw new ProviderFailed("gemini", "Gemini: nothing to poll");
    const { body } = await this.http.json<FileInfo>(`${GEMINI_API}/files/${encodeURIComponent(file)}`, { headers: this.headers(false) }, signal, "Gemini file");
    const jobId = typeof handle.interaction === "string" ? handle.interaction : `files/${file}`;
    if (body.state === "FAILED") return { state: "failed", message: this.http.scrub(body.error?.message ?? "the video file failed") };
    if (body.state !== "ACTIVE") return { state: "running", providerJobId: jobId, handle };
    return {
      state: "done",
      providerJobId: jobId,
      outputs: [{ url: `${GEMINI_API}/files/${encodeURIComponent(file)}:download?alt=media`, contentType: String(handle.mime ?? body.mimeType ?? "video/mp4") }],
    };
  }

  async cancel(): Promise<void> {
    // A synchronous interaction has nothing left to cancel once it answered.
  }

  async download(url: string, signal: AbortSignal): Promise<Response> {
    return safeFetch(this.fetchImpl, url, this.files, signal, { resolve: this.resolve, provider: "gemini" });
  }

  async check(signal: AbortSignal): Promise<void> {
    await this.http.json(`${GEMINI_API}/models?pageSize=1`, { headers: this.headers(false) }, signal, "Gemini");
  }
}
