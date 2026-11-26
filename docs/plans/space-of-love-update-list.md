# Space of Love: the update list

Written on 2026-11-26, after one full walk of the app from both sides: the people putting it on, and the people who are asked in. Everything small was fixed in the same pass (see the pull request). What is here is larger: a new control, a change to what is stored, a screen that needs rethinking, or more than about an hour of work. Each item says what I saw, why it matters, and a sketch of the change.

The order is by weight: the first group touches whether a person can lose their work or be surprised; the second is about ease on a phone; the third is polish.

## 0. What "Share locations" will stand on

Rye decided on 2026-11-26 that the speech will not be run live from phones: each person gets a page that shows where their things go, and later their own dot on the map (the first item of `docs/plans/space-of-love-next.md`). The day's phone choreography was walked once, as it is, and it works: on the live site "Your turn" reached the household's phone in under a second and the planted count in about three. It was not polished. These notes are about the two parts the new build will reuse: how a household finds its spots today, and Walk the land.

### What already works, and can be kept

- **Every thing has a numbered spot and a walk from the gate.** A household that chose an apple reads "you will stand on spot 47" and "From the gate, walk about 45 m north and 8 m east. It is near the sleeping place." A row planted on the day gets one number and "The row runs east from there", with "Your stretch is plants 1 to 3 of 10". A thing with no spot says "bring it to the gate".
- **The map on a gift's page rings my spots in gold**, each with its number and my name, and it shows all of my spots at once, not only the one whose page is open.
- **Walk the land's fit is exact.** With a made-up location: tied the map at two spots 75 m apart, walked to a point 25 m east and 15 m south of the first, and "Put it here" placed the tree at exactly that point on the map. The live dot stood on the same point and moved with the location. The walk on a phone with a real location (the land walk) read "Good to about 5 meters" and placed things where the person stood.

### What the new page will need, seen from a household's phone

- **There is no one page of "where my things go".** Before the day begins, the household's day page lists numbers and walks with no map. The map with my spots is on each gift's page, and on the "Your turn" screen, which is going away. The new page is this list and that map together.
- **The gate has no name on the map.** Every walk starts "From the gate", and on a phone the gate is a small painted thing at the land's edge with no label. Name it, and draw a faint line from the gate to each of my spots.
- **The walks are in compass words.** "45 m north and 8 m east" needs a person to know north; the map has a small N arrow and nothing else. Once a person's dot is on the map this matters less, but until then "from the gate, toward the pond, a little left of the sleeping place" (landmarks first, meters second) would be easier to follow, and the phone's compass could turn the map to face the way they are standing.
- **My spots are small.** The map is about 356 by 261 px on a phone with around 70 rings on it, each about 12 px. Mine are gold but no larger. Open the map already zoomed to fit the gate and my spots, draw my rings larger, and quiet everyone else's numbers.
- **A row shows the whole row, not my part.** The gold band runs the row's full length, and "plants 1 to 3 of 10" needs someone to know which end is the start. Mark my stretch on the map, with the end to count from.
- **Things for a later season are not on the day's list.** They show only after the day, under "Plants you are bringing for later". The new page should say which planting day each thing belongs to.
- **Two stretches by one person are two entries** (see 1.5).

### What Walk the land will need before others can use it

- **It lives in the design's Land tab**, so only the people putting the day on can reach it. A household has no way to see a dot.
- **The fit is kept in the designer's own browser only** (`wr-walk-fit-<plan id>` in local storage, with the land's exact latitude and longitude). The design holds nothing of it, so a second phone, or the same person on another device, has to tie the map again. Rye's yes to keeping the fit in the design is recorded in the next list. When it is kept, it is the exact place of the land: it must never go into a shared copy, and a household's view should carry only what its dot needs.
- **Nothing says how good the fit is.** Two taps always produce a fit. If the map's scale is a guess (a picture whose scale was never set), the fit quietly stretches the land. The fit already knows the ratio between the map's meters and the earth's: show it when it is off by more than a few percent ("your map is about 8 percent smaller than the land; set the scale, or tie it again").
- **Small land.** The tool says a phone is too coarse for a small yard. On the live walk the yard was 149 square meters, where 5 meters of error is a third of the land: for small land the page should lead with landmarks and spot numbers, and offer the dot as a rough help.
- **The dot is only a dot.** No ring for how sure it is, and no heading. Both help a person choose between two near spots.
- **On a phone each "Put it here" opens the thing's sheet over the walk card** (see 2.2). The same care applies to the new page: the map and my list should stay on screen while I walk.

