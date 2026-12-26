/*
 * "Download everything": the whole design as one zip, for its partners only.
 * Inside: design.json (the same JSON the plain export answers), the picture
 * under the map, every journal photo, and a short README saying what each
 * file is. It is streamed: each picture is read from the store, written out
 * and let go before the next, so a design with many photos never sits whole
 * in the server's memory.
 *
 * Partners only, like the export, and counted in a bucket of its own
 * ("download"). Partners may read every note, so every photo goes in; the
 * rule is still asked of photos.ts (mayRead), so it can never drift from
 * what the page itself shows.
 *
 * If the design keeps exactly where its land is (a walk's fit, `land.fit`),
 * it stays in: this file is the owner's own. The README says so.
 */

import type { Request, RequestHandler, Response, Router } from "express";
import type { Actor, Docs, View } from "../../shared/wedding/types";
import { viewFor } from "../../shared/wedding/view";
import { designTitle } from "../../shared/wedding/terms";
import type { Limiter } from "./limits";
import { mayRead } from "./photos";
import { groundKey } from "./repo";
import type { Session } from "./session";
import type { WeddingStore } from "./store";
import { zipWriter } from "./zip";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const extOf = (type: string) => EXT[type] ?? "bin";

export interface DownloadDeps {
  router: Router;
  store: WeddingStore;
  limiter: Limiter;
  now: () => number;
  route: (fn: (req: Request, res: Response) => Promise<void>) => RequestHandler;
  fail: (res: Response, code: "not-allowed" | "slow-down") => void;
  auth: (req: Request) => Promise<{ sess: Session; docs: Docs; actor: Actor }>;
}

/** The JSON at the heart of a download: what a partner's view holds, as the plain export has always answered. */
export function exportBody(view: View, at: number) {
  return { exportedAt: new Date(at).toISOString(), plan: view.plan, circle: view.circle, day: view.day, after: view.after, couple: view.couple };
}

/** The name the zip is saved under: "my-design-2026-11-26.zip" */
export function zipName(plan: { kind?: string; couple: { together?: boolean } }, at: number): string {
  const day = new Date(at).toISOString().slice(0, 10);
  const stem = plan.kind === "land" ? "my-design" : plan.couple.together ? "our-space-of-love" : "our-wedding";
  return `${stem}-${day}.zip`;
}

export interface ZipFileNote {
  name: string;
  what: string;
}

/**
 * The README: plain words about each file. Rye's voice, never "we" for a
 * design begun alone, and no wedding words for a land design.
 */
export function readmeText(view: Pick<View, "plan">, files: ZipFileNote[], at: number): string {
  const plan = view.plan;
  const land = plan.kind === "land";
  const what = land ? "your land design" : plan.couple.together ? "your Space of Love" : "your wedding";
  const lines = [
    `${designTitle(plan)}`,
    `Downloaded from Space of Love on ${new Date(at).toISOString().slice(0, 10)}.`,
    "",
    `This is everything in ${what}, as it was when you downloaded it. Keep it somewhere safe and private.`,
    "",
    "What each file is:",
    "",
    "design.json",
    `  The whole design in one file: the map with every plant and place, ${land && !plan.plantingDay ? "your notes and your settings" : "the circle, who is coming and who is bringing what, the day, your notes and your settings"}. Any program that reads JSON can open it.`,
  ];
  for (const f of files) lines.push("", f.name, `  ${f.what}`);
  const where = (plan.land as { fit?: unknown }).fit !== undefined;
  const facts = !!plan.land.facts;
  if (where || facts) lines.push("");
  if (where) lines.push("Where the land is: design.json holds exactly where your land is on the earth (the fit you made when you walked the land). Anyone who has this file can find the land, so keep it to yourself.");
  if (facts) lines.push("The place you looked up is in design.json too, rounded to about ten kilometers, with what the open data said about it.");
  lines.push("", "Each photo's name begins with the day its note was written. The note itself is in design.json, under after.journal, with the same photo id as the end of the file's name.");
  return `${lines.join("\r\n")}\r\n`;
}

export function mountDownload(d: DownloadDeps) {
  const { router, store, limiter, now, route, fail, auth } = d;

  router.get(
    "/download",
    route(async (req, res) => {
      const { sess, docs, actor } = await auth(req);
      if (actor.role !== "partner") return fail(res, "not-allowed");
      if (limiter.over("download", sess.wid)) return fail(res, "slow-down");
      const at = now();
      const view = viewFor(docs, actor);

      res.status(200);
      res.set("Content-Type", "application/zip");
      res.set("Content-Disposition", `attachment; filename="${zipName(view.plan, at)}"`);
      res.set("X-Content-Type-Options", "nosniff");

      // one chunk at a time, waiting for the network to take it: the server's memory stays flat
      let gone = false;
      res.on("close", () => {
        gone = true;
      });
      const zip = zipWriter(
        (chunk) =>
          new Promise<void>((resolve, reject) => {
            if (gone || res.destroyed) return reject(new Error("download: the browser left"));
            if (res.write(chunk)) return resolve();
            res.once("drain", resolve);
          }),
      );
      const when = new Date(at);
      const notes: { name: string; what: string }[] = [];
      try {
        await zip.add("design.json", Buffer.from(JSON.stringify(exportBody(view, at), null, 2), "utf8"), when);

        const ground = view.plan.land.image;
        if (ground) {
          const got = await store.getBytes(groundKey(sess.wid, ground.id));
          if (got) {
            const name = `picture-under-the-map.${extOf(got.contentType)}`;
            await zip.add(name, got.body, when);
            notes.push({ name, what: "The picture you laid under the map, as it was kept (what was hidden in the file, such as where it was taken, was taken out when you added it)." });
          }
        }

        const used = new Set<string>();
        for (const j of docs.after.journal) {
          if (!j.photo || !mayRead(docs, actor, j.photo.id)) continue;
          const got = await store.getBytes(`weddings/${sess.wid}/photo-${j.photo.id}`);
          if (!got) continue;
          const day = /^\d{4}-\d{2}-\d{2}/.exec(j.createdAt)?.[0] ?? "undated";
          const name = `photos/${day}-${j.photo.id}.${extOf(got.contentType)}`;
          if (used.has(name)) continue;
          used.add(name);
          await zip.add(name, got.body, new Date(Date.parse(j.createdAt) || at));
          notes.push({ name, what: `A photo kept with a note${j.private ? " that is just for you" : ""}, written on ${day}.` });
        }

        await zip.add("README.txt", Buffer.from(readmeText(view, notes, at), "utf8"), when);
        await zip.finish();
        res.end();
      } catch (e) {
        if (!gone) console.warn("[Wedding] a download stopped:", (e as Error).message);
        res.destroy();
      }
    }),
  );
}
