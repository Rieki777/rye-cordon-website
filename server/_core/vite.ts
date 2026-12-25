import express, { type Express, type Response } from "express";
import fs from "fs";
import { type Server } from "http";
import { nanoid } from "nanoid";
import path from "path";
import { injectMeta, metaFor } from "../../shared/pageMeta";
import { apiNotFound, isApiPath, tidyTarget, isPrivatePage, isRealPage, sharedGate, sharedHead, type SharedGateOptions, type SharedLookups, notFoundHead, staticCacheControl, staticContentType, WEDDING_PAGE_HEADERS, weddingHead, pagePolicy } from "./http";
import { getBlogPostBySlug } from "../../client/src/data/blogPosts";
import { getEdition } from "../../client/src/data/books";
import { jsonLdFor } from "../jsonLd";
import { pageCodeLinks, type Manifest } from "../pageCode";
import { esc, plainPage } from "../plain";

const lookups = { blogPost: getBlogPostBySlug, bookEdition: getEdition };

/**
 * The development server. It serves the page for every address and does none of what serveStatic
 * does for production: no 404 status, no per-page head or words, and no 301 to a page's one tidy
 * address (tidyTarget). Those are checked against a production build.
 */
export async function setupVite(app: Express, server: Server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
  };

  // asked for here, so the live server never loads the build tools
  const { createServer: createViteServer } = await import("vite");
  const vite = await createViteServer({
    configFile: path.resolve(import.meta.dirname, "../../vite.config.ts"),
    server: serverOptions,
    appType: "custom",
  });

  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;
    if (isApiPath(url.split("?")[0])) return void apiNotFound(res);

    try {
      const clientTemplate = path.resolve(
        import.meta.dirname,
        "../..",
        "client",
        "index.html"
      );

      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

export function serveStatic(app: Express, opts: { known?: SharedLookups; distDir?: string; gate?: SharedGateOptions } = {}) {
  const knownPage = opts.known ? sharedGate(opts.known, opts.gate) : undefined;
  const nameOf = opts.known ? sharedHead(opts.known, opts.gate) : undefined;
  const distPath =
    opts.distDir ? opts.distDir
    : process.env.NODE_ENV === "development"
      ? path.resolve(import.meta.dirname, "../..", "dist", "public")
      : path.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(distPath)) {
    console.error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }

  // the raw template is not a page: send /index.html home
  app.get("/index.html", (_req, res) => res.redirect(301, "/"));

  // a script or stylesheet compressed when the site was built (scripts/compress-assets.mjs), for a browser that takes Brotli
  const ready = new Set(fs.existsSync(path.join(distPath, "assets")) ? fs.readdirSync(path.join(distPath, "assets")).filter((f) => f.endsWith(".br")) : []);
  app.get(/^\/assets\/([\w.-]+\.(?:js|css))$/, (req, res, next) => {
    const file = req.params[0];
    if (!ready.has(`${file}.br`)) return next();
    res.vary("Accept-Encoding");
    if (!req.acceptsEncodings("br")) return next();
    res.set({
      "Content-Encoding": "br",
      "Content-Type": file.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8",
      "Cache-Control": staticCacheControl(`/assets/${file}`),
    });
    res.sendFile(`${file}.br`, { root: path.join(distPath, "assets"), cacheControl: false }, (e) => e && !res.headersSent && next(e));
  });

  // index: false so "/" also goes through the meta-writing fallback below.
  // Fingerprinted /assets, fonts and files asked for with a version live a year; other files a week; HTML always revalidates.
  app.use(
    express.static(distPath, {
      index: false,
      setHeaders: (res, filePath) => {
        res.setHeader("Cache-Control", staticCacheControl(filePath, (res as Response).req?.originalUrl));
        // set here, before send() picks a type, so it wins
        const type = staticContentType(filePath);
        if (type) res.setHeader("Content-Type", type);
      },
    })
  );

  // Fall through to index.html so the SPA renders every route, but answer
  // unknown paths (and unknown blog posts or books) with a real 404 status
  // so search engines don't index them.
  const indexPath = path.resolve(distPath, "index.html");
  let template: string | null = null;
  let policy: string | null = null;
  let manifest: Manifest | null = null;
  try {
    manifest = JSON.parse(fs.readFileSync(path.resolve(distPath, ".vite/manifest.json"), "utf-8")) as Manifest;
  } catch {
    /* a build without the list: the app finds each page's code by itself, a little later */
  }
  app.use("*", async (req, res) => {
    const pathname = req.originalUrl.split("?")[0];
    // an /api address nobody claimed is a JSON 404, not the page
    if (isApiPath(pathname)) return void apiNotFound(res);
    // "/Games", "/games/" and "/story": one page each, so send the visit to its one address
    const tidy = tidyTarget(pathname, lookups);
    if (tidy) {
      const query = req.originalUrl.slice(pathname.length);
      const [to, hash] = tidy.split("#");
      res.redirect(301, to + query + (hash ? `#${hash}` : ""));
      return;
    }
    // a made-up shared design or settlement id is not a page: ask the store, and answer 404 with no canonical
    const real = isRealPage(pathname, lookups) && (knownPage ? await knownPage(pathname) : true);
    // then what a shared design is called, so a link to it says its own name. Asked only when it is there:
    // made-up ids must not spend the names' budget, or real links would lose theirs
    const named = real && nameOf ? await nameOf(pathname) : null;
    const wedding = real && isPrivatePage(pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname);
    if (!real) res.status(404);
    res.set("Cache-Control", "no-cache");
    if (wedding) res.set(WEDDING_PAGE_HEADERS);
    try {
      template ??= fs.readFileSync(indexPath, "utf-8");
      policy ??= pagePolicy(template);
      res.set("Content-Type", "text/html; charset=utf-8");
      res.set("Content-Security-Policy", policy);
      const meta = metaFor(real ? pathname : "/__not-found__", named ? { ...lookups, sharedDesign: () => named } : lookups);
      const code = pageCodeLinks(pathname, manifest);
      // a private page says nothing but its title; every other page carries its words and what it is
      // (and, for a browser without scripts, what it is and what it needs)
      const html = injectMeta(
        template,
        meta,
        wedding
          ? { code, words: `<noscript><h1>${esc(meta.title.replace(/\s*[|·]\s*multiplayer\.earth$/, ""))}</h1><p>This page needs JavaScript. Turn it on in your browser, then load the page again.</p></noscript>` }
          : { code, words: plainPage(real ? pathname : "/__not-found__", meta), jsonLd: jsonLdFor(pathname, meta) },
      );
      // a book held back is there for people to read about, and not yet for a search result
      const held = /^\/book\/[^/]+$/.test(pathname) && getEdition(pathname.slice(6))?.status === "withheld";
      res.send(!real || held ? notFoundHead(html) : wedding ? weddingHead(html) : html);
    } catch {
      res.sendFile(indexPath);
    }
  });
}
