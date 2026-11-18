# WP 0.3: one spend ledger

*2026-11-17. Board row 0.3. Sources: `docs/plans/2026-11-17-the-studio.md`
sections 7 and 9; `docs/research/2026-11-08/agentic-filmmaking.md` 5.6
(estimate, reserve, reconcile).*

## Goal

Every paid call reserves money in one ledger before it runs, and settles
or releases it after. Lanes get monthly budgets, the Studio gets a monthly
cap, and Rye sees it all with `/budget` and `/costs`. Claude's daily
ceiling keeps working as it does today.

## Decisions

- **Running costs vs generation.** Plan section 9 splits the money: Claude
  and Deepgram are running costs (about $45 to $70 a month); the lane
  budgets (Divine Union 20, SEEDS 150, Regen Civics 30, Rye 0, reserve 30)
  are for AI generation. So running-cost providers (`anthropic`,
  `deepgram`) are booked under their lane and count toward the $450 cap,
  but are not drawn from a lane's budget. Otherwise Rye's $0 lane could
  never run the story brain, and Divine Union's $20 would stop its own
  pipeline. Every provider package 0.6 adds draws from its lane's budget.
- **Spend outside a lane** (`/check`'s calls) is booked under `reserve`.
- **A month** is a calendar month in `TZ` (Los Angeles), like the daily
  ceiling. A call counts in the month it was reserved.
- **Idempotency.** `(idempotency_key, kind)` is unique. A key with an open
  reservation is reused: reserving it again is a no-op. A key already
  settled or released was a finished call, so calling again is a new
  attempt, booked under `key#2` (then `#3`), and the ledger counts both.
  Saved results are not replayed: a replayed bad output would fail the
  same way on every rerun (the lessons job keeps its key across reruns).
- **The daily ceiling** stays on `agent_runs`, which runAgent still writes
  at full cap while a run is in flight. The ledger adds the monthly checks.
- **Overrides** from `/budget <lane> <usd>` live in `app_state`
  (`monthly-budget:<lane>`, `monthly-budget:cap`). The 80% warning claims
  `budget-warned:<lane>:<yyyy-mm>` there, so it fires once a month.

## File by file

**`shared/db/schema.ts` + `drizzle/0006_ledger.sql`.** New table only:

```
spend_ledger  id, lane_id, subject, job_id, agent_run_id, provider,
              kind (estimate|reserve|actual|release), amount_usd,
              idempotency_key, note, created_at
unique (idempotency_key, kind), index (kind, created_at)
```

**`shared/budget.ts`.** `BudgetExceeded` (with an alert key), and
`DailyBudgetExceeded` now extends it.

**`shared/config.ts`.** `budgets: { lanes, capUsd }` from the section 9
defaults, `BUDGET_LANES` (the lanes plus `reserve`).

**`shared/ledger.ts`** (new). The whole API, documented at the top:
- `reserve(deps, { lane, provider, estimateUsd, key, ... })`: checks the
  lane's budget (generation providers only) and the cap under a row lock,
  then writes a `reserve` row. Throws `BudgetExceeded`.
- `settle(deps, key, actualUsd)`, `release(deps, key)`: idempotent.
- `estimate(...)`: a quote, recorded and never counted.
- `monthSpend`, `biggestItems`, `budgetsNow`, `setBudget`,
  `claimBudgetWarnings` / `unclaimBudgetWarning`.

**`shared/agent.ts`.** runAgent checks the daily ceiling first (so a day's
stop writes nothing to the ledger), then reserves its cap under the
request's key (or a fresh one), runs, then settles at the reported cost, at
the cap for runs that never report one, or releases a run the API refused.
AgentDeps carries `budgets`.

**`stations/02-transcribe/station.ts`.** Reserves a Deepgram estimate from
the file's size (a guess at its duration), settles at the transcript's
real duration, or 0 when whisper did the work.

**`app/costs.ts`** (new), wired in `app/commands.ts`: `/budget`,
`/budget <lane> <usd>`, `/costs`. Help text gets both.

**`app/worker.ts`.** Catches `BudgetExceeded` where it caught the daily
one (defer 15 minutes, one alert a day). Housekeeping sends the 80% warnings
when the ledger has new rows.

## Tests

`tests/unit/ledger.test.ts`: over budget refuses (lane and cap); running
costs skip the lane check; idempotent reserve; settle and release math;
retry after settle is a new attempt; monthly rollover; overrides.
`tests/unit/costs.test.ts`: `/budget` and `/costs` text, setting a budget,
the 80% warning once a month, and a monthly stop that defers the story
brain. `agent.test.ts` and `transcribe.test.ts` gain ledger cases.
