# The Vedic Civilization Wedding Rite: product spec

> What this document says about the books was read against the books in December 2026, and parts of it stand in no book. The checked source, with chapters and pages, is `shared/wedding/canon.ts`.

Status: **built on `claude/wedding-rite-2de556`.** Section 13 lists where the build differs from this spec. Written 2026-11-25 from the brief
(`docs/plans/vedic-wedding-rite-fable-brief.md`), the canon sections it lists, and the site's code.

Mockups: https://claude.ai/artifact/CGaPWQ35Y2Egcj3W8NwU2R (15 screens, private to Rye until shared).

Every decision Rye made in the brief is kept. The seven questions I need answered are in section 12.
A plain yes takes my recommendation on all seven.

---

## 1. What it is

A planning companion for the wedding Anastasia describes: a year of shared work that ends at dawn,
with everyone the couple loves planting their land at once. The trees are the vow.

One thing makes the whole product work: **the couple draws their land once, and everything else is
made from that drawing.** The elder review, the invitations, the gift registry, the dawn speech, the
guest cards and the living map afterward are all views of the same plan. Nobody retypes anything.

It lives under /games and it is not a game. No points, scores or streaks. The only progress shown is
the land filling in.

**Done looks like:** a couple goes from "we found each other" to a printed wedding day map with every
tree claimed by someone they love. It all works on a phone. Two weddings never see each other's data.

---

## 2. Where I improved the brief

### From the canon

| The canon says | What the app does with it |
|---|---|
| Praise moves the gift. A household gives the very tree the couple admired. | Every invitation opens with the couple's own words of praise for that household, before the date or the map. The couple can add a quiet wish ("an apple like yours"). It is shown as a wish and never as an assignment. |
| The fence goes in along one ploughed trench. | "Cut the fence trench" is a work party gift on the eve. It is what makes 500 fence saplings plantable in a morning. |
| The groom names every plant and each bringer walks to the spot. | The speech is generated from the plan in walking order: clockwise along the fence from the gate, then spiraling in to the mound. It shows a time estimate, so the couple knows before the day whether they wrote a 20 minute speech or a 3 hour one. |
| The elders "proposed small refinements". Volodya's design shows what a third eye catches: the garden hidden behind the house. | The elder view asks one question first: "Is there anything here we will never see from the house?" |
| Many couples "married in their hearts" with no ceremony. | A couple with no land yet can run the whole rite on a dream place, a borrowed garden or a backyard. Gift trees can wait in pots, marked "waiting for its land". |
| The canon's wedding has one speaker on the mound and the bride crowns the groom. | Rye's God and Goddess choice drives this. Either partner speaks, or they pass back and forth. One crowns the other, or each crowns each. |

### From real planting practice

| Problem | What the app does |
|---|---|
| **The numbers.** A hectare's living fence at the canon's 1.5 m spacing is about 260 trees and as many bushes. With the forest and orchard, a full plan is 600 to 800 plants. Sixty guests cannot plant that in an hour. | **Phasing.** Every item is "planted on the wedding day" or "a later season". The app keeps a gentle running count ("534 fence saplings is a lot for one dawn. The north side could wait for autumn"). Later seasons become anniversary plantings on the same map. |
| Planting at once only works if the ground is ready. | **The eve of the wedding** is its own step: stake every spot with its number, open the holes, cut the fence trench, stage water and mulch. The print pack includes the stake labels. |
| A tree is a gift only some households can afford. | **Every fruit tree has small companion gifts**: comfrey, chives, a nitrogen fixer, a tree guard, a bag of wood chips. A child can bring the chives and still stand on a spot. These are the tree's guild, in permaculture terms. |
| Apples, pears and many plums need a second variety nearby or they will not fruit. | Placing one adds a partner check. The gift card tells the guest plainly: "any pear except Conference, so it pairs with the one by the garden". |
| A 1 m sapling tells you nothing about a 25 m cedar. | **A years slider** next to the seasons slider: day one, 5, 20, 50 and 150 years. Crowns grow to their real size. An overcrowded orchard shows itself before anyone digs. |
| Sun, water and wind decide where things can go. The brief lists them, but the app has to know the land to act on them. | The couple gives **five facts about the land**: its size, its climate, which way the slope faces, where water runs to, and where the wind comes from. Those steer the plant list, the pond (low ground), the windbreak (windward fence), and shade warnings (tall trees on the sunny side of the garden). |
| Siberian cedar will not grow in Costa Rica. | Plants are picked **by role first, then by climate**. "The great family tree" becomes Siberian cedar in the cold north, oak or cedar of Lebanon in temperate places, olive or carob around the Mediterranean, ceiba or mango in the tropics. The site's existing tropical plant art gets a second use here. |
| Gift saplings mostly die of two things: no water in the first two summers, and deer, rabbits or voles. | Tree guards and mulch are suggested gifts. The living map carries a first-two-summers watering rhythm. Each guest can leave notes on the tree they brought. |
| Trees on a boundary and holes near buried lines can cause real trouble. | The fence defaults to 2 m inside the edge, with one plain line: "check your local rules for planting near a boundary, and call before you dig". No legal advice beyond that. |
| No plant list covers every region. | The library is a starting point with about 60 plants. The couple can add any plant of their own with a name, a role and a mature size. Every gift card says "ask a local nursery what does well near you". |

