// C1: the nightly MySQL backup (shared/db-backup.ts), a worker job that runs
// one at a time. The recurring row sleeps until 3:30 in TZ; /backup queues a
// one-off that runs next and tells Rye the size. A failed nightly run tells
// Rye (muted for a day) and tries again in an hour.
import { Cron } from "croner";
import { BACKUP_PREFIX, MysqldumpDumper, backupDb, sizeText } from "../shared/db-backup.ts";
import type { Db } from "../shared/db/client.ts";
import { ensureJob } from "../shared/jobs.ts";
import { errorText } from "../shared/notify.ts";
import type { Ctx } from "./context.ts";
import type { JobSpec, Outcome } from "./worker.ts";

/** Every night at 3:30, the Studio's quietest hour. */
export const BACKUP_CRON = "30 3 * * *";
const NIGHTLY = "nightly";
const NOW = "now";
const HOUR = 60 * 60_000;

/** The next 3:30 after `now` in the time zone. */
export function nextBackupAt(now: Date, timeZone: string): Date {
  const next = new Cron(BACKUP_CRON, { timezone: timeZone }).nextRun(now);
  if (!next) throw new Error(`No next run for ${BACKUP_CRON} in ${timeZone}`);
  return next;
}

/** /backup: one backup next in line. One waiting request covers any number of taps. */
export async function requestBackup(db: Db): Promise<void> {
  await ensureJob(db, { kind: "db_backup", subject: NOW, payload: { now: true }, priority: 1, maxAttempts: 1 }, { reuse: ["queued", "running"] });
}

export const dbBackupSpec: JobSpec = {
  kind: "db_backup",
  schedule: (ctx) =>
    ensureJob(ctx.deps.db, { kind: "db_backup", subject: NIGHTLY, runAfter: nextBackupAt(new Date(), ctx.deps.config.timezone) }),
  run: async (ctx: Ctx, job, signal): Promise<Outcome> => {
    const { config, blobs, messenger } = ctx.deps;
    const manual = job.payload.now === true;
    const dumper = ctx.deps.dumper ?? new MysqldumpDumper(config.databaseUrl, { bin: config.ops.mysqldumpBin });
    try {
      const r = await backupDb({ blobs, dumper, timeZone: config.timezone }, { signal });
      console.log(`Backup ${r.key}: ${r.bytes} bytes, ${r.deleted.length} old ones deleted.`);
      if (manual) await messenger.send(`Backup done: ${r.key}, ${sizeText(r.bytes)}.`);
      return manual ? { done: true } : { rerun: nextBackupAt(new Date(), config.timezone), worked: true };
    } catch (err) {
      if (ctx.shuttingDown || signal.aborted) return { release: true };
      if (manual) {
        await messenger.send(`Backup failed: ${errorText(err)}`);
        return { done: true };
      }
      await ctx.alerter.alert("db_backup", `Nightly backup failed: ${errorText(err)}. It tries again in an hour, or now with /backup. The older copies under ${BACKUP_PREFIX} are untouched.`, 24 * HOUR);
      return { rerun: new Date(Date.now() + HOUR), worked: true };
    }
  },
};
