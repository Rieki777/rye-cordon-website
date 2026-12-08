// The drop page's uploads (M1 1.1), on Uppy 6 and @uppy/aws-s3.
//
// Each picked file is fingerprinted and registered with the server first,
// which answers: reused (already in the Studio, nothing to send), safe, or
// uploading with its multipart's uploadId, key and finished parts. The Uppy
// file then carries that { uploadId, key } as its s3Multipart, which puts Uppy
// on its resume path: it asks for the finished parts and sends only the rest.
// Uppy's signRequest hook maps each S3 call: UploadPart to a presigned R2 URL
// (the only request that goes to R2), ListParts, Complete and Abort to the
// server's S3-shaped routes. Three files at a time; parts in order.
import AwsS3 from "@uppy/aws-s3";
import Uppy from "@uppy/core";
import { ApiError, api, csrfHeaders, type Ticket } from "../lib/api.ts";
import { fingerprint } from "../lib/fingerprint.ts";

export type ItemStatus = "hashing" | "uploading" | "paused" | "safe" | "reused" | "failed";

export type Item = {
  id: string;
  name: string;
  size: number;
  status: ItemStatus;
  /** 0 to 1. */
  progress: number;
  /** An object URL for the thumbnail. */
  thumb: string | null;
  /** The server's file id once registered. */
  fileId: string | null;
  /** Picked up where an earlier upload stopped. */
  resumed: boolean;
  error: string | null;
};

/** One S3 call Uppy wants signed (its PresignableRequest). */
type SignRequest = { method: string; key: string; uploadId?: string; partNumber?: number };

/** Codes the server refuses with that a retry can fix: it reset the upload or left the bad parts out. */
const RETRYABLE = new Set(["short_part", "size_mismatch", "upload_gone", "parts_mismatch", "missing_parts"]);
/** Codes after which the server has started the file over at a new key: the page registers it again first. */
const RESTARTS = new Set(["size_mismatch", "upload_gone"]);
const MAX_AUTO_RETRIES = 8;
const RETRY_MS = 4000;

let nextId = 1;

