# Kickoff prompt for Claude Code

Copy everything below the line into a fresh Claude Code session opened in
the `divine-union-studio` directory (after unzipping the starter kit there
and running `git init`).

---

Read CLAUDE.md, then PLAN.md, then docs/contract.md and docs/kayfabe.md in
full before doing anything else.

This is a new repo for a content pipeline. It is fully separate from ReGen
Civics: new Railway project, new Telegram bot token, new R2 bucket, no
shared code, no shared credentials. If you catch yourself reaching for
anything from that repo, stop.

Your job this session is planning only. Do not write implementation code.

1. Run the brainstorming skill against PLAN.md. Surface every ambiguity,
   missing decision, or risk you would need resolved before building v1.
   Group them into: decisions only I can make, decisions you can make with
   a stated default, and things that are fine as written. Ask me the first
   group in one batch. Do not ask one at a time.

2. Once I have answered, run the writing-plans skill to produce
   docs/plans/2026-09-27-v1-pipeline.md covering exactly the v1 scope in
   PLAN.md section 5. Bite-sized TDD tasks with exact file paths, complete
   code, exact commands, and expected output. Every acceptance test in
   PLAN.md section 6 must map to a named test file. Mock every external
   API (Telegram, Drive, Deepgram, Anthropic, Upload-Post) behind a thin
   client interface so tests run offline. Never mock the contract
   validator.

3. Run /plan-ceo-review on that plan and fix what it flags.

4. End with a Handoff Breakdown table (YOU / CLAUDE CODE / WAITING ON YOU)
   listing every env var and account I need to create before execution can
   go end to end, with the exact place to get each value.

Constraints to carry into the plan:
- TypeScript, Node 22, pnpm, Drizzle on MySQL, grammY, zod for the
  contract, vitest for tests.
- Budget caps (maxTurns, maxBudgetUsd) are required parameters on every
  Agent SDK call. Fail the build if a call site omits them.
- All status transitions go through shared/status.ts.
- Fail loudly to Telegram on any station error. No silent catches.
- Parallel work in separate git worktrees.
- Keep CLAUDE.md under 150 lines. Deep context goes in docs/.
- No em-dashes in anything that reaches me. American spelling.

When the plan is approved I will open a second session and run
executing-plans. Do not start executing in this one.
