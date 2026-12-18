# Database backups

The Studio's MySQL database is the only copy of orders, gates, lessons,
feedback, the ledger and every job. Media lives in R2; the database says what
it means. This is how it is backed up and how to get it back.

## What runs

- **Nightly, 3:30 in `TZ`:** a `db_backup` job (worker role, one at a time,
  `app/backup-jobs.ts`) runs `mariadb-dump` (Debian's MySQL client, in the
  image) with `--single-transaction --skip-lock-tables --quick
  --no-tablespaces --hex-blob --default-character-set=utf8mb4 --skip-triggers`,
  gzips it, and streams it to R2 at `backups/db/YYYY-MM-DD.sql.gz`. Nothing
  is written to disk; the password goes in a temporary option file only the
  process can read, never on a command line.
- A dump that fails or is cut off (a non-zero exit, or no `-- Dump completed`
  trailer) aborts the upload, so a broken copy never replaces a good one.
- **Keeps 30 daily and 12 monthly copies:** after each backup it lists
  `backups/db/`, keeps the newest 30 days and the first copy of each of the
  newest 12 months, and deletes the rest.
- A failed nightly run tells Rye on Telegram (at most once a day) and tries
  again an hour later.
- **`/backup`** in Telegram runs one now and answers with its key and size.

`backups/` has **no R2 lifecycle rule**, on purpose. The prune above is the
only thing that deletes a backup. `scripts/setup-r2.ps1` adds none for it.

Settings: `MYSQLDUMP_BIN` (default `mariadb-dump`). TLS is used without
checking the server's certificate (MySQL's own is self-signed; Railway's
private network carries it).

Also turn on **Railway's own MySQL backups** (the MySQL service, Backups tab):
a second copy that doesn't depend on this code or on R2.

## Restoring

```
pnpm db:restore backups/db/2026-11-19.sql.gz --to "mysql://USER:PASS@HOST:PORT/DB"
pnpm db:restore ./2026-11-19.sql.gz --to "mysql://..."      # a file already downloaded
```

- The source is a local file if one exists, else an R2 key (it reads `R2_*`
  from `.env`).
- The target is `--to`, else `DATABASE_URL`.
- It **refuses a database that already has rows** (drizzle's
  `__drizzle_migrations` aside) and names the tables. Restore into a new,
  empty database. `--force` replaces the tables the dump holds (it drops and
  recreates each one); use it only when you mean to overwrite.
- It prints only the host and database name, never the password.

The safe way back, step by step:

1. In Railway, add a new MySQL service (or a new database on the same one).
2. `pnpm db:restore backups/db/<day>.sql.gz --to <the new database's URL>`.
3. Check it: `/status` and `/orders` against a local `pnpm dev` pointed at it,
   or row counts in a MySQL client.
4. Point the Studio's `DATABASE_URL` at it and Deploy. The app migrates at
   boot; the dump carries `__drizzle_migrations`, so only newer migrations run.

The restore plays the file one statement at a time through the app's own
MySQL driver, so it needs no MySQL client on the machine running it.
