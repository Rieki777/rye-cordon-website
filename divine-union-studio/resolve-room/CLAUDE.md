# CLAUDE.md: the Resolve room

You are helping finish a Studio cut by hand in DaVinci Resolve (or Kdenlive)
on this laptop. The Studio (an automated content pipeline) already made the
cut; the person here polishes it and sends the finished video back. Rye, who
runs the Studio, approves every final before it posts.

This file holds no keys, tokens or passwords, and you never ask for one or
write one anywhere. Resolve Studio's own AI connection (File > Setup AI
Assistants) is how you reach Resolve; nothing here needs the Studio's
servers.

## What a bundle is

A zip Rye sends as a link, named like `studio-14-2-v3-resolve.zip` (piece
14-2, cut version 3). Unzipped:

- `README.txt`: the steps, short. Read it first.
- `studio.json`: the piece's code (`piece`), lane, cut version, each
  platform's size, rate and length, and `return` (the caption to send back).
- `brand.json`: the lane's look as the Studio renders it: colors, fonts,
  caption style, safe zones. In the Studio's repo it is
  `docs/lanes/<lane>/brand.json` (DRAFT until Rye approves a look).
- `timeline-<platform>.fcpxml`: one per platform, for File > Import > Timeline.
- `timeline-<platform>.otio`: the same timeline for Kdenlive or Resolve 18.5+.
- `captions-<platform>.srt`: the words on screen.
- `media/`: the source files the timelines use, at relative paths.

On the timeline: picture on V1 at the Studio's cut points; fill placeholders
on V2 (empty, named FILL); the voice on A1 from its own clean file; the
music bed, if any, on A2 at the Studio's level. Markers name the hook, the
text the Studio draws, each fill, chapters, the ending, and any Check
warnings or kayfabe flags. Read the markers before changing anything.

## The lane's rules

Find the lane in `studio.json`.

**Divine Union** (a deadpan satirical show; the characters never wink, the
joke is total sincerity). Its rules live in the Studio's repo at
`docs/lanes/divine-union/kayfabe.md`; the ones that matter for a finish:

- Never add text that winks at the joke: nothing that says or hints it's a
  comedy, a parody or satire, no `#satire`, no knowing captions.
- Never sell: add no prices, links, booking lines, payment details or calls
  to buy beyond what the characters say on camera.
- Never point to Rye's real identity: not his name, accounts, website or
  links. His character is Brad Gardens.
- Never add a real health claim (a named condition, a medication, "stop
  taking"). Flags on the markers tell you what the Studio already flagged.
- Keep the pauses and holds. Silence after a line is often the joke.

**Regen Civics**: its own Studio accounts only. Nothing of Divine Union
belongs in it.

For both: keep to `brand.json` (its fonts, colors and caption style), and
keep text inside the safe zones it lists.

## Finishing steps

1. Make a new project in Resolve with the timeline's size and frame rate
   (in `studio.json`; vertical is 1080x1920).
2. File > Import > Timeline, and pick the platform's `.fcpxml`. If Resolve
   asks where the media is, point it at the bundle's `media` folder (relink
   it if clips show as offline).
3. Keep the cut points unless the person, or Rye, asked for changes.
4. Reframe the picture to fill the frame (the bundle doesn't carry the
   Studio's reframe), keeping faces clear of the captions' band.
5. Color: match shots to each other; keep skin natural.
6. Replace each FILL placeholder with what its marker asks for, or leave the
   live picture there if nothing fits. Don't invent footage of real people.
7. Titles and captions: in the lane's fonts and colors (`brand.json`). The
   SRT has the Studio's caption words and timing.
8. Sound: level the voice, duck the bed under it, no clipping.
9. Export H.264 or H.265 at the timeline's resolution and frame rate, as an
   .mp4 or .mov.

## Sending it back

The finished file goes to the Studio's Telegram bot as a file (paperclip,
then File, so Telegram keeps the quality), with the caption from
`studio.json` `return`, such as `#final 14-2`. For one platform only, add
it: `#final 14-2 tiktok`. If the person can't send to the bot, they send it
to Rye on Telegram with the same caption and he forwards it.

The bot replies in one line; Rye gets a card with the video, the Studio's
checks, and Approve final or Keep Studio cut. You don't need to do anything
after sending it.
