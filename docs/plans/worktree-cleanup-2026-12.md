# Worktree cleanup, December 2026: the list

## Second pass (R-31): done 2026-12-06 21:27 UTC on Rye's yes; every ASK row removed, one empty `jovial-ritchie` folder left held open by a process; C: free 41.3 to 52.5 GB.

Measured 2026-12-06 20:51 UTC

Rye: [also as a rule lets clean up old worktrees.] 19 worktrees were registered at the time of measuring. Already done without asking, because they were the coordinator's own finished work: the ten archived lane worktrees from this round, and the scratch worktree `revert70`.

| Do | Folder | What it is | What it holds that git does not |
|---|---|---|---|
| ASK: archive the session, then remove | `jovial-ritchie-f17462` | session "multiplayer.earth: 3 fresh QA passes", PR 34 merged, last active 2026-11-27 | nothing (clean, merged) |
| ASK: archive the session, then remove | `space-of-love-walk-822d26` | session "Space of Love: walk it end to end", PR 37 merged, last active 2026-11-26 | nothing (clean, merged) |
| ASK: archive the session, then remove | `wedding-rite-2de556` | session "Vedic Civilization Wedding Rite (design and build lead)", PR 25 merged, last active 2026-11-27 | nothing (clean, merged) |
| ASK: remove (R-22 said leave for now) | `agent-a6ab1ea6383351136` | subagent worktree, no session, 2026-11-25 | `e2e-failures/`: one 84 KB failure screenshot |
| ASK: remove (R-22) | `agent-a7e76f5cff27e9d14` | subagent worktree, no session, 2026-11-25 | `.tmp-pw/`: 18 files, 2.5 MB of test screenshots and a scratch script |
| ASK: remove (R-22) | `agent-ac7aa6bfd438559ea` | subagent worktree `lane-c1`, no session, 2026-11-25 | `.scratch/`: 40 files, 59 MB of crops, a server log and scratch scripts |
| ASK: remove (R-22) | `agent-ac76e5b51284d4503` | subagent worktree, branch pushed, 2026-10-15 | 740 uncommitted added lines in `divine-union-studio/package.json` and its lockfile (2026-10-31): dependency additions a reinstall can redo |
| ASK: delete (R-22) | `agent-a14b62f39708f6937` | not a worktree any more (its git record is gone), September and October | nothing: all 180 files outside `node_modules` are already in git's history, byte for byte |
| ASK: delete (R-22) | `srv3240.log` | a stray 41-byte log: "Server running on http://localhost:3240/" | nothing |
| KEEP | `rye-cordon-website` | the main checkout, PR 2 open, 25 changed files | in use |
| KEEP | `multiplayer-earth-overhaul-1c6dea` | session "multiplayer.earth website overhaul", active today | in use, 1 changed file |
| KEEP | `city-of-light-art-acc444` | session "City-of-light background mockups", PR 32 still open | clean, but its PR is open |
| KEEP | `lane4-tools-a7556d`, `fix-s-server-limits-25b982`, `fix-w2-site-pages-b5624c`, `lanes-sessions-fixes-coord-e63498` | lanes working now, and this coordinator | in use |


Measured 2026-12-05 04:31 UTC by the coordinator session, for Rye's yes (ruling R-7 in `fixes-2026-12-ledger.md`). Nothing has been removed.

## What was done (2026-12-05 20:37 UTC)

Rye said yes on 2026-12-05 (R-19 in the ledger). All 97 REMOVE rows below were removed: 114 registered worktrees became 17. No row was left or refused. No branch was deleted: 251 local branches before and after. 15.2 GB of disk came back (free space 28.5 GB to 43.7 GB), in about 40 minutes.

How it went on this machine, which the list's rule did not foresee: `git worktree remove` (no force, on a worktree measured clean a moment before) unregistered each worktree, deleted most tracked files, and then failed with "Directory not empty" on `node_modules`, every time. Each leftover folder, by then no longer a worktree, was deleted with `rd /s /q`, which removes a link itself and never what it points at. Each row was measured again first: the same commit as listed, nothing changed or untracked, `node_modules` not a link.

