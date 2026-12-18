import { eq } from "drizzle-orm";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Db } from "../../shared/db/client.ts";
import { clips, uploads } from "../../shared/db/schema.ts";
import { getClip, getUpload } from "../../shared/repo.ts";
import {
  IllegalTransition,
  briefUpload,
  failUpload,
  killUpload,
  retryUpload,
  transitionClip,
  transitionUpload,
} from "../../shared/status.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Db;
let drop: () => Promise<void>;
beforeAll(async () => ({ db, drop } = await createTestDb()));
afterAll(() => drop());

const ID = "01J8X0000000000000000000ST";

beforeEach(async () => {
  await db.delete(clips);
  await db.delete(uploads);
  await db.insert(uploads).values({
    sourceId: ID,
    origin: "telegram",
    originRef: "f",
    kind: "media",
    r2Key: "inbox/x",
    mime: "video/mp4",
    status: "receiving",
  });
});

async function toBriefed(): Promise<void> {
  for (const to of ["received", "transcribed", "briefed"] as const) await transitionUpload(db, ID, to);
}

describe("uploads", () => {
  test("follows the pipeline order", async () => {
    await transitionUpload(db, ID, "received");
    await transitionUpload(db, ID, "transcribed");
    await transitionUpload(db, ID, "briefed");
    await transitionUpload(db, ID, "cut");
    expect((await getUpload(db, ID)).status).toBe("cut");
  });

  test("refuses to skip a stage", async () => {
    await expect(transitionUpload(db, ID, "briefed")).rejects.toThrow(IllegalTransition);
    await transitionUpload(db, ID, "received");
    await transitionUpload(db, ID, "transcribed");
    await expect(transitionUpload(db, ID, "cut")).rejects.toThrow(IllegalTransition);
  });

  test("a failed cut retries from briefed", async () => {
    await toBriefed();
    expect(await failUpload(db, ID, "cut", "ffmpeg exited with code 1")).toBe(true);
    expect((await getUpload(db, ID)).failedStage).toBe("cut");
    expect(await retryUpload(db, ID)).toBe("briefed");
    await transitionUpload(db, ID, "cut");
  });

  test("only the cut stage fails a briefed upload", async () => {
    await toBriefed();
    // An error after the brief was saved (say, sending the cards) is not a failed story brain.
    for (const stage of ["capture", "transcribe", "story_brain"] as const) {
      expect(await failUpload(db, ID, stage, "a later step failed")).toBe(false);
    }
    expect((await getUpload(db, ID)).status).toBe("briefed");
  });

  test("the cut stage fails nothing but a briefed upload", async () => {
    await transitionUpload(db, ID, "received");
    await transitionUpload(db, ID, "transcribed");
    expect(await failUpload(db, ID, "cut", "not cutting this one")).toBe(false);
    await transitionUpload(db, ID, "briefed");
    await transitionUpload(db, ID, "cut");
    expect(await failUpload(db, ID, "cut", "a step after the cut failed")).toBe(false);
    expect((await getUpload(db, ID)).status).toBe("cut");
  });

  test("onlyFrom fails an upload only while it still waits for that stage (a dead job's upload)", async () => {
    await transitionUpload(db, ID, "received");
    await transitionUpload(db, ID, "transcribed");
    // A transcribe job that died late must not fail an upload the story brain now has.
    expect(await failUpload(db, ID, "transcribe", "lease expired", { onlyFrom: "received" })).toBe(false);
    expect((await getUpload(db, ID)).status).toBe("transcribed");
    expect(await failUpload(db, ID, "story_brain", "lease expired", { onlyFrom: "transcribed" })).toBe(true);
    expect(await getUpload(db, ID)).toMatchObject({ status: "failed", failedStage: "story_brain" });
  });

  test("a cut upload goes back to the story brain for a late note, and can be killed", async () => {
    await toBriefed();
    await transitionUpload(db, ID, "cut");
    await transitionUpload(db, ID, "transcribed");
    await transitionUpload(db, ID, "briefed");
    await transitionUpload(db, ID, "cut");
    expect(await killUpload(db, ID)).toBe(true);
    expect((await getUpload(db, ID)).status).toBe("killed");
  });

  test("a brief lands only while Rye's note is the one it was written with", async () => {
    await transitionUpload(db, ID, "received");
    await transitionUpload(db, ID, "transcribed");
    await db.update(uploads).set({ note: "open on the price" }).where(eq(uploads.sourceId, ID));
    expect(await briefUpload(db, ID, "open on the price")).toBe(true);
    expect((await getUpload(db, ID)).status).toBe("briefed");
  });

  test("a note that came in mid-run keeps the upload with the story brain and hands its claim back", async () => {
    await transitionUpload(db, ID, "received");
    await transitionUpload(db, ID, "transcribed");
    await db
      .update(uploads)
      .set({ note: "open on the price", leaseUntil: new Date(Date.now() + 60_000), leaseToken: "01J8X0000000000000000LEASE" })
      .where(eq(uploads.sourceId, ID));
    // The brief was written before the note arrived, so the cut stage must never see it.
    expect(await briefUpload(db, ID, null)).toBe(false);
    const up = await getUpload(db, ID);
    expect([up.status, up.leaseUntil, up.leaseToken]).toEqual(["transcribed", null, null]);
  });

  test("a brief for a killed upload is refused", async () => {
    await transitionUpload(db, ID, "received");
    await transitionUpload(db, ID, "transcribed");
    await killUpload(db, ID);
    await expect(briefUpload(db, ID, null)).rejects.toThrow(IllegalTransition);
  });

  test("fails once, then stays quiet", async () => {
    expect(await failUpload(db, ID, "capture", "boom")).toBe(true);
    expect(await failUpload(db, ID, "capture", "boom again")).toBe(false);
    expect((await getUpload(db, ID)).lastError).toBe("boom");
  });

  test("retry goes back to the stage that failed", async () => {
    await transitionUpload(db, ID, "received");
    await transitionUpload(db, ID, "transcribed");
    await failUpload(db, ID, "story_brain", "cap");
    expect(await retryUpload(db, ID)).toBe("transcribed");
    const up = await getUpload(db, ID);
    expect([up.status, up.failedStage, up.lastError]).toEqual(["transcribed", null, null]);
  });

  test("a killed upload cannot be failed or revived", async () => {
    expect(await killUpload(db, ID)).toBe(true);
    expect(await failUpload(db, ID, "capture", "late error")).toBe(false);
    await expect(transitionUpload(db, ID, "received")).rejects.toThrow(IllegalTransition);
  });
});

