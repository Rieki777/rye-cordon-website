// What build is running: package.json's version, and the git commit when
// Railway provides it (RAILWAY_GIT_COMMIT_SHA). /version has the sha and /status the label;
// Sentry files errors under the release.
import { readFileSync } from "node:fs";

const PACKAGE = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { name: string; version: string };

export type Version = {
  version: string;
  sha: string | null;
  /** "0.1.0", or "0.1.0+0123456789ab" with a commit. */
  label: string;
  /** Sentry's release: the full sha, or "divine-union-studio@0.1.0" without one. */
  release: string;
};

export function versionOf(env: NodeJS.ProcessEnv = process.env): Version {
  const sha = env.RAILWAY_GIT_COMMIT_SHA?.trim() || null;
  return {
    version: PACKAGE.version,
    sha,
    label: sha ? `${PACKAGE.version}+${sha.slice(0, 12)}` : PACKAGE.version,
    release: sha ?? `${PACKAGE.name}@${PACKAGE.version}`,
  };
}