Still on disk: the 14 KEEP rows and the 3 LOOK rows below; and two things that were never registered worktrees and so were never on this list: the folder `agent-a14b62f39708f6937` (dated September and October, with a `.git` file pointing at a worktree record that no longer exists and a `divine-union-studio/node_modules` inside it) and a stray file `srv3240.log`. Both are left for Rye to say.

## What is on disk

114 git worktrees of this repository. 97 can be removed, 3 need a look first, 14 stay.

## The rule

- Removing a worktree removes a folder. It does not delete a branch or a commit: every branch named below stays in the repository, so committed work cannot be lost this way.
- The only thing a removal can lose is a file that was never committed. So a worktree with changed or untracked files is never removed here, and `git worktree remove` is run without force, so git itself refuses if I am wrong.
- A worktree a session is using stays until that session is archived in the app.
- Files git ignores (`node_modules`, `dist`, failure screenshots, any local `.env` copy) go with the folder. Nothing in these old worktrees is known to be the only copy of something wanted; say if one is.
- None of these has `node_modules` as a link to a shared folder (measured: 77 real folders, 37 with none), so removal cannot reach into another worktree's packages.
- Branches are not deleted in this pass. Class D below is the list to read before any branch is ever deleted.

## Classes

- A: the commit is already in main.
- B: the commit is not in main by ancestry, but every patch on it is (it was landed in another form).
- C: the branch is pushed to GitHub.
- D: commits that exist only on this machine. Most are earlier forms of work that did land (the commons, the family grove, wild neighbors, settlements and so on); two are long branches from November (`claude/wp-1.7-review`, 242 commits, 4 of them not in the studio branch either; `claude/qa-e2e`, 424 commits, all of them already in the studio branch by content).

## The list