### For trust and privacy

- **Private reflections stay on the phone.** Answers to the seven conditions are saved on the
  device only. They reach the server when that partner presses "Share with my beloved", and
  never before.
- **Secret links never appear in server logs.** A wedding link carries its key after a `#`,
  which browsers do not send to servers. See section 7.
- **A sample wedding** on the public door lets anyone explore a finished plan, registry and
  speech before they create anything. It is built from a fixed example and stores nothing.

---

## 3. Who uses it

| Person | Gets in by | Can |
|---|---|---|
| **Partner** (two equal seats) | Creating the wedding, or opening the invite from their beloved. Returns by keeping their private link, or by an emailed sign-in link. | Everything. Neither seat owns the wedding. |
| **Elder** | An elder link from the couple. | See the plan, pin suggestions. Nothing else. |
| **Household** | Its own invite link. | Read its invitation, see the land and the gifts, claim, offer something else, add a rhyme, leave notes on the tree it brought. |
| **Open guest** | One optional shared link, for a group chat. | The same, typing a name when claiming. |
| **Rye** | Report emails. | Switch a reported wedding off. The app gives him no view into any wedding. |

Guests never make an account. An email is optional on a claim and only the couple ever sees it.

---

## 4. The journey

Twelve stages. All are open from the start, the way Build is open anywhere on the site. The first
eight are **the spine**: they are what "done" needs, they are built and merged first, and they are
what the end to end tests cover. The last four are **the second ring**.

Screen names in brackets match the mockup canvas.

### The spine

**S0. The public door** `/games/wedding` [S0]. Indexed. Rye's first person. A painted dawn, the year
in seven steps, "Begin our wedding", "Walk through a sample wedding", and the credit to Vladimir
Megré's books. A feature card on /games links here.

**S1. Choosing each other** [S1]. The first screen of a new wedding.
- Each partner is **God or Goddess**: a two way choice per seat. Both start empty (Rye, December
  25, 2026). Any pairing is one tap away, and the screen calls none of them unusual.
- Names are optional.
- Opening words: the books' words (with God and Goddess placed to match the couple) or their own.
  Each partner sets theirs.
- A wording helper carries the choice into every later screen, the speech, the invitations and the
  print pack: "Here is my beloved Goddess, who created this with me."
- Result: a private link ("keep it like a house key") and an invite link for the other partner.

**S3. Finding the place** [S3].
- Four ways in: we have land, borrowed land, still looking, our dream place.
- A log of places walked, with notes. One gets marked "this is the place".
- The five facts about the land (size, climate, slope, water, wind). Sizes run from a 10 by 15 m
  backyard to the hectare, which is shown as the books' ideal. Rectangles only in v1.

