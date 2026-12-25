/**
 * R2 read proxy. The R2 custom domain only serves legacy root keys, so the
 * app streams its own assets from the bucket through GET /storage/*.
 * Objects under multiplayer/ are immutable; cache hard.
 */

import { GetObjectCommand, HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { Express, Request, Response } from "express";
import { pipeline, type Readable } from "stream";

let _client: S3Client | null = null;

function getClient(): S3Client {
  if (!_client) {
    _client = new S3Client({
      region: process.env.AWS_REGION ?? "auto",
      endpoint: process.env.AWS_ENDPOINT_URL,
      // a bucket that takes a request and never answers is given up on (this counts to its first word, so a slow reader is never cut off)
      requestHandler: { connectionTimeout: 5_000, requestTimeout: 30_000, throwOnRequestTimeout: true },
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "",
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
      },
    });
  }
  return _client;
}

/**
 * The bucket key a /storage/ path asks for, or null when it is not one this
 * site serves: outside multiplayer/, a traversal, or a malformed escape like
 * %zz (decoding that throws, and a throw in an async handler would take the
 * whole server down).
 */
export function storageKey(raw: string): string | null {
  let key: string;
  try {
    key = decodeURIComponent(raw);
  } catch {
    return null;
  }
  return key.startsWith("multiplayer/") && !key.includes("..") ? key : null;
}

/** For tests: stand in for the bucket's client. */
export function setStorageClientForTests(client: Pick<S3Client, "send"> | null) {
  _client = client as S3Client | null;
  sniffed.clear();
}

/**
 * The true type of a picture, from its first bytes, or null when they are not a
 * picture this site holds. Four legacy files are WebP under .jpg and .png names
 * and were stored with the type of their name; a program that trusts the type
 * (a download, some mail clients) could not open them.
 */
export function sniffImageType(b: Uint8Array): string | null {
  const is = (at: number, s: string) => s.split("").every((c, i) => b[at + i] === c.charCodeAt(0));
  if (b.length >= 12 && is(0, "RIFF") && is(8, "WEBP")) return "image/webp";
  if (b.length >= 8 && b[0] === 0x89 && is(1, "PNG")) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 6 && (is(0, "GIF87a") || is(0, "GIF89a"))) return "image/gif";
  return null;
}

/** One range, "bytes=a-b", "bytes=a-" or "bytes=-n": the only kind a PDF viewer or a media element asks for. Anything else is ignored (the whole file answers). */
export function singleRange(header: string | undefined): string | null {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  return m && (m[1] || m[2]) ? header! : null;
}

/** Our PDFs were stored under random letters: this is what each one is called once someone saves it. */
export const PDF_NAMES: Record<string, string> = {
  RkIIOGRbRQxLbRuC: "our-neighbourgood-blueprint-2017",
  iKjnhQwWfucduwbb: "hypha-handbook-v0.3",
  tJDipmbuNVGCXHdm: "operation-life-hack",
  KGuZbIegxKFTRAhi: "terrain-model-diet-lauren-whiteman",
};

/**
 * The first files of the two books and the guide: older drafts, one with two chapters missing. The addresses live on in
 * links people saved and shared, so each leads to the file that is laid out from the words as they are now
 * (client/public/downloads, scripts/make-pdfs.mjs).
 */
export const MOVED_PDFS: Record<string, string> = {
  SYbsbMzlBalxPPVw: "/downloads/a-day-in-the-life-of-a-regen-neighborgood.pdf",
  QFfHxSeZHaGRfLsE: "/downloads/a-day-in-the-life-illustrated.pdf",
  ahfdIElWoYHzPtyh: "/downloads/lead-with-heart.pdf",
};

/** what a table says of a file, and nothing for a name it doesn't hold ("constructor" is a word too) */
const of = (table: Record<string, string>, id: string) => (Object.hasOwn(table, id) ? table[id] : undefined);

const sniffed = new Map<string, string | null>();

/**
 * A picture's type as its first bytes say it is. Costs one 16-byte read from the bucket the
 * first time a process serves a given picture (the answer, even "not a picture I know", is kept
 * in `sniffed` for the life of the process), and nothing after that.
 */
async function pictureType(bucket: string, key: string, declared: string): Promise<string> {
  if (!declared.startsWith("image/")) return declared;
  if (!sniffed.has(key)) {
    try {
      const head = await getClient().send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: "bytes=0-15" }));
      const bytes = await (head.Body as { transformToByteArray(): Promise<Uint8Array> }).transformToByteArray();
      sniffed.set(key, sniffImageType(bytes));
    } catch {
      return declared; // not remembered: try again next time
    }
  }
  return sniffed.get(key) ?? declared;
}

export function registerStorageRoutes(app: Express) {
  app.get(/^\/storage\/(.+)$/, async (req: Request, res: Response) => {
    const key = storageKey(req.params[0] ?? "");

    // Only serve this site's own prefix, and never traversal keys.
    if (!key) {
      res.status(404).send("Not found");
      return;
    }

    const pdfId = key.match(/([^/]+)\.pdf$/)?.[1] ?? "";
    const moved = of(MOVED_PDFS, pdfId);
    if (moved) {
      // remembered for a day and no longer, so the address can move again
      res.set("Cache-Control", "public, max-age=86400").redirect(301, moved);
      return;
    }

    const bucket = process.env.AWS_BUCKET_NAME;
    if (!bucket) {
      res.status(503).send("Storage not configured");
      return;
    }

    try {
      const range = singleRange(req.headers.range);
      const object = await getClient().send(
        new GetObjectCommand({ Bucket: bucket, Key: key, ...(range ? { Range: range } : {}) })
      );
      res.setHeader(
        "Content-Type",
        await pictureType(bucket, key, object.ContentType ?? "application/octet-stream")
      );
      const pdf = of(PDF_NAMES, pdfId);
      if (pdf) res.setHeader("Content-Disposition", `inline; filename="${pdf}.pdf"`);
      // files are stored whole and never change: say they can be fetched in parts
      res.setHeader("Accept-Ranges", "bytes");
      if (range && object.ContentRange) {
        res.status(206);
        res.setHeader("Content-Range", object.ContentRange);
      }
      if (object.ContentLength !== undefined) {
        res.setHeader("Content-Length", String(object.ContentLength));
      }
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      // pipeline closes the bucket's stream when the visitor leaves half way (a plain pipe kept it open, and fifty of
      // those used up every connection to the bucket), and ends the answer when the bucket's side fails
      // (a visitor who left before the file came: newer versions of Node leave the bucket's side open then, so close it here)
      if (res.destroyed) return void (object.Body as Readable).destroy();
      pipeline(object.Body as Readable, res, () => {});
    } catch (error: unknown) {
      const name = (error as { name?: string })?.name;
      if (name === "NoSuchKey") {
        res.status(404).send("Not found");
        return;
      }
      if (name === "InvalidRange") {
        // asked for bytes the file does not have: say how long the file is, as a range reply must
        try {
          const head = await getClient().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
          if (head.ContentLength !== undefined) res.setHeader("Content-Range", `bytes */${head.ContentLength}`);
        } catch {
          /* the length is a courtesy: the 416 stands without it */
        }
        res.status(416).send("Range not satisfiable");
        return;
      }
      console.error("[Storage] Failed to stream object:", key, error);
      res.status(502).send("Storage error");
    }
  });
}
