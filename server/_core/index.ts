import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { registerStorageRoutes } from "../storage";
import { registerVoiceQuestRoutes, questGate } from "../voiceQuest";
import { registerLetterListRoutes } from "../letterList";
import { registerVoiceRoutes, voicesGate } from "../voices";
import { registerTrailRoutes } from "../trail";
import { registerWeddingRoutes, type WeddingHandle } from "../wedding";
import compression from "compression";
import { registerReelRoutes } from "../reel";
import { registerFeeds } from "../feeds";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { healthAnswer, ownsItsBody, securityHeaders, TRUST_PROXY_HOPS, wwwRedirect } from "./http";

// a development server is for this computer (HOST=0.0.0.0 opens it to a phone on the same network)
const HOST = process.env.HOST || (process.env.NODE_ENV === "development" ? "127.0.0.1" : undefined);

// asked on the same address the site will listen on: Windows lets one port be taken on 127.0.0.1 and free elsewhere
function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, HOST, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  app.disable("x-powered-by");
  // The site runs behind exactly one proxy (Railway's edge). Trusting one hop
  // makes req.ip the address that proxy saw, and req.protocol its scheme; a
  // client's own X-Forwarded-For values are never believed.
  app.set("trust proxy", TRUST_PROXY_HOPS);
  app.use(wwwRedirect);
  app.use(securityHeaders);
  // gzip text responses (the JS bundle drops from about 840 KB to 270 KB)
  app.use(compression());
  // Voice quest answers arrive as base64 JSON (up to 30 MB of audio, about
  // 40 MB encoded), so that one route keeps a large limit. Everything else
  // is small forms and tRPC calls.
  app.use("/api/quest", questGate, express.json({ limit: "45mb" }));
  // Rye's character narrations: up to a minute of audio, his inbox cookie only
  app.use("/api/voices", voicesGate, express.json({ limit: "7mb" }));
  // The wedding rite (/api/w) and the commons (/api/space) read their own
  // bodies with their own limits, and answer bad JSON or a body too large in
  // their usual JSON shape. The site's parsers must not get there first.
  const json = express.json({ limit: "1mb" });
  const form = express.urlencoded({ limit: "1mb", extended: true });
  app.use((req, res, next) => (ownsItsBody(req.path) ? next() : json(req, res, next)));
  app.use((req, res, next) => (ownsItsBody(req.path) ? next() : form(req, res, next)));
  // Railway healthcheck gates deploy promotion on this responding. It
  // answers 503 while the wedding store cannot be used, so a broken store
  // never looks healthy.
  let wedding: WeddingHandle | undefined;
  app.get("/health", (_req, res) => {
    const { status, body } = healthAnswer(wedding?.health());
    res.status(status).json(body);
  });
  // R2 asset proxy (the R2 custom domain only serves legacy root keys).
  registerStorageRoutes(app);
  // Voice quest inquiries and Rye's private voice inbox.
  registerVoiceQuestRoutes(app);
  registerLetterListRoutes(app);
  registerVoiceRoutes(app);
  registerTrailRoutes(app);
  // The wedding rite: private weddings under /api/w.
  wedding = registerWeddingRoutes(app);
  registerReelRoutes(app);
  // the sitemap and the writings' feed, drawn from the same data as the pages
  registerFeeds(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app, { known: wedding?.shared });
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, HOST, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

// A request handler that fails after an await rejects a promise Express 4
// never sees. Log it and keep serving: by default Node would exit, and one
// bad request would take the site down.
process.on("unhandledRejection", (reason: unknown) => {
  console.error("[Server] unhandled rejection:", reason instanceof Error ? reason.stack ?? reason.message : reason);
});

// A server that cannot start safely (no signing secret, no usable store
// setting) says why in one line and stops, rather than running half set up.
startServer().catch((e: unknown) => {
  console.error(`[Server] not starting: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
