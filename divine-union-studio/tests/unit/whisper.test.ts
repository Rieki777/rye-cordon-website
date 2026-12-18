import { writeFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { WhisperTranscriber, normalizeWhisper } from "../../stations/02-transcribe/whisper.ts";

const seg = (from: number, to: number, text: string) => ({ offsets: { from, to }, text });

test("groups one-word segments into utterances at sentence ends and pauses", () => {
  const t = normalizeWhisper({
    transcription: [seg(0, 300, " There"), seg(300, 500, " is"), seg(500, 900, " tax."), seg(1000, 1300, " Per"), seg(3000, 3300, " aura")],
  });
  expect(t.engine).toBe("whisper");
  expect(t.utterances.map((u) => u.text)).toEqual(["There is tax.", "Per", "aura"]);
  expect(t.duration_sec).toBe(3.3);
  expect(t.speakers).toBe(1);
});

test("runs ffmpeg, then whisper.cpp with one word per segment", async () => {
  const calls: string[][] = [];
  const run = async (cmd: string, args: string[]) => {
    calls.push([cmd, ...args]);
    if (cmd === "whisper-cli") {
      const out = args[args.indexOf("-of") + 1];
      await writeFile(`${out}.json`, JSON.stringify({ transcription: [seg(0, 400, " Hello.")] }));
    }
  };
  const t = await new WhisperTranscriber("whisper-cli", "/models/base.en.bin", run).transcribeUrl("https://r2.test/a.mp4");
  expect(t.utterances[0]?.text).toBe("Hello.");
  expect(calls[0]?.slice(0, 6)).toEqual(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i"]);
  expect(calls[1]).toEqual(expect.arrayContaining(["whisper-cli", "-m", "/models/base.en.bin", "-oj", "-ml", "1", "-sow"]));
});