| Do | Folder under `.claude/worktrees/` | Branch | At | Last commit | Why |
|---|---|---|---|---|---|
| REMOVE | `agent-ad74ca8515b6e8c0c` | `claude/speaker-kit` | `0e3ebe9` | 2026-11-22 | A: merged into main |
| REMOVE | `agent-aeae4f42e2ac61fd3` | `claude/builder` | `c381c46` | 2026-11-22 | A: merged into main |
| REMOVE | `agent-a18e034e4f08866c1` | `lane-art5` | `a5f21f5` | 2026-11-26 | A: merged into main |
| REMOVE | `agent-a000281be04bbc460` | `lane-g` | `8d7507c` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a07a6d3a580aab1b9` | `lane-e` | `c2578e3` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a0b264b98a03938db` | `fix-shell` | `8e8f27b` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a13cfdcf6d3dd976e` | `worktree-agent-a13cfdcf6d3dd976e` | `6375491` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a18dedea0cb1d7ac9` | `fix-copy` | `2691eab` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a23bfe7fd28768cb4` | `fix-rite` | `a57634a` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a2b9983989336fe66` | `lane-d` | `a49ba34` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a2edf2715730d2751` | `lane-j` | `de6d9ad` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a389a8aa0db6385f4` | `lane-q` | `05a4069` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a434a4342258231fc` | `lane-o` | `c0d9ca1` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a4790dce618b8c6d6` | `lane-sh` | `a0382fe` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a487ba2cd0e550cff` | `lane-u` | `aa0af89` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a4f24cce622d8be7c` | `lane-p` | `a4aa344` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a5e161cfe6499fe32` | `worktree-agent-a5e161cfe6499fe32` | `f3e1cbe` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a61b63c2fab9b51f1` | `lane-h` | `2f55dd4` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a719e1fdf2d63d104` | `worktree-agent-a719e1fdf2d63d104` | `66a1eb2` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a75b3dff90f40b881` | `worktree-agent-a75b3dff90f40b881` | `50a7672` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a7863db796971eb4d` | `worktree-agent-a7863db796971eb4d` | `95eb9a6` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a789c489884091106` | `worktree-agent-a789c489884091106` | `d0d5342` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a78b19540ae504233` | `lane-c2` | `01a636d` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a78db1c6ba3de49c3` | `lane-ph` | `fd8a899` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a87f7e92bc9fb5350` | `lane-l` | `866b763` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a885505d5e8530ae0` | `lane-v` | `755dd96` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a961fcfc9c248fe04` | `lane-s` | `ad9e9c4` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a9c55dc62ac0a9ad7` | `lane-w` | `410675f` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a9e623d920a180666` | `fix-design` | `a4b3fb8` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a9ed9442ea0853395` | `worktree-agent-a9ed9442ea0853395` | `c9413e3` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-aa95001acc4756b85` | `worktree-agent-aa95001acc4756b85` | `ab96c8b` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-ab6fd0b30a26f2704` | `lane-sec` | `22384b6` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-ab8cecffef5b53573` | `lane-f` | `c1a0e5f` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-aba1a585cf3af1a23` | `lane-r` | `44901d7` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-abc02cf161a6d8e3e` | `worktree-agent-abc02cf161a6d8e3e` | `c96d426` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-ac51ba9147c896b06` | `worktree-agent-ac51ba9147c896b06` | `d639e8e` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-ac65af61268f9eae1` | `lane-k` | `513384a` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-ad08e5da38ec51b7c` | `worktree-agent-ad08e5da38ec51b7c` | `af15b86` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-ad744b95b180419a9` | `worktree-agent-ad744b95b180419a9` | `937c935` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-adebd7d0cde653e09` | `lane-w3` | `4e8323d` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-af285bdd77d0c6511` | `lane-m` | `4286286` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-af30cdf68709b719f` | `lane-t2` | `bd08911` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-af49411cafe1dbcb2` | `worktree-agent-af49411cafe1dbcb2` | `d92ce5d` | 2026-11-25 | B: every patch already in main |
| REMOVE | `agent-a064ff6461460cc59` | `worktree-agent-a064ff6461460cc59` | `546abfe` | 2026-11-26 | B: every patch already in main |
| REMOVE | `agent-a11853f01fed3e86b` | `worktree-agent-a11853f01fed3e86b` | `605873c` | 2026-11-26 | B: every patch already in main |
| REMOVE | `agent-a24acd59b100ec9bc` | `worktree-agent-a24acd59b100ec9bc` | `1164e47` | 2026-11-26 | B: every patch already in main |
| REMOVE | `agent-aa8249337b31cbc4c` | `worktree-agent-aa8249337b31cbc4c` | `8983915` | 2026-11-26 | B: every patch already in main |
| REMOVE | `agent-a065e7a37df9e2dfe` | `claude/wp-k-absurd-tell` | `e97eede` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a135d567889587e1f` | `claude/wp-0.3-ledger` | `e78719f` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a2bbea34ecbb8231e` | `claude/wp-0.7-memory` | `9785ee9` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a3498c98ff205be04` | `claude/wp-0.6-providers` | `cf32eeb` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a3ea2adcd9d24eff8` | `claude/wp-0.8-stations` | `2d75a02` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a3ebbddd6fe20d05e` | `claude/wp-1.1-drop` | `5002b6a` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a5aabf4bfd59e68dc` | `claude/wp-1.2-orders` | `c2e67f8` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a9b28b6eb8bae51ce` | `claude/wp-0.5-roles` | `a6799e2` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a9c2c97e78629c1b6` | `claude/wp-0.4-gates` | `065f052` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-aac13020daac85f85` | `claude/wp-1.3-enhance` | `686aa9d` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-ac2d5cfe8bf46a96c` | `claude/wp-0.1-lanes` | `1882624` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-ac6ac031aae4c7644` | `worktree-agent-ac6ac031aae4c7644` | `91a4535` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-aced8df4703615884` | `claude/wp-l-seeds-merge` | `2329374` | 2026-11-17 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a2c01c47d85855c93` | `claude/wp-1.4-direct` | `7659a13` | 2026-11-18 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a404fce2d424a12c1` | `claude/wp-1.5-render` | `2d46d82` | 2026-11-18 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a7dce61882f5e42f8` | `claude/wp-1.7-redo-reopen` | `9f6e93d` | 2026-11-18 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a22db7489a1917f95` | `claude/fix-flow` | `65218dc` | 2026-11-19 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a2a0c44c9c04c199c` | `claude/wp-1.6b-package` | `025ef10` | 2026-11-19 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a5c98be823b7bcc17` | `claude/fix-money` | `d721b1e` | 2026-11-19 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a89ff85bf49a5d40f` | `claude/fix-ops` | `efebd25` | 2026-11-19 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-aa48800bb89308b02` | `claude/fix-review-ux` | `b89a1c9` | 2026-11-19 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-aa6cc231ac64681f6` | `claude/wp-1.7-renders-source` | `342cd5e` | 2026-11-19 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-ae45a07ae06d280c2` | `claude/fix-kayfabe` | `eeb1dcd` | 2026-11-19 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a0382187e4a81d0fd` | `claude/wp-l-rye-fold` | `884d53d` | 2026-11-22 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a05ee51ffab206964` | `claude/wp-beds` | `a6f11ef` | 2026-11-22 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a34b66c423dd24fde` | `claude/wp-decisions` | `f0b009b` | 2026-11-22 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a94ac2e2137808d69` | `claude/wp-digest` | `d00dced` | 2026-11-22 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-abe828d457c658b3b` | `claude/wp-du-launch` | `a348f17` | 2026-11-22 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-ac89d0cd15e261a09` | `claude/wp-hand-posting` | `e098bdb` | 2026-11-22 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a93416bc84a7b1dfd` | `claude/wp-resolve-export` | `0ac7349` | 2026-11-23 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-ab1cc76426e3e9b1a` | `claude/wp-blender` | `3e7c34f` | 2026-11-24 | C: branch is on GitHub (origin/claude/divine-union-starter-kit-xc4lb4) |
| REMOVE | `agent-a50b3432e93aae212` | `claude/wp-1.7-review` | `038126a` | 2026-11-17 | D: 242 commits only on this machine; the branch is kept |
| REMOVE | `agent-a121b46f39bffcad4` | `claude/qa-e2e` | `065b8f6` | 2026-11-19 | D: 424 commits only on this machine; the branch is kept |
| REMOVE | `agent-a04bc8fe327c5606b` | `worktree-agent-a04bc8fe327c5606b` | `c27602b` | 2026-11-25 | D: 1 commits only on this machine; the branch is kept |
| REMOVE | `agent-a1d55730e381aab41` | `worktree-agent-a1d55730e381aab41` | `9b85e4c` | 2026-11-25 | D: 2 commits only on this machine; the branch is kept |
| REMOVE | `agent-a2b039bfe2e1f2409` | `worktree-agent-a2b039bfe2e1f2409` | `51fb084` | 2026-11-25 | D: 1 commits only on this machine; the branch is kept |
| REMOVE | `agent-a4599bf8279e89f9d` | `worktree-agent-a4599bf8279e89f9d` | `1f6526c` | 2026-11-25 | D: 1 commits only on this machine; the branch is kept |
| REMOVE | `agent-a560d67f61546da8a` | `lane-j2` | `0d93606` | 2026-11-25 | D: 1 commits only on this machine; the branch is kept |
| REMOVE | `agent-a5809423faaefe173` | `lane-p-commons` | `807f57a` | 2026-11-25 | D: 1 commits only on this machine; the branch is kept |
| REMOVE | `agent-a7309604459350571` | `worktree-agent-a7309604459350571` | `2b38a73` | 2026-11-25 | D: 1 commits only on this machine; the branch is kept |
| REMOVE | `agent-aa82a86e4029e59a5` | `worktree-agent-aa82a86e4029e59a5` | `743b5ba` | 2026-11-25 | D: 1 commits only on this machine; the branch is kept |
| REMOVE | `agent-ac832fa91746674cf` | `lane-n` | `165b5f0` | 2026-11-25 | D: 1 commits only on this machine; the branch is kept |
| REMOVE | `agent-ae81f9a8e6281cb65` | `worktree-agent-ae81f9a8e6281cb65` | `b5c6d3b` | 2026-11-25 | D: 1 commits only on this machine; the branch is kept |
| REMOVE | `agent-a1d47bd30a9f0302e` | `worktree-agent-a1d47bd30a9f0302e` | `1de16e0` | 2026-11-26 | D: 1 commits only on this machine; the branch is kept |
| REMOVE | `agent-a2ca07fd675ca04d5` | `worktree-agent-a2ca07fd675ca04d5` | `92c4e5f` | 2026-11-26 | D: 2 commits only on this machine; the branch is kept |
| REMOVE | `agent-a4034641e66e3c469` | `worktree-agent-a4034641e66e3c469` | `5620ade` | 2026-11-26 | D: 1 commits only on this machine; the branch is kept |
| REMOVE | `agent-a45720d59b7b4ca95` | `worktree-agent-a45720d59b7b4ca95` | `0649a54` | 2026-11-26 | D: 2 commits only on this machine; the branch is kept |
| REMOVE | `agent-a5ad03385060e70b6` | `worktree-agent-a5ad03385060e70b6` | `044662a` | 2026-11-26 | D: 1 commits only on this machine; the branch is kept |
| REMOVE | `agent-ab95d4df172ca9ee1` | `worktree-agent-ab95d4df172ca9ee1` | `185e669` | 2026-11-26 | D: 2 commits only on this machine; the branch is kept |
| REMOVE | `agent-afbb6dd36193bfdf3` | `worktree-agent-afbb6dd36193bfdf3` | `58f0a31` | 2026-11-26 | D: 1 commits only on this machine; the branch is kept |
| LOOK | `agent-a6ab1ea6383351136` | `worktree-agent-a6ab1ea6383351136` | `b880660` | 2026-11-25 | 1 file not tracked by git; git will refuse to remove it without force |
| LOOK | `agent-a7e76f5cff27e9d14` | `worktree-agent-a7e76f5cff27e9d14` | `a90d4d3` | 2026-11-25 | 1 file not tracked by git; git will refuse to remove it without force |
| LOOK | `agent-ac7aa6bfd438559ea` | `lane-c1` | `df78cb1` | 2026-11-25 | 1 file not tracked by git; git will refuse to remove it without force |
| KEEP | `agent-ac76e5b51284d4503` | `worktree-agent-ac76e5b51284d4503` | `1147014` | 2026-10-15 | 2 changed files not committed |
| KEEP | `rye-cordon-website` | `claude/divine-union-starter-kit-xc4lb4` | `3b0c6f2` | 2026-11-25 | in use: the main checkout, PR 2 open |
| KEEP | `city-of-light-art-acc444` | `claude/city-of-light-style-b` | `7c3c233` | 2026-11-26 | in use: an earlier session, PR 32 open |
| KEEP | `jovial-ritchie-f17462` | `claude/qa-deep-fixes` | `f4ac628` | 2026-11-26 | in use: an earlier session |
| KEEP | `space-of-love-walk-822d26` | `claude/space-of-love-walk-locations` | `fc3a971` | 2026-11-26 | in use: an earlier session |
| KEEP | `wedding-rite-2de556` | `claude/e2e-no-live-writes` | `7af92d0` | 2026-11-26 | in use: an earlier session |
| KEEP | `multiplayer-earth-overhaul-1c6dea` | `claude/dao-course` | `2f6b0a5` | 2026-11-30 | in use: an earlier session, 1 changed file |
| KEEP | `heuristic-einstein-789e80` | `claude/lane-2-followups` | `8e6fe31` | 2026-12-04 | in use: lane 2 session |
| KEEP | `lane4-tools-a7556d` | `claude/lane4-shapes` | `c8ba6eb` | 2026-12-04 | in use: lane 4 session, still working |
| KEEP | `lane5-item-panel-093dd7` | `claude/r13-shared-into-wedding` | `8f5fc1d` | 2026-12-04 | in use: lane 5 session |
| KEEP | `lane6a-charts-a8b02b` | `claude/lane6b-reading` | `80835a0` | 2026-12-04 | in use: lane 6 session |
| KEEP | `lanes-sessions-fixes-coord-e63498` | `claude/lanes-sessions-fixes-coord-e63498` | `f411dd0` | 2026-12-04 | in use: this coordinator session |
| KEEP | `priceless-turing-8be178` | `claude/priceless-turing-8be178` | `ae6c527` | 2026-12-04 | in use: lane 3 session |
| KEEP | `stoic-hofstadter-3019f4` | `claude/e2e-ready-loading` | `ec6f747` | 2026-12-04 | in use: lane 1 session |
