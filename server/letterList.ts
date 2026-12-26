/*
 * The list for my letters: one small file for everyone who said yes, in the
 * site's private storage beside the inbox's messages (the site runs without a
 * database). A file's name is a fingerprint of the mailbox: nobody is on the
 * list twice however they spell their address, and no address stands in a name.
 * Leaving deletes the file. Rye sees the list in the inbox, and takes it along
 * from there.
 */

import { DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { createHash } from "crypto";
import type { Express, Request, Response } from "express";
import { mailboxOf } from "./letters";
import { bucket, getText, keysUnder, put, requireInbox, s3 } from "./voiceQuest";

const FOLDER = "inbox/letters/";
const keyOf = (id: string) => `${FOLDER}${id}.json`;
const idOf = (email: string) => createHash("sha256").update(mailboxOf(email)).digest("hex").slice(0, 40);

/** one person on the list, as the inbox shows them */
export interface OnTheList {
  id: string;
  email: string;
  /** the day of their yes */
  since: string;
}

/** Whether there is a list to put anybody on. When there isn't, the log says why. No address is looked up. */
export async function listIsThere(): Promise<boolean> {
  const why = !bucket() ? "no storage (AWS_BUCKET_NAME)" : await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: FOLDER, MaxKeys: 1 })).then(() => "", (e: { name?: string }) => e.name ?? "?");
  if (why) console.error("[Letters] there is no list to put anybody on, so no email goes out:", why);
  return !why;
}

/** Whether a mailbox is on the list. A storage that can't be read is a failure, never a "no". */
export async function onTheList(email: string): Promise<boolean> {
  return getText(keyOf(idOf(email))).then(
    () => true,
    (e: { name?: string; $metadata?: { httpStatusCode?: number } }) => {
      if (e.name === "NoSuchKey" || e.$metadata?.httpStatusCode === 404) return false;
      throw e;
    },
  );
}

/** Put an address on the list. True when its mailbox was on it already, and then nothing changes. */
export async function joinTheList(email: string, now = new Date()): Promise<boolean> {
  if (await onTheList(email)) return true;
  await put(keyOf(idOf(email)), JSON.stringify({ email, since: now.toISOString() }), "application/json");
  return false;
}

/** Everyone on it, the newest first. */
export async function everyoneOnTheList(): Promise<OnTheList[]> {
  const ids = (await keysUnder(FOLDER)).map((k) => k.slice(FOLDER.length).replace(/\.json$/, ""));
  const all: OnTheList[] = [];
  // a few at a time: a long list is many small files
  for (let i = 0; i < ids.length; i += 25) {
    const some = await Promise.all(ids.slice(i, i + 25).map(async (id) => ({ id, ...(JSON.parse(await getText(keyOf(id))) as Omit<OnTheList, "id">) })));
    all.push(...some);
  }
  return all.sort((a, b) => b.since.localeCompare(a.since));
}

/** The list in Rye's inbox: read it, and take somebody off it who asked. */
export function registerLetterListRoutes(app: Express) {
  app.get("/api/inbox/letters", async (req: Request, res: Response) => {
    if (!(await requireInbox(req, res))) return;
    res.set("Cache-Control", "no-store");
    try {
      res.json({ people: await everyoneOnTheList() });
    } catch (e) {
      console.error("[Letters] the list could not be read:", (e as { name?: string }).name);
      res.status(500).json({ error: "Couldn't read the list." });
    }
  });

  app.delete("/api/inbox/letters/:id", async (req: Request, res: Response) => {
    if (!(await requireInbox(req, res))) return;
    res.set("Cache-Control", "no-store");
    const id = String(req.params.id);
    if (!/^[0-9a-f]{40}$/.test(id)) return void res.status(404).json({ error: "not found" });
    try {
      await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: keyOf(id) }));
      res.json({ ok: true });
    } catch (e) {
      console.error("[Letters] somebody could not be taken off the list:", (e as { name?: string }).name);
      res.status(500).json({ error: "Couldn't take them off the list." });
    }
  });
}
