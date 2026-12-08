import { Api, InputFile } from "grammy";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { MAX_CAPTION, MessageRejected } from "../../shared/messenger.ts";
import { BIG_FILE_UPLOAD_BYTES, CLOUD_UPLOAD_BYTES, GrammyMessenger } from "../../shared/telegram.ts";
import { FakeMessenger } from "../helpers/fake-telegram.ts";

type Call = { method: string; payload: Record<string, unknown> };

/** An Api whose calls never leave the process: each is recorded and answered with message 77. */
function recordingApi(): { api: Api; calls: Call[] } {
  const api = new Api("123:test");
  const calls: Call[] = [];
  api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    return { ok: true, result: { message_id: 77 } } as never;
  });
  return { api, calls };
}

const tempFile = async (name: string, body: string) => {
  const file = path.join(await mkdtemp(path.join(tmpdir(), "msg-")), name);
  await writeFile(file, body);
  return file;
};

test("a video goes up as a file that streams, with the card's buttons and a caption Telegram accepts", async () => {
  const { api, calls } = recordingApi();
  const messenger = new GrammyMessenger(api, 4242, CLOUD_UPLOAD_BYTES);
  const id = await messenger.sendVideo(
    { path: "/tmp/du-send-x/c01-r0.mp4", filename: "divine-union-3-1.mp4" },
    { caption: "x".repeat(2000), buttons: [[{ text: "Approve", data: "a:c01" }]], width: 1080, height: 1920, durationSec: 17.4 },
  );
  expect(id).toBe(77);
  const [call] = calls;
  expect(call?.method).toBe("sendVideo");
  const video = call?.payload.video as InputFile;
  expect(video).toBeInstanceOf(InputFile);
  expect(video.filename).toBe("divine-union-3-1.mp4");
  expect(call?.payload).toMatchObject({ chat_id: 4242, width: 1080, height: 1920, duration: 17, supports_streaming: true });
  expect(call?.payload.reply_markup).toEqual({ inline_keyboard: [[{ text: "Approve", callback_data: "a:c01" }]] });
  const caption = call?.payload.caption as string;
  expect(caption).toHaveLength(MAX_CAPTION);
  expect(caption.endsWith("\n(cut for length)")).toBe(true);
});

test("a document goes up with its caption; a short caption is left alone", async () => {
  const { api, calls } = recordingApi();
  const messenger = new GrammyMessenger(api, 4242, CLOUD_UPLOAD_BYTES);
  await messenger.sendDocument({ path: "/tmp/du-send-x/long.srt", filename: "divine-union-3-long.srt" }, { caption: "Captions for YouTube: upload this .srt" });
  const [call] = calls;
  expect(call?.method).toBe("sendDocument");
  expect((call?.payload.document as InputFile).filename).toBe("divine-union-3-long.srt");
  expect(call?.payload.caption).toBe("Captions for YouTube: upload this .srt");
});

test("big-file mode lets the bot send 2000 MB; Telegram's cloud server, 50 MB", () => {
  const { api } = recordingApi();
  // Decimal megabytes, the smaller reading of Telegram's limits, so a file near the line gets the link instead of an error.
  expect(new GrammyMessenger(api, 1, BIG_FILE_UPLOAD_BYTES).maxUploadBytes).toBe(2_000_000_000);
  expect(new GrammyMessenger(api, 1).maxUploadBytes).toBe(50_000_000);
});

/** An Api that answers every call with the given Telegram error. */
function failingApi(error_code: number, description: string): Api {
  const api = new Api("123:test");
  api.config.use(async () => ({ ok: false, error_code, description }) as never);
  return api;
}

test("Telegram refusing a video or a file is a MessageRejected; a server error is not", async () => {
  const clip = await tempFile("c01.mp4", "fake short");
  const refused = new GrammyMessenger(failingApi(400, "Bad Request: file must be non-empty"), 4242);
  await expect(refused.sendVideo({ path: clip }, { caption: "#3-1" })).rejects.toThrow(
    new MessageRejected("Bad Request: file must be non-empty"),
  );
  await expect(refused.sendDocument({ path: clip })).rejects.toBeInstanceOf(MessageRejected);
  const tooBig = new GrammyMessenger(failingApi(413, "Request Entity Too Large"), 4242);
  await expect(tooBig.sendVideo({ path: clip }, { caption: "#3-1" })).rejects.toBeInstanceOf(MessageRejected);
  const down = new GrammyMessenger(failingApi(502, "Bad Gateway"), 4242);
  const err = await down.sendVideo({ path: clip }, { caption: "#3-1" }).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(Error);
  expect(err).not.toBeInstanceOf(MessageRejected);
});

test("the fake keeps videos and documents with the texts, sizing each file when it is sent", async () => {
  const messenger = new FakeMessenger();
  const clip = await tempFile("c01.mp4", "fake short");
  const srt = await tempFile("long.srt", "1\n");
  await messenger.send("Review reel. One card per clip: Approve, Redo, or Kill.");
  const videoId = await messenger.sendVideo({ path: clip }, { caption: "#3-1  card", buttons: [[{ text: "Kill", data: "k:c01" }]], width: 1080 });
  await messenger.sendDocument({ path: srt, filename: "divine-union-3-long.srt" }, { caption: "Captions for YouTube: upload this .srt" });
  // Cards delete their temp files once sent; the record keeps the size.
  await rm(clip);

  expect(messenger.texts()).toEqual(["Review reel. One card per clip: Approve, Redo, or Kill.", "#3-1  card", "Captions for YouTube: upload this .srt"]);
  expect(messenger.cards().map((m) => m.id)).toEqual([videoId]);
  expect(messenger.videos()).toEqual([
    {
      id: videoId,
      kind: "video",
      text: "#3-1  card",
      opts: { buttons: [[{ text: "Kill", data: "k:c01" }]] },
      file: { path: clip, bytes: 10 },
      video: { width: 1080 },
    },
  ]);
  expect(messenger.documents().map((m) => [m.kind, m.file?.filename, m.file?.bytes])).toEqual([["document", "divine-union-3-long.srt", 2]]);
  expect(messenger.maxUploadBytes).toBe(50_000_000);
});

test("the fake refuses the next video when told to, as Telegram does with a bad file", async () => {
  const messenger = new FakeMessenger();
  const clip = await tempFile("c01.mp4", "fake short");
  messenger.rejectNextVideo("Bad Request: file must be non-empty");
  await expect(messenger.sendVideo({ path: clip }, { caption: "#3-1  card" })).rejects.toBeInstanceOf(MessageRejected);
  await messenger.sendVideo({ path: clip }, { caption: "#3-1  card" });
  expect(messenger.videos()).toHaveLength(1);
});

test("the fake fails a video whose caption matches, as Telegram can", async () => {
  const messenger = new FakeMessenger();
  const clip = await tempFile("c01.mp4", "fake short");
  messenger.failNext(/^#3-1/);
  await expect(messenger.sendVideo({ path: clip }, { caption: "#3-1  card" })).rejects.toThrow("Telegram: 502 Bad Gateway");
  expect(messenger.sent).toEqual([]);
});
