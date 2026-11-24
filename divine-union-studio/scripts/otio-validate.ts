// pnpm otio:validate <unzipped bundle folder | file.otio ...>: reads each
// Resolve bundle timeline (.otio) back with the real opentimelineio Python
// package, through uvx (https://docs.astral.sh/uv/), and checks it: it
// parses, every track runs the timeline's length or less, and every clip's
// media file is there at its relative path. A dev check only: the test
// suite never needs Python. Without uvx it says so and stops.
import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const PY = `
import os, sys
import opentimelineio as otio
bad = 0
for f in sys.argv[1:]:
    tl = otio.adapters.read_from_file(f)
    rate = tl.duration().rate
    total = tl.duration().to_frames()
    print(f"{os.path.basename(f)}: {tl.name}, {total} frames at {rate} fps, {len(tl.tracks)} tracks, {len(tl.tracks.markers)} markers")
    for tr in tl.tracks:
        n = tr.duration().to_frames()
        clips = list(tr.find_clips())
        print(f"  {tr.kind} {tr.name}: {n} frames, {len(clips)} clips")
        if n > total:
            print(f"  BAD: {tr.name} runs past the timeline"); bad += 1
        for c in clips:
            url = c.media_reference.target_url
            if os.path.isabs(url) or url.startswith("file:"):
                print(f"  BAD: {c.name} has an absolute path {url}"); bad += 1
            elif not os.path.exists(os.path.join(os.path.dirname(f), url)):
                print(f"  BAD: {c.name}'s media {url} is missing"); bad += 1
sys.exit(1 if bad else 0)
`;

function otioFiles(args: string[]): string[] {
  return args.flatMap((a) => (statSync(a).isDirectory() ? readdirSync(a).filter((f) => f.endsWith(".otio")).map((f) => path.join(a, f)) : [a]));
}

function uvx(): string | null {
  for (const c of [process.env.UVX, path.join(homedir(), ".local", "bin", process.platform === "win32" ? "uvx.exe" : "uvx"), "uvx"]) {
    if (!c) continue;
    const r = spawnSync(c, ["--version"], { encoding: "utf8" });
    if (r.status === 0) return c;
  }
  return null;
}

const files = otioFiles(process.argv.slice(2));
if (files.length === 0) {
  console.error("Usage: pnpm otio:validate <unzipped bundle folder | file.otio ...>");
  process.exit(2);
}
const bin = uvx();
if (!bin) {
  console.error("uvx isn't installed, so the timelines can't be read with opentimelineio. See https://docs.astral.sh/uv/.");
  process.exit(2);
}
// A Python opentimelineio ships wheels for (a newer one would build it from source, which needs CMake and a compiler).
const python = process.env.OTIO_PYTHON ?? "3.12";
// -I: Python ignores the current folder and its environment (a bundle is someone else's files).
const r = spawnSync(bin, ["--python", python, "--from", "opentimelineio", "python", "-I", "-c", PY, ...files], { stdio: "inherit" });
process.exit(r.status ?? 1);