**S4. The design** [S4 desktop and phone]. The heart of it.
- A watercolor map from above, drawn as vector art so it prints sharply.
- **Start from the books' layout**, scaled to the land:
  - the living fence around the edge
  - about three quarters forest
  - the pond (16 m on a hectare)
  - the house, and the garden where it can be seen from the house
  - the family tree at the heart, and the wedding mound
  - the gazebo of living wood, the children's summer sleeping place, the clay bath house
  - log hives in a clearing, the hen shelter, the goat pen
  - or start with bare land
- Tools: place, move, fill a row (the fence), fill an area (the forest), a tree for a child.
- Seasons slider and years slider.
- **Quiet notes from the land**: a side list, never a pop-up. Examples: a missing pollination
  partner, a pond on high ground, a garden out of sight, a tall tree that will shade the beds,
  "where will the bees live?", "which tree will each child call their own?"
- **Both partners edit at once.** Each change is saved as one small step, so two people never
  overwrite each other. The map refreshes every few seconds and shows who is doing what.
- **Talking it over**: a note pinned to the map with replies and a "we agreed" button, after the
  books' argument about the size of the pond.
- A list view of the same plan, for screen readers and fast edits.

**S5. The elders** [S5]. The couple shares an elder link. Elders tap the map to pin a thought with
their name. The couple accepts or declines each with thanks. "Blessed by our elders" is a button
the couple presses when they are ready. It marks the date and it does not lock anything.

**S6. The visiting** [S6, two screens]. The couple builds their circle one household at a time:
a name, the praise, an optional wish, and that household's own link (copy, share, or show a code to
scan at the door). They can see who has opened their invitation.

**S7. The circle** [S7, two screens]. The registry.
- Every piece of the plan is a gift with a spot. Kinds:
  - a single plant
  - a share of many ("60 hazels for the east fence, bring any number")
  - a companion gift
  - materials and tools
  - hives
  - animals (always "talk with us first")
  - work parties with a date and a number of hands
  - the feast, music, the crown, the embroidered shirt or dress
