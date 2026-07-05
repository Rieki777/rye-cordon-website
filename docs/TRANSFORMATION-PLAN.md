# multiplayer.earth — Transformation Plan

The personal site of Rye Cordon, rebuilt as the front door to multiplayer Games for Earth.
Strategy locked 2026-07-04: full transformation before launch, hosted on Railway, domain multiplayer.earth.

## The identity shift

The Manus build says "regenerative systems designer." The real site says something bigger:

> I'm Rye Cordon. Everything I do is about creating multiplayer Games for Earth:
> love-based civilizations where coordinating life and healing is fun.
> I help land projects design their infinite Games. I host the Quests.
> I facilitate ReGen Civics.

Every page gets reframed through the Game lens:

| Old page | New frame |
|---|---|
| Home | The invitation: multiplayer Games for Earth, who Rye is, why play |
| Journey | The Living Journey: a decade of Games, told as one scroll-driven story |
| Work With Me | Play With Me: design your infinite Game (village consulting), full life reset (coaching), speaking |
| Resources | The Toolkit: guides, constitutions, blueprints from a decade of play |
| Blog | Field Notes: 25 existing posts, reframed categories |
| Speaking | Invite Rye to your table: talks, podcasts, education |
| Contact | Join the Game: conversational inquiry flow |
| (new) | The Book: "A Day in the Life of a ReGen NeighborGood" as a web experience |
| (new) | The Games: SEEDS, Hypha, Heart Collaborative, ReGen Civics case studies |

## Current state (verified 2026-07-04)

- Source rescued from `rye-cordon-website.zip` (Manus export). GitHub repo was empty; now initialized.
- Stack: React 19 + Vite 6 + Wouter + tRPC 11 + Drizzle + Express. Same stack as regencivics.earth. All patterns transfer.
- 47 of 50 CDN assets rescued to local disk (`~/Downloads/rye-cordon-assets/`), 264MB: all backgrounds, watercolor art, org logos, profile photo, both book PDF editions.
- 3 assets already deleted by Manus CDN: the SEEDS, Hypha, and ReGen deep-dive PDFs linked from Journey.tsx (`SEEDS_PDF`, `HYPHA_PDF`, `REGEN_PDF`). Need originals from Rye or a rebuild.
- Manus dependencies to remove: notification API (contact form alerts), forge LLM/OAuth endpoints, `files.manuscdn.com` asset URLs (66 references across client code).

## Phase 0 — Own the infrastructure

Goal: nothing depends on Manus. Everything runs on infra we control.

1. **Assets to R2.** Upload all 47 rescued files to the existing R2 bucket under `multiplayer/` prefix (`assets.regencivics.earth/multiplayer/...`). Give each a real name (`bg-home-desktop.jpg`, not `pOzOblpFJJtcclZl.jpg`). Replace all 66 manuscdn references with an `ASSETS` constant module.
2. **Strip Manus server code.** Remove OAuth/session scaffolding (no login needed on a personal site), swap `notification.ts` to Resend (contact form submissions email Rieki@pm.me), delete forge LLM/image/voice modules unless a feature needs them.
3. **Database.** New MySQL on Railway (or a schema in the existing instance) for `contact_submissions` + `newsletter_subscribers`. Port the migration runner pattern from regen-civics; do not use drizzle-kit migrate.
4. **Railway service.** New service `multiplayer.earth` in the ReGen Civics project. nixpacks, `pnpm build`, `node dist/index.js`, watching `main` of this repo.
5. **Domain.** Point multiplayer.earth DNS at Railway (Rye holds registrar access). Add www redirect. regencivics.earth gets a reciprocal link ("Rye's site").
6. **Green baseline.** `pnpm check` + existing vitest suites pass before any feature work.

## Phase 1 — Voice and copy transformation

Goal: every word sounds like Rye and carries the multiplayer Games frame.

1. New hero built from Rye's line (workshop the exact wording together, keep it under ~30 words on screen).
2. Full copy pass on all 8 pages under the hard writing rules: no em-dashes, no "..." as pause decoration (the Manus copy leans on this everywhere), no AI patterns, no contrast framing.
3. Reframe the four journey items as Games played: Heart Collaborative (the first tabletop), SEEDS (the first massively multiplayer economy, 10,000+ citizens), Hypha (the coordination engine), fatherhood (the sabbatical level, the honest beat), ReGen Civics (the current campaign).
4. JSON-LD, OG tags, titles, sitemap, robots all rewritten for multiplayer.earth.
5. Real numbers verified with Rye before publishing: SEEDS citizens, funding deployed, countries, contributors coordinated.

## Phase 2 — Signature experiences (the awe layer)

Ship order within the phase: 2.1 first (it is the centerpiece), then 2.2, 2.3, 2.4.

### 2.1 The Living Journey
One continuous scroll experience replacing the Journey page. The landscape grows as you travel the decade: bare soil and a seed (2014, Heart Collaborative), a spreading garden with stats surfacing in-scroll (SEEDS), mycelium threading underground (Hypha), a quiet clearing (fatherhood sabbatical), the living village (ReGen Civics, today). Built as layered SVG/canvas scenes with scroll-driven animation (framer-motion scroll hooks already in the stack). Degrades gracefully: static illustrated timeline on reduced-motion and old devices.

### 2.2 The Book as a web experience
New `/book` page: full-bleed watercolor spreads, scroll or paged reading, sunrise to fire ceremony. Soft email gate on the PDF downloads (name optional, email required, stored in newsletter table). Exits: free PDF (both editions), Amazon print edition. This becomes the primary lead magnet.