export class Uploads {
  private items: Item[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly uppy: Uppy;
  /** R2 key -> server file id, so signRequest knows which file a request is for. */
  private readonly fileOfKey = new Map<string, string>();
  /** Uppy file id -> our item id. */
  private readonly itemOfUppy = new Map<string, string>();
  private readonly retries = new Map<string, number>();
  /** Uppy files whose next try must register again first (RESTARTS). */
  private readonly restartNext = new Set<string>();
  /** Our item id -> the picked file, for a retry before Uppy had it. */
  private readonly files = new Map<string, File>();
  private partSize = 64 * 1024 * 1024;
  private readonly orderId: () => Promise<string>;
  private readonly onSafe: () => void;

  constructor(hooks: { orderId: () => Promise<string>; onSafe: () => void }) {
    this.orderId = hooks.orderId;
    this.onSafe = hooks.onSafe;
    this.uppy = new Uppy({ id: "drop", autoProceed: false });
    this.uppy.use(AwsS3, {
      shouldUseMultipart: true,
      limit: 3,
      getChunkSize: () => this.partSize,
      signRequest: (req) => this.sign(req),
    });
    this.uppy.on("upload-progress", (file, progress) => {
      if (!file || !progress.bytesTotal) return;
      this.retries.delete(file.id);
      this.patchUppy(file.id, { status: "uploading", progress: (progress.bytesUploaded ?? 0) / progress.bytesTotal, error: null });
    });
    this.uppy.on("upload-success", (file) => {
      if (!file) return;
      this.patchUppy(file.id, { status: "safe", progress: 1, error: null });
      this.onSafe();
    });
    this.uppy.on("upload-error", (file, err) => {
      if (!file) return;
      this.failed(file.id, err);
    });
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") this.resume();
      });
      window.addEventListener("online", () => this.resume());
    }
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  snapshot = (): Item[] => this.items;

  /** Anything still on its way. */
  get busy(): boolean {
    return this.items.some((i) => i.status === "hashing" || i.status === "uploading" || i.status === "paused");
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  private patch(id: string, change: Partial<Item>): void {
    this.items = this.items.map((i) => (i.id === id ? { ...i, ...change } : i));
    this.emit();
  }

  private patchUppy(uppyId: string, change: Partial<Item>): void {
    const id = this.itemOfUppy.get(uppyId);
    if (id) this.patch(id, change);
  }

  /** Every paused file goes again: the screen came back on, or the network did. */
  resume(): void {
    for (const [uppyId, id] of this.itemOfUppy) {
      const item = this.items.find((i) => i.id === id);
      if (item?.status === "paused") this.retryOne(uppyId);
    }
  }

  private retryOne(uppyId: string): void {
    this.patchUppy(uppyId, { status: "uploading", error: null });
    void (this.restartNext.delete(uppyId) ? this.reregister(uppyId) : Promise.resolve())
      .then(() => this.uppy.retryUpload(uppyId))
      .catch((err: unknown) => this.failed(uppyId, err));
  }

  /**
   * The server started this file over (R2 lost the upload, or it arrived
   * the wrong size): register it again, a POST, which gives the fresh
   * uploadId and key; Uppy's next try resumes from those.
   */
  private async reregister(uppyId: string): Promise<void> {
    const id = this.itemOfUppy.get(uppyId);
    const file = id ? this.files.get(id) : undefined;
    if (!file) throw new Error("The file is gone; pick it again");
    const ticket = await api<Ticket>(`/api/orders/${await this.orderId()}/files`, {
      method: "POST",
      body: { name: file.name, size: file.size, type: file.type, lastModified: file.lastModified, fingerprint: await fingerprint(file) },
    });
    if (ticket.status !== "uploading" || ticket.role !== "source") throw new Error("The server has this file another way now; pick it again");
    this.fileOfKey.set(ticket.key, ticket.fileId);
    this.uppy.setFileState(uppyId, { s3Multipart: { uploadId: ticket.uploadId, key: ticket.key } });
  }

  private failed(uppyId: string, err: unknown): void {
    const code = (err as { serviceCode?: string } | null)?.serviceCode ?? "";
    const message = err instanceof Error ? err.message : String(err);
    const n = (this.retries.get(uppyId) ?? 0) + 1;
    this.retries.set(uppyId, n);
    const fixable = RETRYABLE.has(code) || !code;
    if (RESTARTS.has(code)) this.restartNext.add(uppyId);
    if (!fixable || n > MAX_AUTO_RETRIES) {
      this.patchUppy(uppyId, { status: "failed", error: message });
      return;
    }
    // A lock, a dropped network, or a part the server wants again: try again soon, or when the screen is back.
    this.patchUppy(uppyId, { status: "paused", error: message });
    setTimeout(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") this.retryOne(uppyId);
    }, RETRY_MS * n);
  }

  /** Uppy's S3 calls: parts to R2, everything else to the server. */
  private async sign(req: SignRequest): Promise<{ url: string; headers?: Record<string, string> }> {
    const fileId = this.fileOfKey.get(req.key);
    if (!fileId) throw new Error(`No file for ${req.key}`);
    if (req.method === "PUT" && "partNumber" in req) {
      const { urls } = await api<{ urls: { n: number; url: string }[] }>(`/api/files/${fileId}/parts`, { method: "POST", body: { parts: [req.partNumber] } });
      const url = urls[0]?.url;
      if (!url) throw new Error(`No URL for part ${req.partNumber}`);
      return { url };
    }
    if (req.method === "GET") return { url: `/api/files/${fileId}/s3/parts` };
    if (req.method === "POST" && "uploadId" in req) return { url: `/api/files/${fileId}/s3/complete`, headers: csrfHeaders() };
    if (req.method === "DELETE" && "uploadId" in req) return { url: `/api/files/${fileId}/s3/abort`, headers: csrfHeaders() };
    throw new Error(`Unexpected upload step ${req.method}`);
  }

  /** Picked files: each starts at once. */
  async add(files: readonly File[]): Promise<void> {
    const fresh = files.map((file) => ({
      file,
      item: {
        id: `i${nextId++}`,
        name: file.name,
        size: file.size,
        status: "hashing" as const,
        progress: 0,
        thumb: URL.createObjectURL(file),
        fileId: null,
        resumed: false,
        error: null,
      } satisfies Item,
    }));
    this.items = [...this.items, ...fresh.map((f) => f.item)];
    for (const { file, item } of fresh) this.files.set(item.id, file);
    this.emit();
    const orderId = await this.orderId();
    for (const { file, item } of fresh) {
      void this.start(orderId, file, item.id).catch((err: unknown) => {
        this.patch(item.id, { status: "failed", error: err instanceof Error ? err.message : String(err) });
      });
    }
  }

  private async start(orderId: string, file: File, id: string): Promise<void> {
    const print = await fingerprint(file);
    const ticket = await api<Ticket>(`/api/orders/${orderId}/files`, {
      method: "POST",
      body: { name: file.name, size: file.size, type: file.type, lastModified: file.lastModified, fingerprint: print },
    });
    if (ticket.status !== "uploading") {
      return this.patch(id, { status: ticket.status === "reused" ? "reused" : "safe", progress: 1, fileId: ticket.fileId });
    }
    if (ticket.role !== "source") throw new Error("The server took this as a brief");
    if (this.items.some((i) => i.fileId === ticket.fileId && i.id !== id && i.status !== "failed")) {
      // The same clip picked twice: one upload is enough.
      this.items = this.items.filter((i) => i.id !== id);
      return this.emit();
    }
    this.partSize = ticket.partSize;
    const done = ticket.parts.reduce((n, p) => n + p.size, 0);
    this.patch(id, { status: "uploading", fileId: ticket.fileId, resumed: ticket.parts.length > 0, progress: done / file.size });
    this.fileOfKey.set(ticket.key, ticket.fileId);
    const uppyId = this.uppy.addFile({ name: file.name, type: file.type || "video/quicktime", data: file, source: "drop", meta: { fileId: ticket.fileId } });
    this.itemOfUppy.set(uppyId, id);
    this.uppy.setFileState(uppyId, { s3Multipart: { uploadId: ticket.uploadId, key: ticket.key } });
    void this.uppy.upload().catch((err: unknown) => this.failed(uppyId, err));
  }

  /** Tries a failed file again. */
  async retry(id: string): Promise<void> {
    const uppyId = [...this.itemOfUppy].find(([, v]) => v === id)?.[0];
    this.retries.delete(uppyId ?? "");
    if (uppyId) return this.retryOne(uppyId);
    const file = this.files.get(id);
    if (!file) return;
    this.patch(id, { status: "hashing", error: null });
    await this.start(await this.orderId(), file, id).catch((err: unknown) => {
      this.patch(id, { status: "failed", error: err instanceof Error ? err.message : String(err) });
    });
  }

  /** Drops a file from the order: its upload stops and the server aborts it. */
  async remove(id: string): Promise<void> {
    const item = this.items.find((i) => i.id === id);
    if (!item) return;
    const uppyId = [...this.itemOfUppy].find(([, v]) => v === id)?.[0];
    const uploading = uppyId !== undefined && item.status !== "safe";
    if (uppyId) {
      // Uppy calls the server's abort for an upload still running; a finished one it just forgets,
      // so picking the same file again starts clean (the server links it back if it is safe).
      this.uppy.removeFile(uppyId);
      this.itemOfUppy.delete(uppyId);
      this.restartNext.delete(uppyId);
    }
    if (!uploading && item.fileId && item.status !== "failed") {
      await api(`/api/files/${item.fileId}/abort`, { method: "POST" }).catch((err: unknown) => {
        if (!(err instanceof ApiError) || err.status !== 409) throw err;
      });
    }
    if (item.thumb) URL.revokeObjectURL(item.thumb);
    this.files.delete(id);
    this.items = this.items.filter((i) => i.id !== id);
    this.emit();
  }
}

