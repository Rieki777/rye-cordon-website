# The Resolve room: finishing Studio cuts by hand

For the laptop where Studio cuts get finished by hand (Mac or Windows). The
Studio makes every cut itself; this is for the ones you want to polish:
color, titles, a better reframe, a tighter beat. You open the Studio's cut
in DaVinci Resolve, finish it, and send the finished video back. Rye still
approves it before it posts.

## 1. Install DaVinci Resolve

The free version opens Studio bundles and exports finished videos. That is
all you need.

1. Download DaVinci Resolve from Blackmagic Design's website (the free one,
   not Studio, unless you've bought Studio). Mac and Windows both work.
2. Install it and open it once. It may ask for a project library: the
   default is fine.

## 2. Optional: let Claude help in Resolve

Resolve Studio 21.1 and later (the paid version) has a built-in way to
connect an AI assistant. Blackmagic's guide says it connects to Claude and
Claude Code. You don't need this to finish a cut.

1. Install Claude Desktop or Claude Code on the laptop.
2. In Resolve Studio, open **File > Setup AI Assistants** and follow its
   steps to connect Claude. Check Blackmagic's guide for the exact steps; this
   guide doesn't repeat them.
3. Give the Claude session the file `resolve-room/CLAUDE.md` from the Studio
   (Rye can send it). It says what a bundle is, the lane's rules, and how to
   finish and send back a cut. It holds no keys or passwords, and none
   should ever be pasted into it.

## 3. Open a bundle

Rye sends you a link (it works for 7 days and needs no login). It downloads
a zip named like `studio-14-2-v3-resolve.zip`.

1. Unzip it anywhere. Keep the `media` folder next to the timeline files.
2. In Resolve, make a new project, then **File > Import > Timeline** and pick
   `timeline-tiktok.fcpxml` (or whichever platform you're finishing; there's
   one file per platform).
3. If Resolve asks where the media is, point it at the `media` folder.

What you'll see:

- **Picture** on the first video track, cut exactly where the Studio cut it.
- **Voice** on the first audio track, from its own clean file. A **music
  bed**, if the cut has one, on the second, at the level the Studio mixed it.
- **Markers**: the hook, the text the Studio draws on screen (hook card,
  names, end card), each **FILL** (a placeholder saying what goes there,
  such as B-roll of hands), chapters, the ending, and any warnings.
- `captions-tiktok.srt`: the words on screen. Import it as subtitles if you
  want the Studio's captions (check Blackmagic's guide for subtitle import).
- `brand.json`: the lane's colors, fonts and caption style.
- `README.txt`: the same steps, short.

What the timeline doesn't do for you: the Studio's reframing (fit or
reframe the picture to the timeline's size), color, titles and graphics,
burned-in captions, voice leveling, and ducking the bed under the voice.

## 4. Divine Union rules for anything you add

The characters never wink. The joke is total sincerity.

- Add no text that hints it's a joke or a parody.
- Nothing that sells: no prices, links, or booking lines beyond what the
  characters say on camera.
- Nothing that points to Rye or his real name, accounts or links.
- Keep the cut points unless Rye asked for changes. The pauses are part of
  the joke.

The Studio checks the post's text again when the final comes back, and Rye
sees every final before it posts.

## 5. Send the finished video back

1. In Resolve, export **H.264** or **H.265** at the timeline's size (1080 by
   1920 for a vertical cut) and its frame rate.
2. Send the file to the Studio's Telegram bot **as a file** (paperclip, then
   File), so Telegram doesn't shrink it, with the caption:
   `#final 14-2` (the piece's number is in the zip's name and README).
   To finish one platform only, add it: `#final 14-2 tiktok`.
3. The bot answers in a line. Rye gets a card with your video and two
   buttons: Approve final, or Keep Studio cut.

If you can't send to the bot (only people Rye has added can), send the video
to Rye on Telegram with the same caption, and he forwards it to the bot.

Files up to 2 GB go through. A minute of 1080p H.264 is well under that.

## 6. No Resolve? Kdenlive (free, Windows and Mac)

Kdenlive is a free editor. Every bundle also has a `timeline-<platform>.otio`
file (OpenTimelineIO) it can open.

1. Install Kdenlive from kdenlive.org.
2. Unzip the bundle, then open or import `timeline-tiktok.otio` in Kdenlive
   (its OpenTimelineIO import; check Kdenlive's guide if you can't find it).
3. If it asks where the media is, point it at the `media` folder.

Send the finished video back the same way (step 5).
