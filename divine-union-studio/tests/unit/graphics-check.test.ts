// WP 1.5 review fix 17: /check's graphics line starts no browser on a role
// that doesn't render, and aborts its own render before /check gives up.
import { expect, test } from "vitest";
import { graphicsCheck } from "../../stations/14-render/graphics/check.ts";
import { stampTemplate } from "../../stations/14-render/graphics/render.ts";
import { fakeMediaTools } from "../helpers/fake-render.ts";

test("on the api or the worker it says where graphics run, and starts nothing", async () => {
  let started = 0;
  const cli = { workers: 1, renderWindow: async () => (started++, []) };
  for (const role of ["api", "worker"] as const) expect(await graphicsCheck(fakeMediaTools(), { role, cli, installed: () => true }).run()).toBe("runs on the render role");
  expect(started).toBe(0);
});

test("a render that hangs is aborted at the check's own limit", async () => {
  let aborted = false;
  const cli = {
    workers: 1,
    renderWindow: (_p: string, _o: string, opts: { signal?: AbortSignal }) =>
      new Promise<string[]>((_, reject) => {
        opts.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(Object.assign(new Error("hyperframes was aborted"), { name: "AbortError" }));
        });
      }),
  };
  await expect(graphicsCheck(fakeMediaTools(), { role: "render", cli, timeoutMs: 200, installed: () => true }).run()).rejects.toThrow(/aborted/);
  expect(aborted).toBe(true);
});

test("the template is stamped literally: a $& or $1 in a style sheet stays as written (review fix 18)", () => {
  const css = '.a::after { content: "$&"; } .b { content: "$1 $$"; }';
  expect(stampTemplate("<style>{{STYLE}}</style><div style='width:{{WIDTH}}px'>{{WIDTH}}</div>{{UNKNOWN}}", { STYLE: css, WIDTH: "1080" })).toBe(
    `<style>${css}</style><div style='width:1080px'>1080</div>{{UNKNOWN}}`,
  );
});

test("in the single service it renders and reports", async () => {
  const cli = { workers: 1, renderWindow: async () => Array.from({ length: 60 }, (_, i) => `/tmp/f${i}.png`) };
  const tools = { ...fakeMediaTools(), ffmpeg: async () => "" } as unknown as ReturnType<typeof fakeMediaTools>;
  expect(await graphicsCheck(tools, { role: "all", cli, installed: () => true }).run()).toMatch(/^hyperframes 0\.8\.160: 60 frames 1080x1920 in .* on 1 workers$/);
});
