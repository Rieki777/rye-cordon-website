/*
 * A stand-in for the private storage: just enough of S3 for the tests that walk
 * a message or a letter's yes from end to end. Put, get (with a range), list by
 * prefix, delete, and a bucket that refuses everything while `state.down`.
 */

import { createServer } from "http";
import type { AddressInfo } from "net";

export function fakeBucket() {
  const files = new Map<string, { body: Buffer; type: string }>();
  const state = { down: false };
  const server = createServer((req, res) => {
    const url = new URL(req.url!, "http://x");
    const key = decodeURIComponent(url.pathname.replace(/^\/box\/?/, ""));
    const parts: Buffer[] = [];
    req.on("data", (d) => parts.push(d));
    req.on("end", () => {
      if (state.down) return void res.writeHead(403).end("<Error><Code>AccessDenied</Code></Error>");
      if (req.method === "PUT") {
        files.set(key, { body: Buffer.concat(parts), type: String(req.headers["content-type"]) });
        return void res.writeHead(200).end();
      }
      if (req.method === "DELETE") return void (files.delete(key), res.writeHead(204).end());
      if (url.searchParams.get("list-type") === "2") {
        const prefix = url.searchParams.get("prefix") ?? "";
        const keys = Array.from(files.keys()).filter((k) => k.startsWith(prefix)).sort();
        return void res
          .writeHead(200, { "Content-Type": "application/xml" })
          .end(`<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>${keys.map((k) => `<Contents><Key>${k}</Key></Contents>`).join("")}</ListBucketResult>`);
      }
      const f = files.get(key);
      if (!f) return void res.writeHead(404, { "Content-Type": "application/xml" }).end("<Error><Code>NoSuchKey</Code></Error>");
      const range = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
      if (!range) return void res.writeHead(200, { "Content-Type": f.type, "Content-Length": f.body.length }).end(f.body);
      const [from, to] = [Number(range[1]), range[2] ? Number(range[2]) : f.body.length - 1];
      res.writeHead(206, { "Content-Type": f.type, "Content-Length": to - from + 1, "Content-Range": `bytes ${from}-${to}/${f.body.length}` }).end(f.body.subarray(from, to + 1));
    });
  });
  /** opens it, and gives the settings the site finds its storage by */
  const open = async () => {
    await new Promise<void>((done) => void server.listen(0, () => done()));
    return { AWS_ENDPOINT_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, AWS_REGION: "auto", AWS_ACCESS_KEY_ID: "made-up", AWS_SECRET_ACCESS_KEY: "made-up", AWS_BUCKET_NAME: "box" };
  };
  return { files, state, server, open };
}
