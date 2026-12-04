# Fixes round, December 2026: the ledger

One source of truth for this round. The coordinator session owns this file (branch `claude/lanes-sessions-fixes-coord-e63498`). Lanes read it and report back to the coordinator; they do not edit it.

Everything below was measured on 2026-12-04 at `0b9fd60` (origin/main, live). A measurement is a claim about that moment: re-check anything you act on.

## What Rye sent (2026-12-02, his words)

| # | His words | Lane |
|---|---|---|
| R1 | "story background not working" / "same with book, background brokne" / "also broken background" (Speaking) | 1 |
| R2 | (nav item of two emoji and an ampersand) "just change this to 'media'" | 1 |
| R3 | "button broken 'Book inspired template'" (Start from the layout in the books) | 3 |
| R4 | "I want to make this map full screen option" | 3 |
| R5 | "I get weird hedges that aren't on the boundary when I make custom boundaries." | 2 |
| R6 | "when I manually change the gate should be movable too." | 2 |
| R7 | "I want to be able to pick the land here (either manually set the boundaries or choose from one of the options we have)." (in What the land tells me) | 2 |
| R8 | "all of these need to be tested e2e they're not working well, test them all out and give a better section for adding things like houses, and custom shaped water features and custom shaped swales, healing wholes, etc..." (A row / An area / A line / A child's tree / A note) | 4 |
| R9 | "let's move this to a new area as custom features" (By ruling body) | 4, waits on Q1 |
| R10 | "the design when I'm doing it for a wedding should be as fully functional as the other design tool (including guild support, water bodies, and more)." | 5 |
| R11 | "have a 'wedding registry' tab on each item that will show it there so it's all in one place and the design details is where the guilds and such can go, and the wedding registry tab comes and goes whether they're doing an open design or doing it for a wedding (which is the main way we're building and all functions should be in the wedding process)." | 5 |
| R12 | "I want this to then also generate a beautiful reading of our love story together and how our gene keys compliment, so find some sources for this the same way ChatGPT is just able to give massive readouts of our story, we want to generate something similar, inspired by the anastasia's cannon and our love story and how we can go about co-creating our space of love together with our unique designs." | 6b, waits on Q3 |
| R13 | "I also want to see the human design charts and where we come together (what lines we complete in each other) and what lines are still open" | 6a |
| R14 | "I want this to give me a lot more practical stuff - my partner had to have CHATGPT decode this, I want this portal to do it for us and make it interactive and fun to use." | 6a |
| R15 | "let's give both names to the lines with these descriptions" (Investigator, Hermit, Martyr, Opportunist, Heretic, Role Model) | 6a |
| R16 | "too much jargon and not enough practical support for the user" (the credits block under the charts) | 6a |

## Root causes found by the scouts (hypotheses until a lane reproduces them)

- **R1.** Not missing images (all return 200). Since `61cc9f8` (2026-11-22) `client/index.html:20` gives `html` its own background, so `body`'s opaque `bg-background` (`client/src/index.css:132`) paints as a box over the `-z-10` painting of every page built on `ParallaxPage`. Night routes already work around it (`index.css:804`). Affected: `/journey`, `/book`, `/speaking`, and also `/blog`, `/blog/*`, `/resources`. No test looks at what is painted.
- **R2.** `client/src/components/Layout.tsx:23`; the `NavLabel` helper (`:88-96`) and the sr-only text (`:216-220`) become redundant.
- **R3.** `.wr-btn` is `white-space: nowrap` with wide letter spacing (`client/src/styles/wedding.css:105-132`): a 34 character label is wider than its column and is clipped. The click itself reads as sound. Other long labels share it.
- **R4.** The third map button is "See the whole land" (resets zoom, greyed when not zoomed), drawn with a fullscreen icon (`map/MapFrame.tsx:251`). No fullscreen mode exists.
- **R5, R6, R7 are one cause.** The fence is stored as fixed rows made once from the outline at creation (`shared/wedding/land.ts` `fenceDrafts`); a boundary change only clamps items to the rectangle frame (`shared/wedding/apply.ts:453-512`). The traced and edited line steps send no gate (`plan/helpers.ts` near `:1005`); the gate has no handle (`map/places.tsx`). "Draw my own" opens the corner editor when a line exists and never lets a person tap new corners (`plan/DesignStage.tsx:804-805`). The shape picker is mounted only in the design's Land tab (`plan/LandPanel.tsx:141`).
- **R8.** No script presses any of the five tools. Confirmed by reading: A child's tree is dead with an empty palette (`DesignStage.tsx:840` returns before the child branch at `:847`); A row and An area refuse anything that is not a plant and open with no default; An area is always a fixed oval; A line is forced to a path; a dead branch in `onMapItem`. Nothing can have a free drawn closed shape: items carry only `area {w,h}` or an open `path` (`shared/wedding/types.ts:204-210`).
- **R10.** One `DesignStage` for every kind. Wedding mode is already the larger. What he met: guilds are offered only once "Which plant" is chosen (`plan/ItemPanel.tsx:96`); water sits low in the wedding palette (`plan/helpers.ts:534`); a wedding gets no starters (`pages/wedding/New.tsx`).
- **R11.** Details / Land / Grow are tabs of the whole design, not of an item (`plan/StageTabs.tsx:18`). The gift fields are inline in `ItemPanel.tsx:350-370`. A per item tab strip inside `ItemPanel` is the move; the phone sheet inherits it.
- **R12 to R16.** 26 activations are computed, 8 are shown. No bodygraph drawing exists here or in village-os. No 64 key names in either repo. No language model is called by this server. Five printed sentences promise that chart data never leaves the phone (`shared/wedding/love/copy.ts:22,81,83,108`, `Charts.tsx:17-19`). Tests pin hedged wording and forbid "you" (`server/wedding/loveGeneKeys.test.ts:137-139`, `server/wedding/love.test.ts:414-419`).

## Lanes

| Lane | Work | Model | Wave | State |
|---|---|---|---|---|
| 1 site-shell | R1, R2, plus a check that a page's painting is visible | Sonnet | 1 | DONE for R1 and the nav half of R2: PR #51 merged as `af8b5e3`, live and measured by the coordinator. Follow-ups with the same session: R-9 headings, the flake. Session `local_b1ca9617-ac03-4338-bdd9-b814c19bf0a9` |
| 2 boundary | R5, R6, R7, Draw my own | Opus | 1 | running since 2026-12-04, session `local_d34ee72f-4b31-41ab-b875-d9363407600c` |
| 3 map-frame | R3 (every long label), R4 | Sonnet | 1 | running since 2026-12-04, session `local_b6dac5e9-4b05-4dbb-9b89-44ac1fc76000` |
| 4 placing | R-12 (full screen is the whole editor); R8, R9: the five tools pressed end to end, then free drawn shapes and a Custom features section (R-1) with houses, water, earthworks and the healing whole (R-2) | Opus | 2, after lane 2 lands | held on lane 2 landing |
| 5 item-panel | R10, R11 (R-5, R-6) | Opus | 2 | running since 2026-12-04, session `local_0b16cee4-850a-4279-97d6-4d32ba455b37`. Does not touch the palette: `paletteFor` and `plan/Palette.tsx` go to lane 4 whole |
| 6a charts-practical | R13 to R16, no outside service (R-4) | Opus | 1b | running since 2026-12-04, session `local_0b1bcfba-ac39-44cf-901c-da60b5bb0b85` |
| 6b reading | R12 (R-3) | Opus | 3 | held on lane 6a landing; the key is `ANTHROPIC_API_KEY` on the Railway `multiplayer-earth` service, set by Rye |
| 7 closing-proof | walks the live site as Rye did; wrote none of it | Sonnet | after each wave | not started |

## File ownership (two names on one file means named, disjoint hunks)

| File | Lane |
|---|---|
| `client/index.html`, `client/src/index.css`, `client/src/components/ParallaxPage.tsx`, `client/src/components/Layout.tsx`, `server/layoutCss.test.ts`, `scripts/a11y.mjs` | 1 |
| `shared/wedding/land.ts`, `shared/wedding/apply.ts`, `plan/ShapePicker.tsx`, `plan/corner.ts`, `plan/LandPanel.tsx`, `journey/PlaceStage.tsx`, `map/places.tsx`, `map/LandMap.tsx`, `map/model.ts` | 2 (lane 4 takes them over after lane 2 lands) |
| `plan/helpers.ts` | 2: the land and boundary steps. 5: `startLayout`, `noGifts`. 4: `paletteFor` |
| `plan/DesignStage.tsx` | 2: boundary tool and `onStart("boundary")` only. 3: none (CSS only; if a label must change, report it). 4 and 5 in wave 2 |
| `map/MapFrame.tsx`, `client/src/styles/wedding.css` | 3 |
| `plan/ToolPicker.tsx`, `plan/EditorMap.tsx`, `shared/wedding/types.ts`, `shared/wedding/steps.ts` | 4 |
| `plan/ItemPanel.tsx`, `plan/DetailSheet.tsx`, `plan/GuildSheet.tsx`, `plan/StageTabs.tsx`, `plan/ListView.tsx`, `pages/wedding/New.tsx`, `journey/newBody.ts`, `shared/wedding/starters.ts`, `circle/Registry.tsx`, new `client/src/styles/item-panel.css`; in `plan/DesignStage.tsx` the `Starting` component and the `began` line | 5 |
| `plan/Palette.tsx`, `plan/ruling.tsx` | 4 |
| `client/src/components/wedding/love/**`, `shared/wedding/love/**`, `server/wedding/love*.test.ts` | 6 |
| `server/wedding/plan.test.ts` | shared: each lane adds its own `describe` block at the end and edits only assertions its change breaks |
| `scripts/space-e2e.mjs`, `scripts/wedding-e2e.mjs`, `scripts/e2e-kit.mjs` | shared: each lane adds its own checks; lane 2 owns boundary checks, lane 3 the map frame, lane 4 the tools |

## Resources

- **Ports (measured 2026-12-04: 3026, 3153, 3307 in use by other work).** Lane 1: 3411. Lane 2: 3412. Lane 3: 3413. Lane 4: 3414. Lane 5: 3415. Lane 6: 3416. Lane 7: 3417. A lane owns its port and its own process ids and nothing else.
- **Machine (measured 2026-12-04).** Commit charge 68.5 of 91.1 GB, 2.2 GB of RAM free, 23 node processes, an Amora session running. Ceiling for this round: three writing lanes at once.
- **Machine, second measure (2026-12-04, three lanes running).** Commit charge 71.3 of 91.1 GB, 9.2 GB of RAM free, 25 node processes. Ceiling raised to four writing lanes on that measure; re-measure before a fifth.
- **Machine, third measure (2026-12-04 18:10 UTC, five sessions working).** Commit charge 80.0 of 91.1 GB, 5.1 GB of RAM free, 43 node processes. That is 88 percent of the commit limit: no further lane starts until one finishes, and an out of memory failure in any tool is the machine, not the code.
- **Disk.** 31 GB free on C; 108 git worktrees on this repository.
- **Lane 1's order now:** the `ready()` fix, then the R-9 headings (branch `claude/media-headings`), then the [land phone] failures.
- **New files this round, so two lanes never invent the same one.** Lane 6: `client/src/styles/love.css`, `scripts/love-e2e.mjs`, and its own "start the site again" and run steps in `.github/workflows/checks.yml` (lane 1 may add one step there too; whoever lands second rebases).

## Gates (enumerate `.github/workflows/`, never trust this list: one file there today, `checks.yml`)

`pnpm check`; `pnpm test` (includes the copy rules); `pnpm build`; `node scripts/a11y.mjs`; `node scripts/wedding-e2e.mjs`; `node scripts/tapmap.mjs`; `node scripts/space-e2e.mjs`. Each end to end script needs a fresh server start (five new designs an hour per address).

A lane runs: types, its own test files, the two copy rule tests, and the end to end lane that covers its change, on its own port. It does not run every script: CI runs the whole set once on the pull request. The landing bar is no worse than main.

## Landing queue

**Reordered 2026-12-04:** what is ready lands first. PR #55 (lane 5) is next, then #54, #52 and #53 as each clears its review fixes; whoever lands later rebases.

**Main is now `ac27974`** (PR #51 as `af8b5e3`, PR #56 as `6526d0c`, then PR #57). Every lane rebases on it before opening or updating a pull request.

1. Lane 1 (touches nothing the others touch).
2. Lane 3.
3. Lane 2. Lanes 4 and 5 are cut from main after it.
4. Wave 2 in the order they finish, lane 4 last of the designer lanes.

Each lane opens a pull request and does not merge. The coordinator reads CI on that exact commit, merges with a merge commit, checks the live build, then the closing-proof lane measures the behaviour on the live site.

## Rulings (append only; Rye's words in brackets)

- R-0 (2026-11-25, standing): [you don't need permission for PR's and pushes to live on my own site, build directly and freely.] Covers code and deploys on multiplayer.earth. Not money, messages, credentials or other sites.
- R-0a (2026-12-04): [Your job is just the coordinator and you'll be sending lower level lanes on the fixes (opus or sonnet depending on the tasks).]

- R-1 (2026-12-04, answers Q1): [GO with suggestions except:] and nothing said against Q1. Stands as proposed: a new palette section named Custom features that holds the ruling body picker and the free drawn things.
- R-2 (2026-12-04, answers Q2, "healing wholes"): [it's basically a miyazaki forest but where we dig a whole and add our own humanure and compost to the center so our microbiology is in the soil]. Coordinator's readings, flagged: "miyazaki forest" is the Miyawaki method (a small, very dense planting of native trees); the thing is placed as a free drawn shape with a pit at its centre; it keeps his name for it; the app names humanure and compost as what goes in the centre and gives no instructions on handling humanure (health advice stays out of this app by his earlier rule).
- R-3 (2026-12-04, answers Q3): [We can add a key I have one for Anthropic right now - tell me where to put it.] The rest of the default stands: opt in per couple, never the birth date, time or town, built last. The key goes on the Railway `multiplayer-earth` service as `ANTHROPIC_API_KEY`, set by Rye himself; no lane or coordinator handles the key's value.
- R-4 (2026-12-04, answers Q4): [Get rid of the "lens not a verdict" line and just keep to talking personally about the read and how it relates to co-creating a space of love.] The rest of the default stands: speak to the person directly, both line names on every sphere including Attraction, Core and EQ, health and money claims stay out. Coordinator's reading, flagged: this also removes the hedging sentences already on the page ("It is not my claim, and it is not advice about...", "is said to"), and the credits to Richard Rudd, genekeys.com and Ra Uru Hu stay as short attribution because he ruled on 2026-11-26 [ship the text and give a link to this site for more details.]
- R-5 (2026-12-04, answers Q5): stands as proposed. The registry tab shows on a wedding, and on an open design with a planting day (named for the planting day); hidden on an open design with none.
- R-6 (2026-12-04, answers Q6): stands as proposed. A wedding is offered the same starters a land design gets.
- R-7 (2026-12-04): [Yes at the end let's clean up worktrees and set up a skill that we always clean up our worktree when done.] Closing step of this round: a listed cleanup of this repository's worktrees (only clean ones whose commits are reachable from a pushed ref; node_modules junctions unlinked first), and a skill that makes it the last step of every lane.
- R-8 (2026-12-04): asked whether to show the Gene Keys line words hidden until now for Attraction, Core and EQ ("Sterility", "Frigidity", "Promiscuity", "Shame", "Meanness" and the like) as patterns to work with, after being told what the words are: [Yes, show them]. They are shown as the name Gene Keys gives a pattern, beside the Human Design line name and a plain, kind sentence, never as a bare label next to a person's name. Lane 6a sends the exact text for each before its pull request merges.
- R-9 (2026-12-04): [change the emoji headings to Media too]. The home page strip heading and the reel page h1 become the word Media. Sent to lane 1's session as a second small pull request cut from main, not onto PR #51.
- R-10 (2026-12-04, coordinator's ratification of a wider zone): lane 1 may edit `scripts/e2e-kit.mjs` lines 133 to 143, and add one data attribute each in `client/src/components/wedding/journey/Shell.tsx` and `client/src/pages/wedding/Enter.tsx`, for the `ready()` fix. Lanes 2, 3, 5 and 6a were told the same day.
- R-11 (2026-12-04): shown all eighteen Attraction, EQ and Core lines as they read at `44eb188` (each with its Human Design line name, the Gene Keys pattern pair such as "Sterility / Fertility", and a sentence ending in "What helps:") and asked whether to keep the wording or send edits: [Keep the wording]. PR #53 is no longer held on him.
- R-12 (2026-12-04): told that on desktop the palette sits outside the map so full screen cannot pick a new plant, and that the default was for the tools lane to make full screen the whole editor: [Yes, make full screen the whole editor]. Lane 4 owns it (the palette, the item panel and the tools reachable inside full screen on the design stage, desktop and phone). Lane 3 keeps full screen as it is for the read only maps and exposes the seam lane 4 needs.
- R-13 (2026-12-04): told the shared library page offers only "Begin from this design" as a new land design: [Yes, add a "use it in my wedding" button]. Lane 5, as a pull request of its own after PR #55 lands, through the same path as the pasted address on an empty design.

## Open questions to Rye, each with the default the build proceeds on

All six were answered on 2026-12-04; see R-1 to R-6. Kept here as asked.

- Q1. "Custom features": the coordinator's reading is a new palette section named Custom features that holds the ruling body picker and the free drawn things (R8). Default: build that.
- Q2. "healing wholes": not a term in the code or the plans. Default: a free drawn shape a person names themselves, so it covers whatever he means.
- Q3. The reading (R12) sends chart positions and the love story to a model service, which five printed promises forbid today, and needs a paid key. Default: opt in per couple, never the birth date, time or town; built last; off until Rye sets a key.
- Q4. Wording in the charts: the tests forbid "you" and require "In Human Design, ... is said to". Default: speak to the person directly, show both line names on every sphere including Attraction, Core and EQ, one short line that this is a lens and not a verdict, health and money claims stay out.
- Q5. The registry tab on an open design with a planting day. Default: the same tab, named for the planting day; hidden on an open design with no planting day.
- Q6. Starters for a wedding. Default: offer the same starters a land design gets.

## Blockers

- **Closed 2026-12-04: the flaky checks.** Fixed by PR #57 (merge `ac27974`). Kept below for the record; from now on a failure of the list view rename, the elders checks or the bare land map is real.
- **The flaky checks have a cause (found by lane 1, checked by the coordinator at `af8b5e3`).** `ready()` in `scripts/e2e-kit.mjs` lines 133 to 143 waits for a heading that is not "Opening your wedding"; the app's loading heading has been "Opening your Space of Love" since `21d8d47` (`shared/wedding/copy.ts:791`, `journey/Shell.tsx:237`, `pages/wedding/Enter.tsx:32`). So `ready()` returns on the loading screen and the next step races the page: on CI the [X desktop] list view rename and the two elders checks after it (main: 3 red in 13 runs). Lane 1's evidence: six alternating local runs, old `0b9fd60` and new `097ea17`, show none of CI's failures on either; with the CPU throttled six times the stall reproduces on the old build 4 of 6; with its patch 0 of 8 against 4 of 8. PR #51 changed no wedding chunk (built chunks compared). Fix in flight: lane 1, a pull request of its own, on a data attribute for the loading state and not on wording; it lands before anything else. The four [land phone] failures of PR #51's second attempt are not yet explained; re-measure once the fix is in. Until it lands: when ONLY these fail, re-run the failed job once.

## What the coordinator got wrong

- Briefed a scout that the nav emoji was a clapper; it is a film projector. No effect on the work.
- Lane 1 corrected two things: `/games` is a night route and so was never a clean control for the background; and with the painting visible again two blog text colours fell just under the contrast line, which it fixed in two files outside its list (`Blog.tsx`, `BlogPost.tsx`), in a commit of its own. Ratified: no other lane holds those files.
- Called PR #51's first CI failure a known flake and told Rye I would merge on a green re-run, from one sample. Attempt 2 failed 7 checks, 4 of them ([land phone]: the map never visible on a bare land design, and three that follow) outside main's failure set. Two reds in two attempts against a baseline of 2 in 12 is not explained by the flake alone. PR #51 is HELD on a paired measurement (a control re-run of main's run 46593355976 and attempt 3 on the PR in CI; old against new builds locally by lane 1). Also: a red step 13 skips steps 14 to 16, so PR #51 has never had tapmap or space-e2e run.
- Relayed a reviewer's reason for the starter defect (a hectare can pass 400 items, so several calls). Lane 5 measured: a wedding hectare starter is 84 things in two calls; the defect was real because the land changed and the notice said nothing was lost, and the many call case is a shared design over 400 things.
- Told Rye wave 1 was starting before the start calls returned. The app refused them (a turn begun by a background event cannot start sessions), so the lanes are cards until he starts them.

## Changelog

- 2026-12-04: ledger opened at `0b9fd60`. Four read only scouts reported. Wave 1 (lanes 1, 2, 3) proposed as cards for Rye to start; nothing is running.
- 2026-12-04, later: Rye started lanes 1, 2 and 3 and answered all six questions (R-1 to R-7). Lane 6a started on the second machine measure.
- 2026-12-04, later still: lane 1 reported (PR #51, `097ea17`); its new painting check failed 12 times on `0b9fd60` and passes on the fix. Rye set `ANTHROPIC_API_KEY` on the Railway service (the name was confirmed present and non empty; the value was not read out). Ruling R-8 recorded. Lane 5 started.
- 2026-12-04: PR #51 CI attempt 1 failed on the flaky check above only (211 other checks ok in that step); re-run started. Landing bar is no worse than main, and main fails this same set.
- 2026-12-04 18:10 UTC, measured in each worktree: lane 2 has PR #52 open at `f0814fa` (2 commits, clean tree, CI running, session still working); lane 6a has 2 commits at `b808fba` and 5 files in progress; lane 3 has 12 changed files and no commit (asked to commit); lane 5 has just begun; PR #51 CI attempt 2 in progress. R-9 recorded and sent.
- 2026-12-04 18:25 UTC: PR #51 attempt 2 red with a wider set. Control on main and attempt 3 started. Lane 1 asked for paired local runs ahead of its other two follow-ups.
- 2026-12-04 about 19:00 UTC: the paired CI measure came back. Control, main `0b9fd60`, run 46593355976 attempt 2: RED on the three [X desktop] flaky checks (so main fails them 3 times in 13 runs, and today). PR #51 `097ea17`, run 47390715351 attempt 3: GREEN, all 22 steps, including tapmap and space-e2e for the first time. The four [land phone] failures of attempt 2 appeared once in three attempts and not in the control; read as a slow runner, not proven (lane 1's local paired runs still owed, and the closing-proof lane looks at a bare land design on a phone). Merged on the green at that exact commit, mergeable CLEAN read in the same breath.
- 2026-12-04 about 19:10 UTC, live at multiplayer.earth, measured by the coordinator in Chrome at 1488 px wide (not by the lane that wrote it): the new build was served about 90 seconds after the merge (stylesheet `index-D3Y51XA7.css`, whose `body` rule has no background). `/journey`, `/book`, `/speaking`, `/blog`, `/resources`: `body` computed background transparent, the `[data-painting]` element present with its image set; the first three also seen in screenshots with the painting showing. Nav reads Home, Games, Space of Love, Story, Media, The Book, Speaking. `/games/wedding` keeps its own paper ground (`.wr` rgb(251, 246, 234)). Not measured live: a phone width, a blog post page, the 404 page; those go to the closing-proof lane.
- 2026-12-04 about 19:25 UTC: lane 1 reported the cause of the flake and cleared PR #51 by measurement. The coordinator's hypothesis (something on the design stage keeps the List button moving) was wrong; the helper was returning on the loading screen. Recorded here at the same prominence as the guess.
- 2026-12-04 about 19:50 UTC: lane 1 opened PR #56 at `13a2899` for R-9 (home strip h2, reel h1 desktop and phone, the `/reel` tab title now "Media | multiplayer.earth", which is one line Rye may reverse; the single emoji on filter chips and cards left alone). Diff read by the coordinator: 5 files, +7 -11, as described. CI running. Lane 1 also showed the [land phone] failures are the same `ready()` race plus a slow map under CPU starvation (map visible 0.6 s unthrottled, up to 9.7 s at 12 times, times out at 16 times), and no app defect; told to open one pull request with the marker based `ready()` and longer budgets on two waits in `scripts/wedding-e2e.mjs` (near 204 and 1251). All four other lanes now have pull requests open (#52 boundary, #53 charts, #54 map frame, #55 item panel); none has sent its report yet, so none is reviewed.
- 2026-12-04 about 20:15 UTC: PR #56 green on `13a2899` (run 47405113342, all 22 steps), merged as `6526d0c`, new build served about 80 seconds later. Measured live by the coordinator in Chrome: `/reel` tab title "Media | multiplayer.earth", one visible h1 "Media"; the home page strip h2 "Media"; the projector and scroll pair appears nowhere in either page's text. R-9 DONE. At the same moment: PR #52 `f0814fa` and PR #55 `dcc161f` green; PR #53 `44eb188` running; PR #54 `2de4ea4` red (being read).
- 2026-12-04 about 20:30 UTC: lane 1 opened PR #57 at `d2efecd` (the `ready()` fix: `data-opening` on the loading state in `Shell.tsx` and `Enter.tsx`, `ready()` waits for a heading and no such element, the wording kept as a second guard, a unit test that pins the marks). Its proof at 6 times throttle: original 4 of 8 returned on the loading screen; the fix 0 of 8; the fix on a build without the mark 0 of 4 (the wording guard holds); mark only on a build without the mark 2 of 4. One clean full wedding-e2e run, 214 of 214. Told to add 30 s budgets on two waits (near `wedding-e2e.mjs` 204 and 1251) to the same pull request and report CI. Known gap, accepted: `New.tsx` `LayingFallback` is a third loading screen with no mark; no script calls `ready()` on it, and lane 5 holds that file.
- 2026-12-04 about 21:00 UTC, the review round. Four reviewers that wrote none of the code read PRs #52 to #55 against the briefs; a trial merge of all five open branches in queue order (57, 54, 52, 55, 53) was clean (`git merge-tree`, no worktree touched).
  - **PR #54 (lane 3) at `801186a`: FIX FIRST.** The CI stall is a blocked main thread on one page, not a moving button and not a slow machine (no "not stable" retry line; other lanes in the same browser ran normally); lane told to measure long tasks on open, zoom and close before any budget is set, to make the page behind inert (Tab escapes the overlay), and to settle native full screen on desktop (the item panel would be hidden by the top layer; recommended: the overlay everywhere). Clipping fix and check sound. For Rye: on desktop the palette is outside the frame, so full screen cannot pick a plant; default, lane 4 makes full screen the whole editor.
  - **PR #55 (lane 5) at `dcc161f`: MERGE AFTER THREE FIXES.** Confirmed: the starter screen unmounts after the first batch of a large starter, so a later failed batch leaves a partial layout and no word. Also a starter's young garden plants start closed to guests in a wedding; the guild pointer promises a guild some plants do not have. Parity table asked for. Two new files ratified (`journey/WeddingStarters.tsx`, `journey/StarterPicture.tsx`).
  - **PR #53 (lane 6a) at `44eb188`: MERGE AFTER FOUR FIXES.** Tables (9 centers, 64 gates, 36 channels), type and authority, the together logic, privacy and the rewritten tests confirmed. To fix: gate tap targets and 7px numbers on a phone; a gate in several channels names only one; a "you" on the partner's chart; two generic "try this" lines. The 18 Attraction, EQ and Core lines extracted for Rye (R-8).
  - **PR #52 (lane 2) at `f0814fa`: FIX FIRST.** Undo reverts the other partner's edits made in between; a line with no inside (collinear, sliver, self crossing) drags everything to one point and is not refused; a promised fence tree row on a small land is laid over the hedge with one tree per meter; the sentence is re-simulated without claims and can be untrue, and removals can go unsaid; a generated row moved by hand is pulled back, even by a gate drag; no undo for a shape picked in "What the land tells me". Claims, read only opening, determinism, Draw my own and the gate handle sound.
  - All findings are from reading; each lane reproduces before fixing and may refuse one with evidence.
- 2026-12-04 about 21:25 UTC: PR #57 green on `ec6f747` (run 47417293599, all 22 steps), mergeable CLEAN read in the same breath, merged as `ac27974`. New build served about 80 seconds later; `/health` ok, `/`, `/games/wedding`, `/space`, `/w/new` answer 200. The `data-opening` attribute was not looked for in the served lazy chunks (no reader sees it; CI is its proof). All four lanes told main moved. Open PR heads at that moment, all green on their own stale bases: #52 `f0814fa`, #53 `44eb188`, #54 `801186a`, #55 `dcc161f`; each is back with its lane for the review fixes.
- 2026-12-04 about 21:50 UTC: lane 5 pushed its review fixes to PR #55 at `42faa77` (a starter run kept in a small store until its last call lands, with three honest notices and Finish, Start again, Keep; the young garden a gift in a wedding; the guild pointer promises only what is true and says when a plant has no guild; focus sent to details when the registry tab goes; land tied to the ground keeps its own size and line). Its checks on that head: types clean, vitest 2191 passed in 59 files, build, wedding-e2e 222 of 222, space-e2e 91 of 91. Asked to rebase on `ac27974` now; the fix delta is with an independent reviewer. Parity table received (kept in the lane's notes file `lane-5-item-panel-parity.md`).
- Open gaps from lane 5's parity table, routed: ruling tags start off in a wedding (`ruling.tsx` reads `plan.kind`, which a wedding never has) to lane 4; palette order (Food forest 5th in a wedding, Water 6th in both) to lane 4; "Its small gifts" in `wordsFor` to lane 4; the library page offers only "Begin from this design" into a new land design, with no "use it in my wedding", for Rye; a stopped starter run is forgotten on reload, accepted unless Rye says otherwise.
- 2026-12-04 about 22:10 UTC: R-11 recorded and sent to lane 6a with the new order (rebase now; it lands when green; its fix delta since review is `44eb188..d63f42b`, 12 files, not yet described to the coordinator). The second reviewer of lane 5's delta (`dcc161f..42faa77`) confirmed one defect: while a starter run holds the starting page, "Start from the layout in the books" appends a second layout and "Start with bare land" does nothing; sent back with three small items. Accepted without change: two partners starting starters within seconds; a lost reply on an `item.addMany` past 400 items duplicating that batch.
- 2026-12-04: R-12 recorded; lane 3 asked to expose a seam in `MapFrame` for it.
- 2026-12-04 about 22:45 UTC: lane 6a pushed PR #53 at `a5ea708`, rebased on `ac27974` (175 tests, love-e2e 31 of 31; the eighteen ruled sentences unchanged by its own file comparison; on the drawing only the nine centers are tappable and gates are 44px buttons under a chosen center; gate numbers 10.1px at 390px; a test over 119 skies fails on a stray "you" on the partner's chart). Lane 5 pushed PR #55 at `2550b4f`, rebased on `ac27974` (2196 tests, wedding-e2e 222 of 222, space-e2e 91 of 91; the two other starting choices disabled while a run is held; a 45 s limit on a starter call inside its own files; honest notices; tied land says what will be laid). CI running on both; one watcher each.
- Lane 5's recommendation, not done and recorded as a follow-up for whoever next touches the sender: let `store.tsx` `act(step, opts?)` pass `{ timeoutMs }` to `call()`, which already supports it (`api.ts` about 27 to 29), so every step can stop waiting properly instead of each caller wrapping its own. Lane 5 also saw `pnpm build` crash once after the client bundle with a Windows libuv assertion and pass on a rerun: on this machine a build's exit is not proof; the served assets are.
- PR #53 and PR #55 share no file. Both go green on the same base, so the second to merge has no CI on the composed tree: accepted for this pair only (charts against the item panel), with main's own run after each merge read as the composed proof. PRs #52 and #54 overlap #55 in `DesignStage.tsx` and the end to end scripts and get an update from main and a fresh CI run before they merge.
