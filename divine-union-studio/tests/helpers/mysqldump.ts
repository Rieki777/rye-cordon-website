// Where a mysqldump lives on this machine, for the C1 backup test: MYSQLDUMP_BIN,
// then mariadb-dump or mysqldump on PATH, then a MariaDB or MySQL install on
// Windows. Null when there is none (the real-dump test is skipped, unless
// DU_REQUIRE_MEDIA_TOOLS asks for every tool).
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const runs = (bin: string): boolean => spawnSync(bin, ["--version"], { stdio: "ignore" }).status === 0;

export function findMysqldump(): string | null {
  const env = process.env.MYSQLDUMP_BIN?.trim();
  if (env) return runs(env) ? env : null;
  for (const bin of ["mariadb-dump", "mysqldump"]) if (runs(bin)) return bin;
  if (process.platform !== "win32") return null;
  for (const root of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean) as string[]) {
    let dirs: string[] = [];
    try {
      dirs = readdirSync(root).filter((d) => /^(MariaDB|MySQL)/i.test(d));
    } catch {
      continue;
    }
    for (const d of dirs) {
      for (const sub of [path.join(root, d, "bin"), ...(existsSync(path.join(root, d)) ? readdirSync(path.join(root, d)).map((s) => path.join(root, d, s, "bin")) : [])]) {
        for (const exe of ["mariadb-dump.exe", "mysqldump.exe"]) {
          const full = path.join(sub, exe);
          if (existsSync(full) && runs(full)) return full;
        }
      }
    }
  }
  return null;
}