### 2.3 Interactive NeighborGood map
The village illustration becomes explorable: hotspots on the community center, homesteads, food forest, river, fire circle. Each opens a short vignette tied to the book and the Blueprint. Tap-friendly on mobile.

### 2.4 Live Game data strip
A section that pulls live data from regencivics.earth (public tRPC or a small JSON endpoint added there): current season, projects in the incubator, latest Evolution Engine cycle. Proof the Game is running right now. Cache server-side, fail silent if the endpoint is down.

## Phase 3 — Conversion and craft

1. **The Games case studies.** SEEDS, Hypha, Heart Collaborative, ReGen Civics: Challenge, Approach, Results, Lessons. Written for investors and institutional partners, feeding the fund.
2. **Play With Me page.** Conversational multi-step inquiry (what brings you, tell me about it, contact info), pricing displayed plainly ($20K+ village consulting / 3-month minimum, $15K+ coaching / full year, guarantee), FAQ answering the objections, sticky CTA on every page (mobile floating button + nav).
3. **Newsletter.** Signup in footer and mid-post, book as the magnet, stored in DB, Resend for the welcome email.
4. **Performance.** Port the `/api/img` resize+cache proxy from regen-civics, serve WebP/AVIF at responsive sizes. The current hero backgrounds are multi-MB JPGs.
5. **Accessibility + SEO.** Keyboard nav, alt text, WCAG AA contrast (glass cards over watercolor need checking), OG share cards per page, reading time on posts, related posts, RSS feed.

## Phase 4 — Launch

1. Full QA crawl (every route, every link, mobile + desktop, dark backgrounds, form submission end to end).
2. Ship gate: truncation audit, CSS class grep, `pnpm check`, tests green, Lighthouse 90+ mobile.
3. DNS cutover to multiplayer.earth, verify deploy on Railway, submit sitemap.
4. Announce: LinkedIn post + regencivics.earth cross-link + newsletter to any early list.

## Second pass: design critique (added 2026-07-04)

What holds the Manus build back, beyond the Manus dependencies:

1. **One recipe, eight times.** Every page is glass-cards-on-parallax-watercolor: hero card, grid of cards, CTA card. By page three the wow is wallpaper. Each page needs its own signature moment and fewer cards; let some content sit directly on the art or on solid ground.
2. **Headings trapped in pills.** Section titles wrapped in inline glass boxes read as UI debris. Headings should own their space.
3. **Motion noise.** Floating particles, spinning leaf logo, pulsing badges, shimmer sweeps, and a bobbing profile photo all run at once, and there is no `prefers-reduced-motion` handling. Cut to a few meaningful movements, done beautifully.
4. **Voice tics everywhere.** "..." as a pause on nearly every page, and constant "This isn't X. It's Y." framing. Both violate the writing rules. `SITE-COPY-V1.md` fixes all of it.
5. **Half-built dark mode.** A theme toggle exists but pages hardcode light glass over fixed images. Remove the toggle for launch; the day-arc concept below is the better ambition.
6. **Dead weight in the bundle.** ComponentShowcase (1,437 lines) is routed in production; AIChatBox, DashboardLayout, Map, CookieConsent, and ExitIntentPopup are unused or unwanted. Delete.
7. **Fact drift.** $20M vs $2M funding deployed, "since 2011" vs "15 years in crypto", regencivics.com vs regencivics.earth, 100+ vs 40+ countries. One source of truth, verified by Rye, used everywhere.
8. **Small correctness issues.** Buttons nested inside links (a11y), Speaking topics marked up as schema.org Events (wrong type), scroll position reset breaking back-button, cream-on-gold button contrast.

### Upgrade ideas adopted into the phases

- **The Day Arc.** The site lives on Earth time: accent palette and background light shift subtly through dawn, midday, dusk, and night, either by scroll position on long pages or by the visitor's local time. The same arc drives the rebuilt book (see `BOOK-REDESIGN-PLAN.md`). This replaces dark mode with something that means something.
- **Quest-frame conversion.** CTAs become quests ("Start Your Quest"), and the contact page becomes a short choose-your-path flow (land project / health reset / speaking / other) that feels like character creation instead of a form.
- **The Games shelf.** SEEDS, Hypha, Heart Collaborative, and ReGen Civics presented as game boxes with stats (players, years active, world size) that open into case studies.
- **One signature interaction per page** instead of five generic ones. Example: a mycelium canvas in the Hypha chapter that grows threads toward the cursor.
- **Title-screen hero.** The multiplayer.earth wordmark assembles like a game title screen on first load, once, quickly, and never again that session.

## Infrastructure status

- Railway service `multiplayer-earth` created in the ReGen Civics project, linked to the GitHub repo (2026-07-04).
- Custom domains `multiplayer.earth` and `www.multiplayer.earth` registered on the service; DNS records handed to Rye for Namecheap.
- Companion docs: `SITE-COPY-V1.md` (all v1 wording, Rye edits), `BOOK-REDESIGN-PLAN.md` (book rebuild).

## Needs from Rye (only when we hit them)

- DNS access for multiplayer.earth (Phase 0.5).
- The three lost PDFs (SEEDS / Hypha / ReGen deep dives) or a decision to rebuild them.
- Exact hero wording sign-off (Phase 1.1) and verification of the public numbers (Phase 1.5).
- 2-3 collaborator testimonials if we want them on Play With Me (optional, Phase 3).

Everything else runs without handoffs.