## 1. So nobody is lost or surprised

### 1.1 A land design never shows its private link
- **Saw:** after Begin on "I am designing a piece of land", the design opens at once. The private link is only in Settings. A person on a phone who gave no email and closes the tab has no way back; "Open my design" on the home page asks for a link they were never shown.
- **Why it matters:** a land design is the way in for a person alone, often on a phone. Losing the tab loses the land.
- **Sketch:** (a) a one-time card on the first screen of a new land design: "This is your private link. Keep it like a house key", with Copy. (b) "Designs on this device": keep `{ sid, title, kind, lastOpened }` in this browser (the session id, never the key; the cookie does the opening), show the list on `/space` and `/w`, and drop an entry when `/api/w/me` answers 401.

### 1.2 Say what a circle will see before it is asked in
- **Saw:** journal notes and photos written while designing alone are readable by every household from the moment they open their link. This pass added one line under the note box ("The people you ask to the land can read these notes and photos"). Nothing yet says so at the moment a planting day is called, and a note cannot be marked "just for me".
- **Why it matters:** a private journal that turns public by a later, unrelated tap is the kind of surprise that breaks trust.
- **Sketch:** when a planting day is called, list "What your people will see" (the map, what is open, Living on it with these N notes and photos). Add "just for me" on a note, kept in the private-notes store that already exists.

### 1.3 The download leaves the pictures out
- **Saw:** "Download everything" gives one JSON file (58 KB for a full wedding). The picture under the map and the journal photos are not in it.
- **Why it matters:** the page promises "the whole wedding in it", and a delete follows three days later.
- **Sketch:** a zip with the JSON and each picture, or the pictures as data inside the file; until then, the hint should say the pictures are not included.

### 1.4 Designs already made in the "already together" way keep their old names
- **Saw:** this pass stopped new layouts from being named "the wedding mound", "the wedding feast" and "First anniversary" for a couple already together. A design laid out before today keeps those names in its data.
- **Sketch:** run labels, rounds and gift notes through `unwed(plan, ...)` at the one place they are read for the screen and for paper, or a one-time rename when the design is next opened by a partner.

### 1.5 One person, one line
- **Saw:** a person who brings two stretches of one row is named twice everywhere: "Karin Lindqvist and Karin Lindqvist bring it", "Karin brings 5, Karin brings 2", and twice on the reader.
- **Why it matters:** it is read aloud on the day.
- **Sketch:** the couple's view needs a claimant key per claim (it has a household id for households and nothing for open-link guests). Carry a short, opaque key in the view, then merge a person's claims on one thing into one line ("Karin brings 7") in the circle, the speech, the planting list and print.

### 1.6 The land's own clock for everyone in its circle
- **Saw:** the host and a household saw different dates for the same holiday (November 6 and November 7), because the household's page has no place and counts on the phone's clock.
- **Sketch:** send a time zone offset (never the pin) in every role's view, and use it for the year's wheel, gatherings and "days to go".

## 2. Ease on a phone

### 2.1 Undo that goes back more than one step
- **Saw:** only the last change can be taken back. After one undo the menu now says "Nothing more to undo".
- **Why it matters:** a slip of the thumb is common, and a guild or "start from the books" is many things at once.
- **Sketch:** keep a stack of the inverse step lists `plan/undo.tsx` already makes (about 20, per tab), with a redo stack that clears on a new change.

### 2.2 A walking mode for planting on foot
- **Saw:** in Walk the land, each "Put it here" opens the thing's detail sheet over the walk card, so planting ten trees is ten extra taps. The status after it says "Tap the land again for another", which is the wrong advice while walking.
- **Sketch:** while walking, keep the map and one large "Put it here" with the chosen plant's name and a count, plus "Undo the last". Details wait for "Done walking".

### 2.3 Edit a drawn line
- **Saw:** a creek, swale or path can only be moved whole once it is finished. A wrong bend means drawing it again.
- **Sketch:** the same corner and plus handles the property line has, on any selected line.

