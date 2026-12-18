// pnpm youtube:auth <lane>: connects a lane's YouTube channel to the weekly
// numbers digest (upgrades v2 item 9), once per channel. Rye runs it on his
// own machine with YOUTUBE_OAUTH_CLIENT_ID and YOUTUBE_OAUTH_CLIENT_SECRET in
// .env (a Google Cloud "Desktop app" OAuth client).
//
// It prints Google's consent URL and waits on this machine's loopback address
// (http://127.0.0.1:8765/, or YOUTUBE_AUTH_PORT) for Google's redirect. Pick
// the lane's channel on Google's account chooser. It then trades the code for
// a refresh token, names the channel, shows only the token's last 4
// characters, and writes the full token to .youtube-token-<lane>.txt (git
// ignores it) for Rye to paste into Railway Variables.
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { laneOf, parseLaneArg } from "../shared/lanes.ts";
import { codeFromCallback, consentUrl, exchangeCode, refreshTokenVar, tokenFile, tokenReport } from "../stations/08-analytics/youtube-auth.ts";

const lane = parseLaneArg(process.argv[2] ?? "");
if (!lane) {
  console.error("Usage: pnpm youtube:auth <lane>, for example pnpm youtube:auth civics or pnpm youtube:auth du");
  process.exit(2);
}
const clientId = process.env.YOUTUBE_OAUTH_CLIENT_ID?.trim();
const clientSecret = process.env.YOUTUBE_OAUTH_CLIENT_SECRET?.trim();
if (!clientId || !clientSecret) {
  console.error("Set YOUTUBE_OAUTH_CLIENT_ID and YOUTUBE_OAUTH_CLIENT_SECRET in .env first (the Desktop app OAuth client from Google Cloud).");
  process.exit(2);
}

const port = Number(process.env.YOUTUBE_AUTH_PORT ?? 8765);
const redirectUri = `http://127.0.0.1:${port}/`;
const state = randomBytes(16).toString("hex");

const code = await new Promise<string>((resolve, reject) => {
  const server = createServer((req, res) => {
    const got = codeFromCallback(req.url ?? "/", state);
    if (!got) {
      res.writeHead(404).end();
      return;
    }
    const ok = "code" in got;
    res.writeHead(ok ? 200 : 400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(ok ? "Done. Go back to the terminal." : `Not connected: ${got.error}.`);
    server.close();
    if (ok) resolve(got.code);
    else reject(new Error(got.error));
  });
  server.on("error", reject);
  server.listen(port, "127.0.0.1", () => {
    console.log(`Connecting ${laneOf(lane).label} (${refreshTokenVar(lane)}).`);
    console.log("Open this link, sign in, and pick the lane's YouTube channel:");
    console.log(consentUrl({ clientId, redirectUri, state }));
    console.log(`Waiting for Google on ${redirectUri} ...`);
  });
});

try {
  const r = await exchangeCode({ clientId, clientSecret, code, redirectUri });
  await writeFile(tokenFile(lane), `${r.refreshToken}\n`, { mode: 0o600 });
  for (const line of tokenReport({ lane, ...r })) console.log(line);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
}
