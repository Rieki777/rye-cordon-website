import { expect, test } from "vitest";
import { DeepgramTranscriber, normalizeDeepgram } from "../../stations/02-transcribe/deepgram.ts";
import { TranscriptionRefused } from "../../stations/02-transcribe/transcriber.ts";

const RESPONSE = {
  metadata: { duration: 31.2 },
  results: {
    utterances: [
      {
        start: 0.5,
        end: 2.1,
        speaker: 0,
        transcript: "There is a tax.",
        words: [
          { word: "there", punctuated_word: "There", start: 0.5, end: 0.8 },
          { word: "is", punctuated_word: "is", start: 0.8, end: 1.0 },
          { word: "a", punctuated_word: "a", start: 1.0, end: 1.1 },
          { word: "tax", punctuated_word: "tax.", start: 1.1, end: 2.1 },
        ],
      },
      { start: 3.0, end: 3.4, speaker: 1, transcript: "Per aura.", words: [{ word: "per", start: 3.0, end: 3.2 }, { word: "aura", start: 3.2, end: 3.4 }] },
    ],
  },
};

test("normalizes utterances, punctuated words, and speakers", () => {
  const t = normalizeDeepgram(RESPONSE);
  expect(t.engine).toBe("deepgram");
  expect(t.duration_sec).toBe(31.2);
  expect(t.speakers).toBe(2);
  expect(t.utterances[0]?.words.map((w) => w.word)).toEqual(["There", "is", "a", "tax."]);
  expect(t.utterances[1]?.words[0]).toEqual({ word: "per", start: 3.0, end: 3.2 });
});

test("sends the R2 link with diarization and utterances on", async () => {
  let request: { url: string; init: RequestInit } | null = null;
  const fetchStub = (async (url: string, init: RequestInit) => {
    request = { url, init };
    return new Response(JSON.stringify(RESPONSE), { status: 200 });
  }) as unknown as typeof fetch;
  await new DeepgramTranscriber("dg-key", "nova-3", fetchStub).transcribeUrl("https://r2.test/inbox/x.mp4");
  const sent = request as unknown as { url: string; init: RequestInit };
  const url = new URL(sent.url);
  expect(url.searchParams.get("model")).toBe("nova-3");
  expect(url.searchParams.get("diarize")).toBe("true");
  expect(url.searchParams.get("utterances")).toBe("true");
  expect((sent.init.headers as Record<string, string>).Authorization).toBe("Token dg-key");
  expect(JSON.parse(String(sent.init.body))).toEqual({ url: "https://r2.test/inbox/x.mp4" });
});

test("M1 1.2: filler words only when asked (an order's sources)", async () => {
  const urls: string[] = [];
  const fetchStub = (async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify(RESPONSE), { status: 200 });
  }) as unknown as typeof fetch;
  const dg = new DeepgramTranscriber("dg-key", "nova-3", fetchStub);
  await dg.transcribeUrl("https://r2.test/raw/x.mov", { fillerWords: true });
  await dg.transcribeUrl("https://r2.test/inbox/x.mp4");
  expect(urls.map((u) => new URL(u).searchParams.get("filler_words"))).toEqual(["true", null]);
});

test("an API error names the status", async () => {
  const fetchStub = (async () => new Response("bad key", { status: 401 })) as unknown as typeof fetch;
  await expect(new DeepgramTranscriber("x", "nova-3", fetchStub).transcribeUrl("u")).rejects.toThrow("Deepgram 401: bad key");
});

test("an API error keeps at most 80 characters of Deepgram's answer, on one line", async () => {
  const body = `{"err_code":"Bad Request",\n"err_msg":"${"q".repeat(300)}"}`;
  const fetchStub = (async () => new Response(body, { status: 400 })) as unknown as typeof fetch;
  const err = await new DeepgramTranscriber("x", "nova-3", fetchStub).transcribeUrl("u").catch((e: Error) => e);
  expect(err).toBeInstanceOf(Error);
  const excerpt = (err as Error).message.replace(/^Deepgram 400: /, "");
  expect(excerpt.length).toBeLessThanOrEqual(80);
  expect(excerpt).not.toContain("\n");
  expect(excerpt.startsWith('{"err_code":"Bad Request",')).toBe(true);
});

test("a 4xx is a refusal before any work; a 5xx is not", async () => {
  const answer = (status: number) => (async () => new Response("no", { status })) as unknown as typeof fetch;
  const refused = await new DeepgramTranscriber("x", "nova-3", answer(400)).transcribeUrl("u").catch((e: unknown) => e);
  expect(refused).toBeInstanceOf(TranscriptionRefused);
  expect((refused as TranscriptionRefused).status).toBe(400);
  const broken = await new DeepgramTranscriber("x", "nova-3", answer(502)).transcribeUrl("u").catch((e: unknown) => e);
  expect(broken).toBeInstanceOf(Error);
  expect(broken).not.toBeInstanceOf(TranscriptionRefused);
});