### 2.4 Corners and plus handles of the property line crowd each other
- **Saw:** with the whole land in view on a phone, about half the plus handles of a 16-corner line sit under a neighboring corner's grab area, so a tap on plus selects the corner.
- **Sketch:** hide a plus whose side is shorter than about 60 px on screen and say "Zoom in to add a corner here", or draw the plus handles above the corners' grab circles.

### 2.5 The first visit to Living on it is very long
- **Saw:** until one tree has a note, "Every planting" stands open: 77 rows, about eight phone screens, before the notes, the days after, the year and kin.
- **Sketch:** keep it folded once there are more than a dozen, with the count in its heading.

### 2.6 Calling a planting day off when people are already bringing things
- **Saw:** the card rightly refuses and sends the designer to the circle to release each choice, one question at a time.
- **Sketch:** one "Release everyone and call it off", with a single plain warning.

### 2.7 The stage list takes two rows on a wide screen
- **Saw:** at 1440 by 900 the design's map starts 400 px down and its foot is below the fold.
- **Sketch:** fold the stage list into one row with a "More" at the end on the design stage, or pin the map under a slimmer header.

### 2.8 Guard the finger drag with a real-touch test
- **Saw:** dragging a thing's grip or a corner of the property line by finger was cancelled after a few pixels (fixed in this pass). The end to end scripts drag with the mouse even on the phone lane, so they never saw it.
- **Sketch:** make the phone lane drag with real touch events (CDP `Input.dispatchTouchEvent`), and check once on a real iPhone, since WebKit follows the same rule.

## 3. Polish and fit

### 3.1 Seasons that fit the climate
- **Saw:** Winter paints frost and frozen ponds on a Mediterranean, zone 9 design.
- **Sketch:** pick the winter look by climate and zone: frost for cold and temperate, a green wet winter for Mediterranean and subtropical, a dry season for tropical and dry.

### 3.2 A paper map that fills the page
- **Saw:** the printed map takes the top third of page 1 at about 12 cm wide, with dozens of numbered rings over one another. The key takes the next third. The date line sits indented above a flush-left place line. Stake label pages hold 22 where the heading says 24.
- **Sketch:** the map alone on page 1 at full width (landscape when the land is wide), the key and "who stands where" from page 2, rings nudged apart where they collide.

### 3.3 A land design's invitation and print speak for the wrong person
- **Saw:** a land design's invitation is signed with the land's name ("Cedar Hollow") and never with the person who asked; its picture is the castle painting, which reads as a wedding card. On paper every plant nobody chose reads "Still open", though most were never opened to anyone.
- **Sketch:** sign with "Mira, Cedar Hollow" when a name was given; give the planting day its own picture; on paper say nothing, or "Mine to plant", unless the thing is open to the circle.

### 3.4 The keepsake book leaves some people out
- **Saw:** "Who brought which plant" lists households only. A guest who came through the open link, and gifts that are not plants (a song, the goats), are not in it.
- **Sketch:** a second list, "And also", for open-link guests and for gifts with no spot.

### 3.5 "Start from these words" repeats the books' line
- **Saw:** in Our words, the starter for "To each other" is the same line already spoken as line 1 of the words on the mound, so a partner who uses it says it twice.
- **Sketch:** give "To each other" a starter of its own, or leave line 1 out when a partner's own words begin with it.

### 3.6 Which window the breeze comes through
- **Saw:** with the wind from the north and windows on the south and west, the scent card says the breeze comes through the west windows.
- **Sketch:** when no window faces the wind, say so ("no window faces the wind here, so the scent comes around the house") and suggest the nearest side, with less certainty in the words.

### 3.7 Small things in the design editor
- The guild sheet's ring picture: numbers sit on the helper dots, and only some jobs are numbered. Heading 11 wraps against two tags.
- The "Want the olive guild?" card under the map stays through every later step until it is dismissed.
- A second mound, gazebo or sleeping place gets the same name as the first.
- "This is not a remembrance tree" removes the name and the words at once, with no question.
- A co-designer who opens the invitation lands on the design with no word on whose land it is.
- A claim on one plant of a row reads "plants 1 to 1".
- Counts are written both ways: "1,131" on Grow and "1135" on the eve.
- Tap targets under 44 px on a phone: the quiet-note links in Grow, "Show on the map" in a note, and the "List view" link in the tools hint.
