// A local file server with HTTP Range support, as R2 serves a presigned GET,
// that counts the bytes it sends. Spike S2's check that ffmpeg seeks inside
// a link instead of reading the whole file.
import { createReadStream, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import path from "node:path";

export type RangeServer = { url(file: string): string; bytesSent(): number; reset(): void; close(): Promise<void> };

export async function rangeServer(dir: string): Promise<RangeServer> {
  let sent = 0;
  const server: Server = createServer((req, res) => {
    const name = decodeURIComponent((req.url ?? "/").split("?")[0]!.slice(1));
    const file = path.join(dir, name);
    let size: number;
    try {
      size = statSync(file).size;
    } catch {
      res.writeHead(404).end();
      return;
    }
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
    const start = m ? Number(m[1]) : 0;
    const end = m && m[2] ? Number(m[2]) : size - 1;
    const headers = { "accept-ranges": "bytes", "content-type": "video/mp4", "content-length": String(end - start + 1) };
    if (req.method === "HEAD") {
      res.writeHead(200, headers).end();
      return;
    }
    res.writeHead(m ? 206 : 200, m ? { ...headers, "content-range": `bytes ${start}-${end}/${size}` } : headers);
    const stream = createReadStream(file, { start, end });
    stream.on("data", (d) => (sent += (d as Buffer).length));
    stream.pipe(res);
    res.on("close", () => stream.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  return {
    url: (file) => `http://127.0.0.1:${port}/${encodeURIComponent(path.basename(file))}?X-Amz-Signature=test`,
    bytesSent: () => sent,
    reset: () => (sent = 0),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
