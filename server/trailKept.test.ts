import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const bucket = vi.hoisted(() => ({ getText: vi.fn(), put: vi.fn() }));
vi.mock("./voiceQuest", () => bucket);

type Handler = (req: unknown, res: unknown) => Promise<void>;

async function call(h: Handler, req: object) {
  const out: { status: number; body?: { plants: number } } = { status: 200 };
  const res = { set: () => res, status: (n: number) => ((out.status = n), res), json: (b: { plants: number }) => ((out.body = b), res) };
  await h({ query: {}, ip: "1.1.1.1", ...req }, res);
  return out;
}

describe("the shared forest, while its file can't be read", () => {
  let get: Handler;
  let post: Handler;
  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("AWS_BUCKET_NAME", "forest");
    bucket.getText.mockReset();
    bucket.put.mockReset().mockResolvedValue(undefined);
    const { registerTrailRoutes } = await import("./trail");
    registerTrailRoutes({ get: (_p: string, h: Handler) => (get = h), post: (_p: string, h: Handler) => (post = h) } as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("is never saved over, and what was planted meanwhile joins it and is saved, though nobody plants again", async () => {
    bucket.getText.mockRejectedValueOnce(Object.assign(new Error("slow down"), { $metadata: { httpStatusCode: 503 } }));
    await call(post, { body: { plants: [{ id: "banana", u: 0.5, v: 0.5 }], first: true } });
    await vi.advanceTimersByTimeAsync(31_000);
    expect(bucket.put).not.toHaveBeenCalled();

    // the file answers again, to someone who only looks
    bucket.getText.mockResolvedValue(JSON.stringify({ plants: 5000, travelers: 40, recent: [], lands: {} }));
    expect((await call(get, {})).body?.plants).toBe(5001);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(bucket.put).toHaveBeenCalledTimes(1);
    expect(JSON.parse(bucket.put.mock.calls[0][1])).toMatchObject({ plants: 5001, travelers: 41 });
  });
});