describe("clips", () => {
  const CLIP = `${ID}-c01`;
  beforeEach(async () => {
    await db.insert(clips).values({ clipId: CLIP, sourceId: ID, n: 1, state: "drafted" });
  });

  test("review, redo, and approve", async () => {
    await transitionClip(db, CLIP, "in_review", { cardMessageId: 7 });
    await transitionClip(db, CLIP, "redo", { redoPromptMessageId: 8 });
    await transitionClip(db, CLIP, "drafted", { redoNote: null, incrementRedo: true });
    await transitionClip(db, CLIP, "in_review", { cardMessageId: 9 });
    await transitionClip(db, CLIP, "approved");
    const clip = await getClip(db, CLIP);
    expect([clip.state, clip.redoCount, clip.cardMessageId]).toEqual(["approved", 1, 9]);
  });

  test("an approved clip cannot be killed", async () => {
    await transitionClip(db, CLIP, "in_review");
    await transitionClip(db, CLIP, "approved");
    await expect(transitionClip(db, CLIP, "killed")).rejects.toThrow(IllegalTransition);
  });

  test("killing an upload kills its open clips", async () => {
    await killUpload(db, ID);
    expect((await getClip(db, CLIP)).state).toBe("killed");
  });
});

test("nothing outside shared/status.ts writes uploads.status or clips.state", async () => {
  const root = path.resolve(import.meta.dirname, "../..");
  const offenders: string[] = [];
  for (const dir of ["app", "shared", "stations", "scripts"]) {
    for (const entry of await readdir(path.join(root, dir), { recursive: true }).catch(() => [])) {
      const file = path.join(dir, entry);
      if (!file.endsWith(".ts") || file === path.join("shared", "status.ts")) continue;
      const source = await readFile(path.join(root, file), "utf8");
      if (/update\((uploads|clips)\)\s*\.set\(\{[^})]*\b(status|state)\s*:/s.test(source)) offenders.push(file);
    }
  }
  expect(offenders).toEqual([]);
});