- A gift card tells the guest what to bring, which variety pairs with its neighbor, the size, where
  the couple suggests finding it (their own plain note), and how to carry it ("keep the roots
  wrapped in damp burlap or moss", which is both the books' picture and real bare root practice).
- Someone who brings part of a row gets their own stretch of it, with its own stake numbers.
- "Something else": a guest offers a gift from the heart, and the couple places it on the map.
- The couple sees what is still open and who is bringing what. They can release a claim.
- **No money.** No fund, no shop links, no payment of any kind.

**S10. The wedding day** [S10, two screens].
- **On the mound:** one line at a time in very large type. "Here will grow the pear, by the pond."
  Under it, who brings it. One big button for the next plant. Either partner can take over.
- **In a guest's hand:** "Your turn, Maria. Walk to spot 14, by the pond", with a small map.
- After the last plant: the couple's words to each other, the crowning, and "everyone plants now".
  Guests tap "planted", or the couple marks the whole land at once.
- The screen stays awake. If the signal drops, the printed pack carries the day. This is said
  plainly on the page: phones are a help at dawn, and paper is the plan.
- A planting season check warns softly when the date falls in summer heat or frozen ground for
  the couple's climate and hemisphere.

**S11. Print** [S11]. One pack, any part optional:
1. The wedding day map with every spot numbered, and who stands where.
2. Guest cards, eight to a page: number, name, gift, how to walk there, a care line.
3. The speech in large type.
4. Stake labels.
5. The eve checklist.

It reads well in black and white. No email address or phone number is ever printed.

### The second ring

**S2. The seven conditions** [S2]. A private reflection, one card per condition, a question each.
No score. Both partners share before either sees the other's. Conditions 2 and 6 are marked "a thing
to consider" and carry a canon panel (section 5).

**S8. The festivities.** A rhyme wall for the chastushki (the couple can hide any post), a song
list, and the schedule of gatherings and work parties.

**S9. The eve.** The checklist from section 2: stakes, holes, the trench, water, mulch, the dry
branches around the edge, the mound.

**S12. The living map** [S12]. The same map after the wedding:
- what was planted and who brought it
- a note journal on each tree (text only in v1)
- the first-two-summers watering rhythm
- My Family Day (August 29 unless the couple changes it)
- anniversary plantings that add to the map
- the eight holidays of the year, as reminders the couple can switch on

**Settings**, reachable from every stage:
- change names, words and the date
- replace any link (the old one dies at once)
- choose whether guests see each other's first names
- download everything
- delete everything

---

## 5. The deeper teachings

Rye's decision: all of them stay in, softened. Each is an **optional add-on** or a **thing to
consider**. None is a rule and none blocks anything. They are visible only to the two partners.

Each one has three layers:
1. **Our words.** Two or three warm sentences, as an invitation. Always "if this calls to you".
2. **A way to try it.** A short practice.
3. **"See the direct canon."** A closed panel with a close paraphrase of how the books frame it,
   the book and chapter, and "read it in full in the books". Short quotes only where Rye has
   confirmed the line (see Q2).

| Teaching | Where | How we frame it | Canon source |
|---|---|---|---|
| A slow beginning (no intimacy before the wedding) | S2, condition 2 | In the books a couple waits, and the year goes into the land. An invitation for those it calls to. "If your story began another way, begin from where you are." | Book 6, "A union of two, a wedding". Book 8 part 2, "Why does love come and go?" |
| Conceiving on the land | S2, condition 6. S12 | For couples hoping for children: the books place the welcome of a child on the new land, with both holding the child's image. | Book 8 part 2, "Wedding rites, the deep teaching" |
| The forty days (clearing past imprints) | S2, its own card, offered to anyone | A forty day practice of release: reflection each morning and evening, asking and giving forgiveness, then washing in spring or river water and putting on new clothes. For any partner, whatever their past. | Book 8 part 2, "Conception involves more than flesh" |
| "There was no divorce" | S4 and S10 | The trees are the vow, and they stand witness. Framed as a hope for this couple. It carries no judgment of anyone whose marriage ended. | Book 6, "A union of two, a wedding" |
| Two nights apart, then the first dawn | S12 | An optional rhythm after the wedding day. | Book 8 part 2, "Wedding rites, the deep teaching" |
| The child's tree | S4 ("a tree for a child"), S12 | Each child has a tree on the land that grows up with them. | Book 8 part 2, "The Vedruss birth" |
| Taking a beloved's children into the kin | S1 if the couple has children, S12 | The books' words for welcoming a partner's children as your own. Any partner can say them. | Book 8 part 2, "A nuptial rite for women with children" |

**Lines I will hold, each checked by a test:**
- **No health claims in our voice.** Our framing never says a practice heals, prevents, cures or
  is proven. Teachings are always "Anastasia teaches" or "in the books".
- **The telegony panel leaves out the canon's animal breeding stories and its example about
  children's skin color** (Q1). It keeps the teaching itself and the forty day practice.
- **The birth panel covers the child's tree and the books' picture of a birth on the land. It
  leaves out the chapter's advice about hospitals and medical care**, and adds "your midwife or
  doctor is the one to talk with".
- **Nothing gendered in our words.** No "the bride must". Roles follow the couple's seats.
- **No national or ethnic framing.** "The Vedruss" appears only as the books' name for the
  ancient people. The rite is for any couple, on any land, in any country.
- **Copyright.** Paraphrase and cite. Any quote is one sentence or shorter, at most two per panel.

---

## 6. Data model

### Where it lives

`DATABASE_URL` exists on Railway but **its value is empty**, so the site has no working database
today. That is why the contact form's database mirror fails. The wedding rite does not depend on
it. It stores JSON documents in the same private R2 bucket the shared trail uses, under
`weddings/`, which the public `/storage` proxy cannot serve.

Storage sits behind one small interface (`WeddingStore`) with three versions: R2 for production,
files on disk for local work, and memory for tests and CI. If Rye later wants MySQL, only that one
file changes.

```
weddings/<wid>/plan.json       couple, land, design items, notes, elder suggestions, settings
weddings/<wid>/circle.json     households, claims, offers, rhymes, songs, schedule
weddings/<wid>/day.json        date, speech order, where the speech is, what is planted
weddings/<wid>/after.json      journal notes, family day, anniversary rounds
weddings/<wid>/private.json    partner emails, guest emails, shared reflections, chosen add-ons
weddings/keys/<hash>.json      which wedding and role a link opens (only the hash is stored)
weddings/index/<wid>.json      created date, last touched, switched off or not, report count
```

The wedding is split into five documents so busy moments do not collide: sixty guests tapping
"planted" at dawn only touch `day.json`.

- Each wedding has a queue in memory. Changes are applied one at a time, and changes that arrive
  while a save is in flight ride along in the next save. Each save checks the stored version first.
- Every read is shaped for the reader's role on the server. A guest's browser never receives
  `private.json`, elder suggestions, or another household's praise.

### The shapes (`shared/wedding/types.ts`, the contract every lane builds against)

```ts
type Word = "God" | "Goddess";
type Seat = "a" | "b";
type Role = "partner" | "elder" | "household" | "guest";
type When = "day" | "later";

interface Plan {
  v: number; id: string; createdAt: string; updatedAt: string;
  couple: {
    seats: Record<Seat, { word: Word; name?: string; joined: boolean; ownWords?: string }>;
    howWeMet?: string; children?: boolean;
  };
  land: {
    mode: "have" | "borrowed" | "looking" | "dream";
    widthM: number; depthM: number;                 // 100 x 100 is the hectare
    hemisphere: "N" | "S";
    climate: "cold" | "temperate" | "mediterranean" | "subtropical" | "tropical" | "arid";
    zone?: number;                                   // hardiness zone, 1 to 13
    northDeg: number;                                // which way is north on the map
    slopeFaces?: Compass; waterRunsTo?: Compass; windFrom?: Compass;
    gate: Point;                                     // where the walk begins
    places: Place[];
  };
  items: Item[];
  notes: Note[];                                     // "talking it over" threads
  elders: { suggestions: Suggestion[]; blessedAt?: string };
  settings: { showNames: boolean; speakers: Seat[]; crowning: Seat | "each"; familyDay: string };
}

interface Item {
  id: string;
  role: RoleId;            // family-tree, great-tree, fence-tree, fence-shrub, orchard, berry,
                           // groundcover, child-tree, companion, pond, house, garden, mound,
                           // gazebo, sleep-shelter, bath, hives, hens, goats,
                           // work, material, tool, animal, feast, craft
  plantId?: string;        // from the plant library
  custom?: { name: string; crownM: number; heightM: number };   // the couple's own plant
  label: string;           // "the pear by the pond": the phrase the speech uses
  at: Point;               // meters from the land's top left corner
  row?: Point;             // end of a row (fence); qty plants are spread along it
  area?: { w: number; h: number };                   // forest fill, garden, pond
  qty: number;
  when: When;
  variety?: string; size?: "bare-root" | "potted" | "seed" | "cutting";
  partnerOf?: string;      // pollination partner
  companionOf?: string;    // a small gift at the foot of this tree
  childName?: string;
  gift: { open: boolean; talkFirst?: boolean; findIt?: string; date?: string; hands?: number };
  spot?: number;           // the number on the stake, the card and the map
  touchedBy: Seat; touchedAt: string;
}

interface Claim { id: string; itemId: string; householdId?: string; guestId: string; name: string;
                  qty: number; from?: number; note?: string; createdAt: string; releasedAt?: string }
interface Household { id: string; name: string; praise: string; wishItemId?: string; openedAt?: string }
```

`Place`, `Note`, `Suggestion`, `Offer`, `Rhyme`, `Gathering` and `Journal` are small records with
an id, text, an author label and a date.

**Limits per wedding:** 1,500 items, 400 households, 3,000 claims, 500 rhymes, and caps on every
text field (praise 400 characters, notes 600, rhymes 280).

**Housekeeping:** a wedding with no design and no second partner is removed after 60 days.

---

## 7. Links, sign-in and the API

### Links

A wedding link looks like `multiplayer.earth/w#<key>`. The key is 24 random characters. Because it
sits after the `#`, the browser never sends it in a web address, so it cannot land in server logs,
link previews or referrer headers.

On first open, the page hands the key to the server once and gets back a session cookie that page
scripts cannot read. Partners then see a plain address, `/w/<id>/<stage>`, with the key gone from
the address bar. Guests and elders keep the key in their address, so a link that gets opened again
in another browser on the same phone simply works.

| Link | Opens |
|---|---|
| Partner link (one per seat) | Full access for that partner |
| Partner invite | Seat B, once. It then becomes that partner's own link |
| Emailed sign-in link | The same as a partner link, good for one use and 30 minutes |
| Elder link | The elder view |
| Household link (one per household) | That household's invitation |
| Open guest link | The guest view |

The couple can replace any link in settings. The old one stops working at once.

### API

Plain Express routes under `/api/w`, in the style of `server/trail.ts`.

| Route | Who | Does |
|---|---|---|
| `POST /api/w` | anyone, rate limited | Creates a wedding from S1 |
| `POST /api/w/open` | any key | Trades a key for a session cookie |
| `POST /api/w/magic` | anyone | Emails a sign-in link if that email belongs to a partner. Always answers the same way |
| `GET /api/w/me` | any session | The wedding as that role may see it, with version numbers. Asked again every few seconds with the versions it already has, and answered "nothing new" when nothing changed. This drives live co-design and the wedding day |
| `POST /api/w/do` | checked per step | One change: `{ step, ...details }`. The full list of steps and who may take each lives in `shared/wedding/steps.ts` |
| `POST /api/w/report` | any session | Emails Rye the wedding id, the role and the reason |
| `GET /api/w/export` | partner | Everything as one JSON file |
| `GET /api/w/links` | partner | Every link the couple can copy, shown again whenever they ask |

**Deleting.** If only one partner ever joined, it deletes at once. If both joined, either can ask.
The other sees the request and has three days to download the plan. Then it deletes. Neither
partner can block the other from removing their shared data.

**On every wedding page and API answer:** `X-Robots-Tag: noindex, nofollow, noarchive`,
`Referrer-Policy: no-referrer` and `Cache-Control: no-store`. `robots.txt` gains `Disallow: /w`.
The server gives `/w` pages one generic title, so a pasted link previews as "A private wedding on
multiplayer.earth" and shows nothing about the couple.

**Limits, per address:** 5 new weddings an hour, 60 claims and offers an hour, 5 sign-in emails an
hour, and 600 changes an hour per wedding. Forms carry the same honeypot field the voice quest uses.
Changing requests must be JSON with a custom header, which blocks cross-site form posts.

---

## 8. Safety

- **Isolation.** Every request resolves its session to one wedding id on the server, and the
  client never names a wedding id. Tests create two weddings and prove that no key, cookie or
  route of one can read or change the other.
- **Emails** live only in `private.json`. Only the couple's view receives them. They are never
  shown to guests and never printed.
- **User text** is always shown as plain text. Web addresses are stripped from everything guests
  write. The couple may put an address in a "where to find it" note or a song link, shown as a
  plain link that passes no referrer.
- **Photos wait for v2** (Q5), so v1 has no images to moderate.
- **Report this page** sits in the footer of every elder and guest view.
- **Rye's switch.** A report email carries a signed link that switches that wedding off or back
  on. A switched off wedding shows "This wedding is resting" to everyone.
- **Honest privacy note** on S1 and in settings: who can see what, where it is stored, that it is
  private but not end to end encrypted, and how to delete it.
- **For adults.** S1 says this is for adults planning their own wedding.

---

## 9. Plants, climate rules and art

**The plant library** (`shared/wedding/plants.ts`): about 60 plants. For each:
- the roles it can fill
- the climates and zones it suits
- mature height and crown
- spacing
- whether it needs a pollination partner, and what can partner it
- its companion gifts
- its bare root season
- its colors in each season
- one care line for the gift card

I review every entry myself, since a wrong hardiness zone kills a real tree.

**The rules** (`shared/wedding/land.ts`), all pure functions with unit tests, no network, no AI:
- `plantsFor(role, land)`: the right plants for a role in this climate, best first
- `booksLayout(land)`: the starter design, scaled
- `landNotes(plan)`: the quiet notes (partners, shade, pond height, garden in view, wind, counts)
- `walkOrder(items, gate)`: the speech order
- `speechLines(plan, claims)` and `speechMinutes(lines)`
- `plantingWindow(land, date)`: fine, a soft warning, or a strong one, with the reason
- `rowShares(item, claims)`: which stretch of a row each bringer gets

**Art.**
- The map draws itself in code, as in the mockups. No art is needed per wedding.
- The public door uses the chosen city-of-light watercolor (style A) when that branch lands, and
  today's golden painting until then.
- New painted art (Q7): one dawn hero for the public door and about 12 side view plants for the
  gift cards (cedar, oak, linden, birch, apple, pear, cherry, plum, hazel, raspberry, currant,
  lilac), made with the same tool and process as the food forest plants.

**How it sits in the site.** Wedding pages use the Field Journal paper, ink and type (Newsreader,
Plex Mono, Caveat) with the forest palette. Tool screens have a plain paper ground with no painting
behind them, so they stay readable outdoors at dawn. The site's tap-to-plant ground stays off
on `/w` pages, where taps belong to the couple's map.

---

## 10. Build plan

About 12,000 to 15,000 lines across server, shared rules, six UI areas and tests. I write the
contract first, then lanes run in parallel on cheaper models, each in its own worktree with its own
files. I review every diff and do all the wiring between lanes myself.

**Step 0, me: the contract.**
- `shared/wedding/types.ts`, `steps.ts` and `terms.ts` (the God and Goddess wording helper)
- `shared/wedding/demo.ts`: one complete sample wedding, used by the public door, the mock client,
  the accessibility scan and the tests
- `client/src/components/wedding/api.ts`: the client, with a mock mode that runs on the sample
- route stubs, so every lane can build and typecheck from the first minute

**Lanes**

| Lane | Model | Owns | Done when |
|---|---|---|---|
| A. Server | Sonnet | `server/wedding/*`, `server/wedding*.test.ts` | Every step and role view is tested. The isolation tests pass. Limits work. All three stores pass one shared test suite |
| B. Plants and land rules | Sonnet | `shared/wedding/plants.ts`, `land.ts`, their tests | Every rule is tested across six climates and both hemispheres |
| C. The plan canvas | Sonnet | `client/src/components/wedding/plan/*` | All tools, both sliders, land notes, talking it over, the list view. Works by touch and by keyboard. Pans smoothly on an iPhone 13 with a full hectare |
| D. The circle | Sonnet | `client/src/components/wedding/circle/*` | Visiting, the invitation page, gift cards, claiming, offers, the couple's view |
| E. The day and print | Sonnet | `client/src/components/wedding/day/*`, `client/src/styles/wedding-print.css` | The mound view, the guest view kept fresh every few seconds, all five print parts |
| F. The journey shell | Sonnet | `client/src/pages/wedding/*`, `client/src/components/wedding/journey/*` | The public door, the sample wedding, S1, S3, S5, settings, stage navigation |
| G. The second ring | Haiku | `client/src/components/wedding/ring/*` | S2 with its panels, festivities, the eve, the living map |
| H. Words | Sonnet drafts, I rewrite | `shared/wedding/copy.ts`, `canon.ts`, `server/weddingCopy.test.ts` | Every string follows Rye's rules. The guardrail tests in section 5 pass. I have read every canon panel line by line against the source |
| I. Art | Haiku runs it, I choose | `client/public/images/wedding/*` | The hero and the plant sprites, in WebP and AVIF |
| J. End to end tests | Sonnet, last | `scripts/wedding-e2e.mjs` | The list below passes locally and in CI |

**Wiring, me:** `App.tsx`, `shared/pageMeta.ts` (new routes, or they 404), `server/_core/index.ts`
and `http.ts`, `robots.txt`, the /games card, `scripts/a11y.mjs`, `.github/workflows/checks.yml`,
and the banned word list in `server/copy.test.ts`. The brief names seven words the test does not
check yet: foster, beacon, empower, embark, robust, comprehensive, and "what if".

**Order of merging into this branch:** contract, then A, B and H, then the spine UI (F, C, D, E),
then G and I, then J. The spine is testable end to end before the second ring lands.

**End to end tests** (Playwright, desktop at 1280 wide and an emulated iPhone 13):
1. Couple setup, in all three God and Goddess pairings. The chosen words show up in the speech
   and the print pack.
2. The second partner joins from another browser. Both edit one plan, and each sees the other's
   change within 5 seconds.
3. An elder pins a suggestion. The couple accepts it and marks the design blessed.
4. Two households get invitations. Each sees only its own praise.
5. A guest claims from a third browser, including part of a row. The couple sees it.
6. Ceremony: the reader moves on, and the guest's phone says "your turn" for the right gift.
7. Print: all five parts render in print mode. The page text contains no email address.
8. Isolation: every route refuses wedding X's session for wedding Y.
9. axe on every stage at both widths: nothing serious or critical. The public door and the sample
   wedding join the site's standing accessibility scan.
10. Copy rules and canon guardrails pass in `pnpm test`.

CI gains one step that runs the end to end script against the built site with the memory store.
CI never touches R2.

**Then:** one PR. No merge and no deploy without Rye's yes.

---

## 11. Not in v1

- Photos in the journal (waiting on moderation)
- Land shapes other than rectangles, and tracing from a satellite map
- Email reminders to guests
- Other languages (the wording helper is built for them)
- A shared view of many weddings in one village, which would suit the ReGen villages

---

## 12. Seven questions for Rye

- **Q1. The telegony panel.** The canon chapter includes animal breeding stories and an example
  about children's skin color. I recommend the panel **leaves both out** and keeps the teaching
  and the forty day practice. The skin color example has no place on your site.
- **Q2. Quoting the books.** The canon file in your second brain reads as a retelling, and I
  cannot confirm that its lines match Megré's published English word for word. I recommend
  **panels paraphrase and cite, and quote only lines you confirm from the printed books.** Three
  matter most: the two opening lines in S1, and "I take you into my Kin".
- **Q3. The seven conditions.** I recommend **all seven**, with 2 and 6 as "a thing to consider".
- **Q4. Guests seeing each other.** I recommend guests see **first names** on the map ("Rosa is
  bringing the pear"). It makes the circle feel alive. The couple can switch it off.
- **Q5. Photos.** I recommend **waiting for v2**. v1 journals are text.
- **Q6. Sign-in emails.** I recommend sending partner sign-in links through the site's existing
  mail sender, which sends as `noreply@regencivics.earth`. Partners who give no email keep their
  private link and nothing is sent.
- **Q7. New art.** I recommend **one painted hero and 12 plant sprites**, made the way the food
  forest plants were. That uses your image generation key for a few dollars. The alternative is
  no new paintings: the code-drawn map everywhere, and today's golden painting on the door.

---

## 13. As built (2026-11-25)

Where the build differs from the sections above:

- **Refreshing, not streaming.** The wedding day asks the server for news every 2.5 seconds and the
  design every 4. There is no live stream. It holds up better on a weak signal.
- **Links.** Guests and elders keep their key in the address after the `#`, so a link opened again
  in another browser on the same phone works. Partners get a plain address.
- **The report email's switch** opens a page with a button. Nothing changes until it is pressed,
  because mail scanners follow links.
- **Art (Q7).** No new paintings were made. The map is drawn in code, and the door and the
  invitation use the site's golden city-of-light painting.
- **Quotes (Q2).** The canon panels paraphrase and cite. The only quoted lines are the two opening
  lines on the first screen and "I take you into my Kin."
- **The plant library** has 77 plants. Its author marked 34 figures as unsure (mostly hardiness
  zones and crown widths); they are commented in `shared/wedding/plants.ts`. Siberian pea shrub was
  left out, as a restricted weed in parts of North America.
- **Not built:** a scannable code for a household link (it needs a QR library), photos, and
  anything in section 11.
- **Known small things:** a refusal can show twice (in the frame and in the panel); "start with
  bare land" is remembered per browser; the settings page footer links to settings.
- **Not tested against the real services:** the R2 bucket and the mail sender. The tests and CI
  use an in-memory store, and mail is off there.
