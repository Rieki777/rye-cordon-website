# Design exploration, 2026-10-15

Two brand directions for the Studio upgrade (`docs/plans/2026-10-15-studio-design.md`),
built as HyperFrames HTML templates driven by JSON variables and rendered as a
transparent overlay that ffmpeg composites over the footage.

- `comparison_sheet_A-vs-B.png`: four stills of each direction.
- `templates/A-ministry/`: "The Ministry". Newsreader and Schibsted Grotesk; ivory
  #F4EDE1, ink #1E1A16, gold #B08D57; signature move: a halo drawn around the head.
- `templates/B-retreat/`: "The Retreat". Spectral and Commissioner; greige #DDD5C8 and
  #EEEAE3, ink #2A2622, plum #5B3A4C; signature move: a counter settling on 11,111.
- `templates/shared/engine.js`: the overlay engine both directions share; `gsap.min.js`
  is GSAP under Webflow's no-charge license.
- `data/`: the JSON variables for the stills and the motion samples.
- `scripts/`: how the exploration was rendered and composited (HyperFrames 0.8.160, pinned;
  `env.sh` turns off telemetry, self-update, runtime installs and remote fetches). Its
  paths point at the session's scratch folder; treat them as a record, not a tool.

Fonts are OFL, from github.com/google/fonts, with their license files beside them.
The 12-second motion samples were sent to Rye and are not kept in the repo.
