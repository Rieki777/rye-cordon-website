/**
 * R2 read proxy. The R2 custom domain only serves legacy root keys, so the
 * app streams its own assets from the bucket through GET /storage/*.
 * Objects under multiplayer/ are immutable; cache hard.
 */

import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { Express, Request, Response } from "express";
import type { Readable } from "stream";

let _client: S3Client | null = null;

function getClient(): S3Client {
  if (!_client) {
    _client = new S3Client({
      region: process.env.AWS_REGION ?? "auto",
      endpoint: process.env.AWS_ENDPOINT_URL,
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

export function registerStorageRoutes(app: Express) {
  app.get(/^\/storage\/(.+)$/, async (req: Request, res: Response) => {
    const key = storageKey(req.params[0] ?? "");

    // Only serve this site's own prefix, and never traversal keys.
    if (!key) {
      res.status(404).send("Not found");
      return;
    }

    const bucket = process.env.AWS_BUCKET_NAME;
    if (!bucket) {
      res.status(503).send("Storage not configured");
      return;
    }

    try {
      const object = await getClient().send(
        new GetObjectCommand({ Bucket: bucket, Key: key })
      );
      res.setHeader(
        "Content-Type",
        object.ContentType ?? "application/octet-stream"
      );
      if (object.ContentLength !== undefined) {
        res.setHeader("Content-Length", String(object.ContentLength));
      }
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      (object.Body as Readable).pipe(res);
    } catch (error: unknown) {
      const name = (error as { name?: string })?.name;
      if (name === "NoSuchKey") {
        res.status(404).send("Not found");
        return;
      }
      console.error("[Storage] Failed to stream object:", key, error);
      res.status(502).send("Storage error");
    }
  });
}