/** The voice brief: one small file, one presigned PUT, then complete. */
export async function uploadBrief(orderId: string, blob: Blob): Promise<string> {
  const type = (blob.type || "audio/mp4").toLowerCase();
  const ext = type.includes("webm") ? "webm" : type.includes("ogg") ? "ogg" : "m4a";
  const file = new File([blob], `brief.${ext}`, { type, lastModified: Date.now() });
  const ticket = await api<Ticket>(`/api/orders/${orderId}/files`, {
    method: "POST",
    body: { name: file.name, size: file.size, type, lastModified: file.lastModified, fingerprint: await fingerprint(file), role: "brief" },
  });
  if (ticket.status !== "uploading") return ticket.fileId;
  if (ticket.role !== "brief") throw new Error("The server took the brief as a video");
  const put = await fetch(ticket.putUrl, { method: "PUT", body: file, headers: { "content-type": type } });
  if (!put.ok) throw new Error(`The voice note didn't upload (${put.status})`);
  await api(`/api/files/${ticket.fileId}/complete`, { method: "POST", body: { parts: [] } });
  return ticket.fileId;
}

/** Drops the voice brief. */
export async function removeBrief(fileId: string): Promise<void> {
  await api(`/api/files/${fileId}/abort`, { method: "POST" });
}
