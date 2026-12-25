/*
 * The writings, whole. Rye's archive: his words stay as he wrote them (typos
 * too); only the layout is ours. A piece is written in a loose markdown, see
 * lib/blogHeadings.ts: blank lines between paragraphs, "## " and "### " for
 * headings, "- " and "1. " for lists, "> " or a pair of straight quotes for a
 * quotation, "..." alone for a pause, "_[our note] ..._" for a line that is ours.
 * Headings, stress, links and hyphens stand as they do in his originals.
 * data/blogIndex.ts is the light list the other pages read: keep the two in
 * step (server/blogIndex.test.ts does).
 */

import type { Source, Topic } from "./blogIndex";

export { topics as categories } from "./blogIndex";

export interface BlogPost {
  slug: string;
  title: string;
  /** the line his own first title carried, when it says more than ours */
  subtitle?: string;
  /** a line of his own from the piece (server/blogPosts.test.ts names the four that aren't) */
  excerpt: string;
  /** the day it was first posted: LinkedIn's is in the post's id, Steemit and Medium print theirs */
  date: string;
  category: Topic;
  source: Source;
  /** where it was first posted; empty for a piece written for this site */
  sourceUrl: string;
  /** who the original names as its author, when that isn't Rye */
  by?: string;
  /** our copy stops before the original does: the page says so and links to the rest ("members": only Medium's paying members can read it there) */
  cut?: boolean | "members";
  /** the text opens with a note about our copy, not with the piece itself: drawn small, with the file it speaks of beside it */
  note?: { href: string; label: string };
  content: string;
  image?: string;
  /** what the cover shows, in one line */
  imageAlt?: string;
}

/** Calculate reading time in minutes based on word count (200 wpm average). A mark standing alone, like " - ", is not a word. */
export function getReadingTime(content: string): number {
  const words = content.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return Math.max(1, Math.ceil(words / 200));
}

export const blogPosts: BlogPost[] = [
  {
    slug: "governance-without-hierarchy",
    title: "Governance Without Hierarchy: What We Learned Building Hypha DAO",
    excerpt: "What worked at Hypha, what we got wrong, and why I've stopped asking how to eliminate hierarchy.",
    date: "2026-02-20",
    category: "regenerative-economics",
    source: "here",
    sourceUrl: "",
    image: "/images/book/ch6-assembly-decision.webp",
    imageAlt: "Villagers around a long table under lanterns, deciding over a hand-drawn map",
    content: `I've been working on governance without hierarchy since 2017. I came to it as a daily practice, with real people, real money, and real consequences when we got it wrong.

The question that started it was simple enough: can a group of people scattered across the planet coordinate complex work, allocate real resources, and make binding decisions without anyone being in charge?

After years of building Hypha DAO and the DHO (Decentralized Holonic Organization) tools that powered it, I can tell you the answer is yes, with some caveats most governance idealists don't want to hear.

## Why Hierarchy Keeps Winning

Hierarchy keeps winning because it works, in the narrow sense that decisions get made and things get built. It works unfairly, and it can't last, but it works.

Every alternative governance experiment I've watched fail (and I've watched plenty) failed for the same reason. They confused "no hierarchy" with "no structure." They thought removing the boss meant removing every way of coordinating. What they got was paralysis, or shadow hierarchies where the most charismatic or persistent voices ran things with no accountability at all.

When we started building the tools that would become Hypha in 2019, we knew we needed real structure: the kind that spreads power out and keeps it in plain sight.

## The DHO: Wholes Within Wholes

Most DAOs are democracies bolted onto treasuries. Token holders vote on proposals, and whoever holds the most tokens has the most power. That's plutocracy with extra steps.

We built something else and called it a DHO, a Decentralized Holonic Organization, because the word "holonic" carries something "autonomous" misses. A holon is whole in itself and part of a larger whole at the same time, like a cell in an organ in a body. Each level has its own integrity and its own governance while it feeds something bigger.

In practice, it came down to three things.

**We separated governance power from economic value.** In most DAOs, your voting power is proportional to your token holdings. In a DHO, governance tokens (what we called Voice) couldn't be bought or sold. You earned them through contribution. A developer in Bali and a community organizer in Costa Rica carried governance weight in proportion to what they contributed. Money couldn't buy a bigger voice.

**We built fractal governance contexts.** Most decisions don't need a vote from the whole organization. We created Circles (long-term teams), Squads (short-term project teams), and Guilds (learning and exploration groups). Each had its own governance scope. The product circle made product decisions. Organizational policy went to the whole community. People voted only on what they understood and what affected them.

**We made compensation transparent and proposal-based.** No manager set anyone's salary. Every member proposed their own contribution and compensation, and the community voted on whether the value offered matched the value requested. We called it "Value In = Value Out." It was uncomfortable at first. Then it became the most honest compensation system any of us had ever worked in.

## What Worked

Consent-based decision making worked. Consensus asks everyone to agree. Consent lets a proposal pass unless someone has a reasoned objection. Consensus paralyzes. Consent moves.

The seasonal rhythm worked. Every three months, members re-proposed their roles. That sounds unstable, but it kept us honest. People couldn't coast, and contributions stayed visible. When someone's gifts fit better somewhere else in the ecosystem, they moved there naturally, without the trauma of being fired.

Radical transparency worked. Every proposal, every vote, and every payment was visible on-chain. When you can see where every token goes and who voted for what, a different kind of trust grows. You stop needing to trust an authority, because you can trust the system itself.

The self-employment model worked. Everyone in Hypha was a contractor. We did that out of philosophical commitment, and saving money had nothing to do with it. We believed the employer-employee relationship is hierarchical at its root, and you can't build non-hierarchical governance on top of a hierarchical employment structure.

If you want to see how we structured all of this, the Hypha Handbook (V0.3) walks through everything from compensation bands to proposal types to the cultural agreements that held it together. [Download the Hypha Handbook here](/storage/multiplayer/legacy/iKjnhQwWfucduwbb.pdf).

## What We Got Wrong

We underestimated how hard onboarding is. Self-governance is a skill, and most people have spent their whole working lives being told what to do. Drop someone into a system where they have to name their own contribution, propose their own compensation, and find their way through consent-based voting, and they get overwhelmed. New members needed far more scaffolding than we built.

We struggled with accountability at scale. When Hypha was 15 people, everyone knew what everyone else was doing. At 50, that broke down. The fractal governance helped, but we never fully solved how to keep people accountable without monitoring structures that felt hierarchical.

We learned that "no hierarchy" doesn't mean "no leadership." Groups still need people who synthesize information, hold context, and help the group see what it can't see on its own. In a DHO, leadership is earned and temporary, and nobody holds it for life. But we were sometimes too allergic to the word "leadership" to let it do its job.

And governance fatigue is real. When every decision needs a proposal and a vote, people burn out on participating. We needed a better balance between democratic participation and simple delegation. Some decisions belong with the person closest to the work.

## The Deeper Pattern

Nearly a decade into this work, I've come to believe the problem is concentrated power, and hierarchy is only its most visible form.

You can concentrate power in a flat organization as easily as in a tall one. You just do it through information asymmetry, social capital, and meeting fatigue instead of org charts.

So I've stopped asking how to eliminate hierarchy. The question I ask now is how to design governance systems where power flows to where it's needed, stays only as long as it's needed, and remains accountable to the people it affects.

That's what we were building with Hypha: living structure. Structure that could grow, adapt, and reorganize itself the way a forest does. Factories don't do that.

[youtube:A4wkSnXnNdU] How to do a DHO/DAO: Guide for groups building new paradigm organizations

## Where This Goes Next

I'm now bringing these governance patterns into ReGen Civics, into village economy design. A village of 144 families faces the same governance challenges as a global DAO. How do you allocate shared resources? How do you make decisions that affect everyone? How do you handle conflict? How do you keep power from concentrating?

The tools we built at Hypha translate directly into civic infrastructure: the proposal systems, the consent-based voting, the fractal circles, the transparent compensation. In a village, the stakes are tangible. In a DAO you vote on a software feature. In a village you vote on where the water goes.

I think that's where decentralized governance matters most: in the places where people live, grow food, raise children, and share land, far more than in crypto protocols. The technology we built was always meant for those real-world coordination problems. Now it's time to put it to work there.

If you're experimenting with non-hierarchical governance in your organization, community, or project, I'd love to hear what you're learning. The more of us who share honest accounts of what works and what doesn't, the faster we all get better at this.`
  },
  {
    slug: "designing-crypto-regenerative-lens",
    title: "Designing Crypto Systems with a Regenerative Lens",
    excerpt: "15 years of building in crypto taught me that the technology works fine. The tokenomics are the problem. Here's what regenerative economic design actually looks like.",
    date: "2026-02-20",
    category: "regenerative-economics",
    source: "here",
    sourceUrl: "",
    image: "/images/book/ch3-game-board.webp",
    imageAlt: "Neighbors of all ages in a round-beamed hall, reading a game board on the wall together",
    content: `I've been building in crypto since 2011. That's 15 years of watching this space promise to change the world while mostly just changing who holds the money.

I've seen the early Bitcoin days when we genuinely believed we were building freedom tools. I've watched the ICO mania, the DeFi summer, the NFT frenzy, the meme coin casino. And through all of it I kept coming back to the same question that started my entire journey:

**Can we design money that serves life instead of extracting from it?**

That question led me to co-create SEEDS, a regenerative economic system that reached over $20 million in deployed funding and 10,000+ citizens across our Earth. It led me to help build Hypha DAO, decentralized governance tools for organizations that want to operate without hierarchy. And now it's leading me into ReGen Civics, where I'm bringing everything I've learned into village economy design.

Here's what 15 years taught me about designing crypto systems that actually regenerate rather than extract.

## The Problem Isn't the Technology

Most crypto projects fail at the design level, not the technical level. The code works fine. The tokenomics are the problem.

When you design a token that rewards holding over using, you've created digital gold. And gold, for all its beauty, doesn't feed anyone. It doesn't restore a watershed. It doesn't build housing for families.

When you design a token that gains value through scarcity alone, you've recreated the exact power dynamics that fiat currency already imposes. You've just moved the priesthood from central bankers to early adopters and whales.

I wrote about this back in 2019 when I published "The Bitcoin Revolution and Why We Don't Want It." Bitcoin created a superior version of gold. But we need something else entirely to replace the role that money plays in our daily lives.

## Three Design Principles I've Learned the Hard Way

### 1. Money Should Have a Metabolism

In the natural world, nothing is immortal. Everything cycles through growth and decay. Leaves fall, decompose, and feed the next season's growth. This is how healthy systems work.

But our money is designed to be immortal. It never decays. It compounds on itself forever. And this single design choice is responsible for more ecological destruction than almost any other human invention.

When we designed SEEDS, we took a different approach. Instead of demurrage (which penalizes holding), we designed the currency to be stable. When demand for SEEDS increases, the protocol mints new tokens. But here's the key: those new tokens don't go to speculators or early holders. They get redistributed to projects creating local food systems, regenerating degraded land, building community infrastructure, and laying the other foundations for a regenerative economy that our financial system would serve and be based on.

The idea is that the currency stays stable and useful for daily transactions while the growth in demand directly funds the regenerative work that gives the currency its real value in the first place. Money circulates. Value flows toward life. The economy and the ecology reinforce each other.

I'll be honest about what happened. We designed these stability protocols but our first version didn't survive the initial period of volatility. The stabilization mechanisms were never fully live and able to be tested in real conditions. We're now working on a new version that addresses what we learned from that experience. The core design is sound. The execution needs to be more resilient.

This is the hard truth about building alternative economic systems. You don't get a sandbox. You're testing monetary theory with real people's livelihoods. And that demands a level of engineering rigor that most crypto projects never bother with.

If you want to go deeper on how SEEDS approached the evolution of money from gold to dollars to Bitcoin and beyond, this episode from our Journey to Regenerative Civilizations series walks through the full design thinking.

[youtube:qF5aEd0d1SI] Evolution of Money: Gold, Dollars, Bitcoin, SEEDS

### 2. Reward Contribution, Not Consumption

Bitcoin rewards energy consumption. Proof of work, at its core, says "whoever burns the most energy wins." Even proof of stake just says "whoever already has the most, gets the most." Neither of these track any meaningful contribution to the network or the world.

What if your economic system could actually see and reward regenerative action?

With SEEDS we built systems where planting trees, building community gardens, volunteering, and educating others all generated economic rewards. Not as charity. As recognition that these activities create genuine value that our current economic system is blind to.

The technical challenge here is verification. How do you prove someone actually planted a tree and didn't just take a photo of one? We experimented with peer verification, community attestation, and reputation systems. None of them were perfect. But they were all better than rewarding nothing but capital accumulation.

The next generation of regenerative crypto needs to get serious about what I call "proof of contribution." Not proof of work, not proof of stake, but proof that you actually did something that made the world more alive.

### 3. Governance Must Be Distributed from Day One

I've watched too many "decentralized" projects operate with a small team making all the real decisions while token holders rubber-stamp proposals they barely read. That's not decentralization. That's theater.

At Hypha DAO we built tools for genuine distributed governance. Compensation, role assignment, proposal creation, and voting that didn't require anyone's permission to participate in. It was messy. It was slow sometimes. People disagreed loudly and often.

And it worked.

The key insight was that governance isn't just about voting on proposals. It's about who gets to create proposals in the first place. It's about how information flows. It's about whether a farmer in Guatemala has the same practical ability to shape the system as a developer in Berlin.

If your crypto project has a "core team" that controls the roadmap, the treasury, and the narrative, you haven't built a decentralized system. You've built a startup with a token.

## What Regenerative Crypto Actually Looks Like

Here's what I think the next wave needs to get right.

**Local circulation over global speculation.** The most powerful thing a currency can do is keep value circulating within a community. When I spend money at my neighbor's farm stand and she spends it at the local repair shop and they spend it on locally sourced materials, that single unit of currency has generated three rounds of real economic activity. Design for that. Not for trading volume on Binance.

**Transparent impact tracking.** Every transaction in a regenerative system should contribute to a visible picture of ecological and social health. How many trees were planted? How much soil was built? How many families housed? This isn't just nice to have. It's how you build trust with communities that have been burned by every previous "revolutionary" financial product.

**Interoperability with existing systems.** This is where a lot of idealistic projects die. You can't ask a single mother to convert her grocery money into your experimental token. Regenerative crypto needs clean on-ramps and off-ramps to fiat. It needs to work at the point of sale. It needs to be simpler than cash, not harder.

**Aligned incentives at every layer.** The people building the system, the people governing it, and the people using it daily should all benefit from the same outcomes. If developers get rich while users get confused, you've failed. If governors accumulate power while communities lose agency, you've failed. Design the incentives so that the only way anyone wins is if the whole system gets healthier.

## The Honest Truth About Where We Are

I'm not going to pretend we've solved this. SEEDS reached thousands of people and deployed real funding toward regenerative projects. But it also faced the brutal reality that building alternative economic systems inside a dominant extractive economy is like trying to grow a food forest in a parking lot. You can do it. But the concrete fights you every step of the way.

The crypto space in 2026 is still dominated by speculation. Most of the money flowing through these systems is chasing returns, not regeneration. And the regulatory environment is making it harder, not easier, to experiment with alternative economic designs.

But here's what keeps me building.

Every village economy I've studied, every indigenous economic system I've learned from, every functioning commons I've participated in... they all share something that our modern financial system completely lacks. They track real contribution. They circulate resources. They decay and renew. They're governed by the people who use them.

These aren't new ideas. They're ancient ideas that we now have the technical infrastructure to implement at scale.

The question isn't whether regenerative crypto is possible. The question is whether enough of us are willing to stop chasing the next 100x and start building systems that our grandchildren will actually want to inherit.

I think we are. And I think the tools are ready.

If you're building in this space or want to explore what a regenerative economic system could look like for your community, I'd genuinely love to hear from you.`
  },
  {
    slug: "neighbourgood-blueprint",
    title: "Our NeighbourGood: A Blueprint for Co-Creating Societies Designed for the 21st Century and Beyond",
    excerpt: "The original inspiration and blueprint for regenerative village organizing that started it all.",
    date: "2017-07-14",
    category: "village-design",
    source: "steemit",
    sourceUrl: "https://steemit.com/permaculture/@rieki/our-neighbourgood-a-blueprint-for-co-creating-societies-designed-for-the-21st-century-and-beyond",
    image: "/images/covers/owvbnOxfSkHvULCu-960.webp",
    imageAlt: "A round village seen from above: living roofs, garden beds and children around a shared fire",
    note: { href: "/storage/multiplayer/legacy/RkIIOGRbRQxLbRuC.pdf", label: "Download the PDF" },
    content: `Our NeighbourGood: A Blueprint for Co-Creating Societies Designed for the 21st Century and Beyond

This is a summary of the original NeighbourGood Blueprint. For the full document with illustrations, download the PDF below.

## The Core Question

Where, as a society, are we headed? And what is it we aim to accomplish? These are the most important questions we could ever ask, yet our culture has been drifting along "developing" for development's sake without a shared answer.

Our NeighbourGood seeks to remedy this absence by creating an image for a beautiful society. One where access to beautiful housing, nutrient-dense food, pure water, clean air, deep relationships, and passion-driven lifestyles is abundant and sacred.

## Beyond Financial Capital

Our societies apply disproportionate value to a single form of capital: financial. But financial wealth alone doesn't bring security or happiness. The wealthiest societies that have yet to come will give equal focus towards developing all 10 forms of capital: Experiential, Intellectual, Spiritual, Social, Material, Financial, Living, Cultural, Health, and Time.

When we diversify our capital beyond money, we create true wealth, security, and abundance that can't be wiped out by market disruption.

## Radical Decentralization

The promise of new technologies is decentralization. But why stop at currency? The NeighbourGood proposes we radically decentralize the meeting of all our needs. Our technology and knowledge have provided us with affordable, effective systems for meeting basic needs in local ecologies that would be virtually unaffected by global market disruption.

## The HEART Framework

The NeighbourGood is built on HEART-centric ethics:

(H) Holism: Seeing the whole system, not just parts
(E) Ecocentrism: Placing ecology at the center of decision-making
(A) Altruism: Designing for collective benefit
(R) Regenerative: Building systems that restore rather than extract
(T) Transformative: Creating fundamental shifts, not surface-level changes

## From Blueprint to Action

This blueprint laid the groundwork for everything that followed: SEEDS (a regenerative economic system), Hypha DAO (decentralized governance tools), and now ReGen Civics (regenerative civic infrastructure).

The full document covers governance structures, land stewardship models, community organizing frameworks, economic design, and practical steps for getting started.

[Download the full Blueprint PDF](/storage/multiplayer/legacy/RkIIOGRbRQxLbRuC.pdf)`
  },
  {
    slug: "greatest-gift",
    title: "The Greatest Gift I Could Ever Give: A Gift That Cannot Be Bought Nor Paid For",
    excerpt: "The gift I will give my children will be a space of love on their own piece of mother earth.",
    date: "2017-08-27",
    category: "philosophy",
    source: "steemit",
    sourceUrl: "https://steemit.com/nature/@rieki/the-greatest-gift-i-could-ever-give-or-hope-to-give-a-gift-that-can-not-be-bought-nor-paid-for",
    image: "/images/covers/izBZwNmUtEdwSoEB-960.webp",
    imageAlt: "A mother, father and child reading together under a wide old oak",
    content: `The greatest gift I could ever give...

will be the gift I will give to my children! This gift is not a business, nor a bank account and trust fund. This gift is not a family legacy nor an image to uphold. This is a gift that cannot be bought nor paid for. The gift I will give my children will be a space of love on their own piece of mother earth.

## A Space of love

A space of love where all the fruits and flowers, birds and bees are buzzing for them as they have been in a relationship their whole lives! A paradise garden to grow up in where all their needs will be met with minimal effort (effort, that can be considered play).

I will gift them access from birth to water fresh from a spring: living, breathing, free water!

I will give them years of my dedication towards planning, planting and preparing forests filled with an abundant diversity of wild, fresh and free foods to taste the bounty our majestic world offers! Forests that were planted with them in mind and imprinted with my (and their) DNA from inception, to provide health no other source can rival. A forest that will continue to thrive well after I am gone and provide them will abundance their whole lives!

I will provide for them an ecological system that frees my wife and I from the necessity to 'work' to provide for our children. Giving us the freedom and ability to gift our full love, devotion, and attention!

I will gift my children with an environment free from the mental, physical, and emotional toxins of our dominant society; A domain where all their needs to be healthy and creative are near-effortlessly provided for them, through the cycles and patterns of our natural world.

## Freedom

The greatest gift I could ever hope to give will be the gift of ultimate freedom! Freedom to pursue whatever passions or creativities they are inspired to pursue, never confining nor programming them!

I will gift them with unhindered access to infinite knowledge! Not through our media, schooling, books or Internet (that will come much later), but with the gift of relationship and access to our natural pristine world. A part of the earth that I will transform into a paradise for them!

I will gift them a place to go and ponder the mysteries and connect with their inner beings, I will gift them the basic tools of contemplation and meditation (if they aren't already superior to mine). I will gift them an environment to exercise their innate ability to deeply and intimately connect with our natural world and other living beings in their loving domain, honing their metaphysical abilities and evolving into the next form of mankind.

They will have a vastly greater freedom to dictate their decisions, free from the constant war over our attentions (advertising) our children in our cultures face today! A war that has never been in our children's best interests, nor from a place of love...

## Our NeighbourGood

If I am able, the greatest gift I would be able to give them is a new, more-beautiful, connected and free society to grow up in. Where other children and families are living just as free and connected to our earth and each other. The greatest gift I could ever give was everything I now wish I had, a life that I realize now would be everything I would have needed to thrive. I will be there for my child every step of their journey, not forcing my ideologies, but allowing their ideologies to flourish in a healthy, free and wild environment designed for them!

## The Gift of Life

The greatest gift I could ever give would be the gift of ultimate freedom, the gift of life, the gift of vitality, a gift that our earth has generously and without supposition gifted to me. It wasn't until quite recently that I realized this offer that has been there my whole life.

My desire, and best gift that I could ever hope to give; would be to create a new, more beautiful and free society. The next evolution in humanity to carry us forward.

The greatest gift I could ever have is to create my life and our society as best as I can possibly imagine and let my children start from there, so they can build the best life they can possibly imagine (which is well beyond our imagination)!

I was inspired to share this thought as one of Eco-Trains questions of the week! Check us out and if you're on the same journey, feel free to hop on board! :)

Another Car on the Eco-Train!
Rieki
Word-Smithing New Societies
ON-THC
Our NeighbourGood and The HEART Collaborative`
  },
  {
    slug: "overpopulation-myth",
    title: "Overpopulation: A Dangerous Myth: Why Population Growth Is Wonderful News",
    subtitle: "Over-Population: A Dangerous Myth or Benevolent Mass Suicide? Why Population Growth Is Wonderful News! A Short Thought Exercise.",
    excerpt: "I once believed that human population growth was one of the greatest threats to our species (and others') survival. I now believe the exact opposite!",
    date: "2017-09-08",
    category: "philosophy",
    source: "steemit",
    sourceUrl: "https://steemit.com/philosophy/@rieki/or-or-over-population-or-or-a-dangerous-myth-or-benevolent-mass-suicide-why-population-growth-is-wonderful-news-a-short-thought",
    image: "/images/covers/SSmCNHeHjMfLGrst-960.webp",
    imageAlt: "A watercolor map of the world, green and blue, framed by leaves and coral",
    content: `After reading this, you may no longer feel guilty about your secret (evil) desire to parent 3 children! I once believed that human population growth was one of the greatest threats to our species (and others') survival. I now believe the exact opposite!

## The Facts of Population Growth

_[our note] The chart that stood here, of the world's population and its growth rate, came from [Our World in Data](https://ourworldindata.org/population-growth)._

As we see here the growth rate is declining. We went through a period of intense growth and we are starting to reach maturity. In fact this pattern is extremely common in our natural world. It is one of the most common patterns all of us humans have personally experienced. The growth pattern of a baby...

## The Meta-Human

The weight (population) of a baby (meta-human) over time before birth.

The growth rate of a baby (meta-human).

_[our note] A chart stood under each of these two lines. Both are still in [the original on Steemit](https://steemit.com/philosophy/@rieki/or-or-over-population-or-or-a-dangerous-myth-or-benevolent-mass-suicide-why-population-growth-is-wonderful-news-a-short-thought)._

As we see these charts are nearly identical to the charts we see for population growth rates and overall size.

I discuss the idea of all of humanity birthing into a meta-human (as in a higher/second order human, formed by a merging of potential of all of humanity), if this interests you I go into more detail [here](https://steemit.com/curation/@rieki/a-mother-and-her-children-the-birth-of-humanity). Given my premises, and if we continue to follow these same trends; I believe we will be creating the "birth" of the meta-human around 2040-2060 (or possibly sooner)!

So, this assumes humanity should soon find homeostasis around 11-12 billion people.

"Isn't 12 billion people too much?!? 7 Billion is already too much!" - Thoughts

## We Don't Have A Population Problem!

### We Have a Land Use and Resource Management Problem

I propose in Our NeighbourGood a society where every family would have 1 hectare (2.4 acres) of land.

I received a comment:

"I don't think that over 7 billion people can be dispersed at that kind of population density."

I responded with something to this effect (this is also an inspiration for this post):

- There are ~4.9 Billion Hectares of presently cultivated arable land
- There are 4 Billion Hectares of forest.
- There are 12 Billion Hectares of "usable land" on earth

We are developing methods to reverse desertification. If we re-green many of our earths deserts we would be able to claim these lands for our living as well! Many of our deserts today were once lush tropical paradises until humans mistreated the landscape (often cutting down whole forests to build navies that end up at the bottom of the ocean). If we are able to create the desert, we are able to create the forest again! Just for fun, how humans created the Sahara desert!

So, let's imagine we are able to do that in its entirety and bring earth into a majestic paradise. There is a total of 51 billion hectares of land available on earth for human habitat (if we are creative enough).

I outlined in the proposal 1 hectare of land per family unit (roughly 1-5 people). So, this proposal could theoretically accommodate a maximum of 50-250 Billion people and could with today's usable land accommodate 12-60 billion people. Even if I'm being completely outrageous in my figures, it's still a far cry from the paltry 7 Billion we see today. We just have extremely ineffective and wasteful land-use practices at present. Just think of how much land is unused with our inefficient 'commercial' and 'residential' buildings where effectively they are unoccupied over half the day...

Each hectare of land would be heavily designed and manicured. (This proposal designates that roughly 1/2 to 3/4 of the land per hectare is meant to cultivate a mature forest). Just 1/2 of one acre (~1/5 of a hectare) of land has been demonstrated (with our still limited knowledge of effective land use) to entirely provide a family with its needs.. So, offering 2.4 acres per family would certainly fulfill this requirement and then some! Further, these homesteads are able to produce excess to support any city-dwellers with the highest quality produce available.

This proposal would not only create forests covering half the land mass 25 Billion acres, but also be able to accommodate 200-250 billion people if seen to it's maximum potential (this doesn't accommodate other life, so I would never propose this population growth, just demonstrating the potential to support life on our planet). At this point however, we would have learned the process to cultivate other planets as well. So, a creation for another time...

## The Problem Is The Solution

- How do we replant our deserts into forests?
- How do we clean up all the plastic and pollution littering the landscape?
- How do we create majestic paradise gardens covering our planet?

We give land to people to make a paradise on. To do this, we're going to need people, billions and billions of people! If every inch of our planet had a ecologically-minded steward focused on increasing diversity, growing abundance and creating more beauty. Our world would within a few short years be transformed into a global paradise!

With a myopic perspective we can view population growth as a problem, and if we continue our consumption and destructive habits it will be.

Similar to the growth and consumption patterns of a growing baby, if the patterns didn't change the baby would die, taking its mother along. Fortunately, the patterns do evolve, and a birth occurs. This evolution is happening! Millions of people are beginning to realize that our present system has played out its role and is in need of a transition. That is what Our NeighbourGood is about, transitioning us into the new paradigm!

**So, population growth isn't a problem to our ecological crisis. Population growth is a solution, as long as we implement it correctly!**

## What's This About Benevolent Suicide?

A crazy idea, I know! I hear far too often people talking about how terrible it is that there are so many people. But, who do they figure should be removed for their perceived balance to be restored?

Well, many of these people are too kind at heart to commit murder, so I guess the only rational thing to do would be to... Read this post and realize that over-population is a myth. A dangerous myth that gives an 'ethical' backing for war, murder, and genocide.

As people die others can sit back and consider it a benefit to humanity as a whole. As if we're trimming off the cancer cells... That is not the case, and this idea has to be replaced so that we can continue on our path to birthing a new paradigm!`
  },
  {
    slug: "food-rediscoveries",
    title: "Little-Known Rediscoveries and Thoughts on Food That Continue to Amaze Me",
    subtitle: "♪Would The Real Paleo Please Stand Up, Please Stand Up♪!",
    excerpt: "Our culture encourages us to look at our world (nature and our food) as if it is a machine, dead and lifeless.",
    date: "2017-06-29",
    category: "health",
    source: "steemit",
    sourceUrl: "https://steemit.com/health/@rieki/little-known-rediscoveries-and-thoughts-on-food-that-continue-to-amaze-me",
    cut: true,
    image: "/images/covers/jpujVgHDsYEmLklA-960.webp",
    imageAlt: "A woman gathering mushrooms in a forest full of figs, pears and berries",
    content: `Before we get started, [did you know plants can see](https://www.youtube.com/watch?v=couHXnRdIc4)?!

## Fad diets, why do they always come up short?!

Our relationship with our food goes far deeper than the few functions our culture recognizes. Our culture encourages us to look at our world (nature and our food) as if it is a machine, dead and lifeless. We tend to forget to remember that it is all alive, fluid, intelligent and conscious.

Western culture gives far too much recognition to macro nutrients (fat, sugar/carbs, protein) and have only recently begun to consider the micro-nutrients (vitamins, minerals, etc). Just because a food has "nutrients" in it, doesn't mean that our bodies can use them, this is called bioavailability. Not every calorie is created equal.

I have found that our dominant western culture doesn't recognize what I consider the most essential elements and relationships with our food. I'm going to start complex, but I will make it really simple at the end :)

## Vital Energy

(chi, qi, prana, etc)

All of life, including plants contain life promoting energy, connected to the energy you feel when you bite on tin foil, or when we power a light with a potato. The moment we disconnect a plant from it's energy source (pick it) it begins to lose this energy and slowly become lifeless. This isn't some unnoticed phenomenon, our mouths can taste it (nothing compares to biting into a tree ripened fruit plucked straight from the earth), or greens in how they lose their vigor hours after being picked.

## Microbiological Life

(fungi, bacteria, mitochondria, etc)

> A single teaspoon (1 gram) of rich garden soil can hold up to one billion bacteria, several yards of fungal filaments, several thousand protozoa, and scores of nematodes. -Kathy Merrifield

Living (soil not sprayed with poison) soil contains an abundance of life! These other beings are not only for keeping healthy soil and plants they are essential for digesting and breaking down our food.

They are also responsible for up to 30%(possibly more) of our gene expression! We're not just independent human cells, we're a symbiotic world of organisms (trillions of other living organisms, even outnumbering human cells operating this thing called a body!) We need to maintain a healthy diverse balance of these organisms in order to function optimally.

This is where fermented(living) foods play such a vital role. If the food comes from healthy soil, the dirtier the better :) "eat dirt" is actually a healthy suggestion (if you have healthy dirt) :)

## Potential Hydrogen

(Commonly known as 'ph')

Maintaining a balanced to slightly alkaline ph is something our bodies are constantly striving to achieve. A detour from this balance can kill us. Consuming a high acid diet (this includes protein, which is an acid) wrecks havoc on our system as our bodies strive to maintain balance by pulling alkaline deposits (from bone, teeth, etc) to balance the system. Having a slightly alkaline diet is essential for proper function.

## Medicinal Quality

(Food as medicine)

Anything we eat is either curing dis-ease or bringing dis-ease. Consuming highly medicinal foods regularly ensures a healthy ecosystem and promotes proper balance. Nature has provided us powerful plants especially psychotropic and highly medicinal plants like flowers, leaves and fungi (virtually non-existent in our dominant diets) to cure ourselves of any ailments. Nature has provided us powerful medicine to be found virtually anywhere. Check out wild lettuce and dandelion as just two simple prolific examples of 'weeds' as medicine. All this without the chronic 'negative side effects' of western medicine. Best part, plant medicine is often accompanied by extremely positive/enjoyable effects! :)

## Raw (living) vs Cooked (less living)

The majority of our food loses some of the functions mentioned above namely vital energy and biological life when heated past 42 C. Sometimes heating can change an alkaline food into an acid. Further, heating food past this temperature changes the molecular structure of many chemicals, decreasing their bioavailability and sometimes worse (like turning them into a toxin).

Why do you think cooking food decreases/alters the flavour of our food so drastically? It's not just the flavor that we're diminishing/altering.

I don't consume a fully raw diet, and some foods are healthier cooked (I'll explain a post later on this). However, getting regular raw foods in our diet will ensure we aren't missing out on these vital enzymes!

## Local Foods In Season

Eating foods in season, isn't just a hip thing to do, it's also the cheapest thing to do! Nature provides food for us that is best adapted for seasonal demands.

Short example: The same organisms that cause the flu in humans are present around the plants that are in your environment, and these plants create medicine to protect themselves. So, by consuming the local plant, you consume medicine for your specific environments. (This is a highly simplified example, for more see or read 'The Secret Life of Plants')

This expands to seasonal adaptations as well, where the plants growing in a particular season are better adapted for providing you optimal health, comfort and vitality for that season. This also ensures diversity in our diets throughout the year.

## Complex Food Combinations

As a culture we have a created a paradox of eating, we have limited overall diet diversity, while simultaneously combining intensely diverse foods at meal time.

Some foods should not be consumed at the same time (especially complex carbs and animal proteins) As each food category requires a unique stomach environment to digest the food. Sometimes these environments conflict resulting in 'indigestion'.

Contrary to popular belief "protein farts" are not healthy nor normal. Our digestion process is much more complex than just in the gut, so even if we do not fully follow these rules we still partially digest most foods. This recommendation is to better fully digest our food gaining the most benefits from it.

## Eat The Rainbow

Metaphysical: Each color represents a vibrational frequency that corresponds to an energy portal (chakra) in our bodies. Physically speaking they are vibrating at different frequencies and these frequencies interact with our bodies and denote varied amounts of nutrients. So, simply it's important to get a good diversity to nourish our whole beings and imbibe ourselves with all the frequency patterns required and nutrition to thrive. Plus it tastes delicious and looks beautiful :)

## Taste It All

Proving eating healthy is not boring :)

Many people have certain flavors they enjoy, whether it's sweet, umami, sour, astringent, pungent, bitter or salty. Each flavor has various chemical and energetic qualities that are required for balance. Ayurvedic and Chinese medicine often use flavors to determine healing qualities of foods. Often times we find we completely ignore a flavor category, this causes a imbalance as we're not receiving the nutrients associated with that flavour!

## Sound Complex?

Let's make this simple!

How did humanity evolve for hundreds of thousands of years before the advent of agriculture (relatively new invention) and industrial agriculture (intensely recent invention)? We walked around from singular (non-combining) food source to food source. Plucking food right off the tree/bush/vine and into our mouths, straight from the healthy soil into our bodies.

For meat eaters, our ancestors didn't go on a hunt, just to come back and mash some seeds and bake bread to make a sandwich. They had a fire ceremony and ate the deer, alone! (Maybe after quickly gathering a few leaves and herbs for flavour and medicine.)

Our food was Inevitably local, inevitably in season, inevitably high in qi (energetically alive, within a few hours of gathering), inevitably from healthy and diverse ecosystems. So, the only reason it's "complicated" today, is because our culture made it so!`
  },
  {
    slug: "lead-with-heart",
    title: "Lead with Heart, Manage with Mind: If You Feel Lost, This May Help",
    excerpt: "I was employing my Mind to the wrong task: Mind is not a leader, Mind is a manager!",
    date: "2017-06-29",
    category: "philosophy",
    source: "steemit",
    sourceUrl: "https://steemit.com/spirituality/@rieki/lead-with-heart-manage-with-mind-if-you-feel-lost-this-may-help-you-as-much-as-it-helped-me",
    image: "/images/covers/vrGAIidDzIkJxQyR-960.webp",
    imageAlt: "People and animals holding hands in a ring around a glowing heart with roots and branches",
    content: `Lead with Heart, Manage with Mind

This phrase for me has been one of my greatest insight this year. Learning to listen to my Heart, employing tools to let it speak louder, and making Heart-based decisions has given my life a calm, lucid, clarity, while simultaneously existing in a state of unknowing. This state of unknowing used to be a source of stress, until I realized that I would never conquer that state of unknowing, I discovered that the stress was caused by my Minds's desire to know in order to decide.

There are too many decisions to be made in our lives; often times choices have seemingly countless alternatives. I have spent hours/days/weeks/years logically mulling over decisions and still finding myself without a sure answer.

When I employ my Mind to logically try to deduce a decision, I can never obtain 100% clarity; it's always a ratio (think, 'ratio'nal decisions) of certainty. Due to this, I never fully got behind any of my rational decisions; I could never fully commit to choices because I spent so much time thinking of all the alternatives. When becoming exhausted, I believed the answer was to make a Mind-less decision and rely on simply guessing, which also turned out to be unsuccessful.

As such, what I found was that I was employing my Mind to the wrong task: Mind is not a leader, Mind is a manager!

Imagine, the stress I was feeling before, it was simply the Mind stressing out about being in the wrong job! I am now learning to make decisions through Heart! Heart has a higher source connection it pulls its' wisdom from: one which is incomprehensible to the Mind, beyond ration and reason, and beyond the realm of the Mind. I believe this is also why we have so much trouble explaining love.

Physiologically speaking, we have a massive amount of neurons in the heart and there is a two-way communication stream from the heart to the brain. The heart can scientifically (reductionistly) speaking, communicate with the brain. The Heart is not merely some organ designed to just pump blood (though it actually doesn't) it is the source of our desires, our passions, and our true purpose.

As I'm learning to follow Heart-based directions, I no longer feel that uneasiness (buyers remorse, second guessing, etc) that I felt with Mind-directed decisions.

Now, when the decision is made I employ the power of the Mind to bring that decision into the realm of reality. The Heart is unequipped to deductively break down decisions into obtainable pieces, but the Mind is magnificent at this! Heart speaks Holistically, Mind speaks reductionistly. The Heart may say, I want to go to the moon, but it will be the Mind that will get us there.

However, I have found our Minds' have obtained far too much power over our lives, which is why I believe we see our culture making such short-sighted (reductionist) decisions. Our culture gives our Minds' way too much credit as the seat of our being.

If you're finding yourself uncommitted in life, constantly uncertain of decisions, and a bit lost on where you're headed, try demoting the Mind and giving your Heart a promotion!

## Heart Tools

Some ways I have found to listen to the Heart more, have been through meditation (my choice is the art of consciously defocussing on the Mind's chatter), eating/drinking copious amounts of pure cacao, natural medicines, and fasting.

Fasting, I have found to be the most effective method of quieting the Mind and letting the Heart speak. It is no coincidence that many extraordinary people had their greatest revelations while fasting, why in many cultures you find fasting to be an integral part of a coming-to-age ceremony (the point in one's life where you decide your next major decisions).

I'm presently in the middle of a fast, have done several 3-4 day fasts and one 14 day fast this last year; and they have been the most transformational short periods of my life.

If you are feeling that you want to transform your life and struggling with your Mind on where you want to be, or who you want to become; I highly recommend a fast, intentionally designed to bring out your Heart's voice!

If this resignates with you, there are a few nuances involved to get the most out of a fast (you can find many books on the subject) or if you're interested, just ask and I would be willing to share some articles/books and information that has helped me, or some personal insights I have experienced.

*I intentionally wrote Mind and Heart as nouns, when they represent more than organs.`
  },
  {
    slug: "onc-new-coin",
    title: "ONC: A New Coin for a New Society: A Solution for UBI, Decentralization, and Ecological Destruction",
    subtitle: "Challenging the Old Money Gods (Including Bitcoin)! A New Crypto-Currency for a New Society!",
    excerpt: "The early vision for what would become SEEDS: a new economic system designed to reward regeneration.",
    date: "2017-08-20",
    category: "regenerative-economics",
    source: "steemit",
    sourceUrl: "https://steemit.com/money/@rieki/onc-a-new-coin-for-a-new-society-a-solution-for-ubi-decentralization-and-ecological-destruction-all-addressed-in-one-coin",
    cut: true,
    image: "/images/covers/lBVfEEvNJImgWcOX-960.webp",
    imageAlt: "A golden coin sprouting green shoots, with roots running through the dark soil",
    content: `"That's okay. I don't need money!"

Only two types of people in our world today can honestly say that statement!

Those who are living outside the money system, or those who have (perceived) excess stores of money. Since the majority of us will likely never end up in the latter section. It would be wise of us to choose to aim for the former.

Wait, why am I telling you this?

## The Original God of War

Well, today more than ever, money dominates our lives and near every aspect of our globe. It has more power than any of the gods of antiquity! I could share more of my thoughts here, but I'll let Charles Eisenstein explain it more eloquently:

"Money’s divine property of abstraction, of disconnection from the real world of things, reaches its extreme in the early years of the twenty-first century as the financial economy lost its mooring in the real economy and took on a life of its own. The vast fortunes of Wall Street were unconnected to any material production, seems to exist in a separate realm.

Looking down from Olympian heights, the financiers called themselves “masters of the universe,” channeling the power of the god they served to bring fortune or ruin upon the masses, to literally move mountains, raze forests, change the course of rivers, cause the rise and fall of nations.

But money soon proved to be a capricious god. As I write these words, it seems that the increasingly frantic rituals that the financial priesthood uses to placate the god Money are in vain. Like the clergy of a dying religion, they exhort their followers to greater sacrifices while blaming their misfortunes either on sin (greedy bankers, irresponsible consumers) or on the mysterious whims of God (the financial markets). But some are already blaming the priests themselves." -Charles Eisenstein Sacred Economics

This is the world where the "revolution" of Bitcoin began. However, this new god initially claimed to bring freedom from tyranny. But, it is proving to have allied with the gods' of old, the god it was purported to overthrow, 'money'. [More here](https://steemit.com/bitcoin/@rieki/thought-exercise-is-bitcoin-just-a-quicker-path-to-destruction-long-medium-term-destroying-angel-short-term-possible-saviour)

I personally believe I was not destined to this earth to serve money. I have devoted too much of my life in the service of money. Slaving away to increase a number in a machine. Doing tasks I normally wouldn't do.

"But, at least the pay was good..."

That is why I propose we create a new form of money (as a medium of exchange), one that serves our needs and strips the god-like powers of the currencies of old.

## What Are These God-Like Powers?

Well, this information could fill volumes, so I'll keep it extremely brief and focus on the critical points...

### Omnipotence (all-powerful)

Money (fiat, bitcoin, gold, etc) is immortal (human-life scale), it exists outside the life-cycles and rhythms of our natural world governed by growth and decay.

Money is seemingly all powerful. The power to coerce humans to poison the very air we breathe, the water we once drank freely and the lands we need to grow our food. The power to encourage us to leave our spouses, children, families and communities at a second's notice because 'business' comes first (as we rationalize it was in their best interest to ignore them and serve the god, money).

The power to manipulate us humans, the most powerful species on the planet, to devote the majority of our lives in servitude(work). What, if not an all powerful entity, could convince us to subjugate ourselves to these conditions.

### Omnipresence (present everywhere)

Money is ubiquitous and has embodied every material item on the planet. Nearly everything has a price. The world today that is for sale is forever growing as this gods power spreads across our globe. Not unlike kings of old that claimed their ownership of the earth through divine right, the new kings claim ownership through economic right.

### Omnibenevolence (supremely 'good')

Never a fact. However, a strong belief by the most devout worshipers of money. Who proclaim their god, along with his powers of the 'free market' will bring peace, abundance, and prosperity to all peoples...

This is a powerful force we're up against. If not the most powerful force humanity has yet to face! So, how do we conquer an all-powerful god?

## Only a God Can Kill a god

Fortunately for us, we have had one here all along. Whatever belief system (if any) you ascribe to, I'm going to simply call this God the "natural world". The epic battle humans have been waging between these gods has been going on for thousands of years. We are at a critical point in history where this battle is coming to a peak. Never before has the god 'money' have had so much dominion (in the hearts and minds of men) over our God the 'natural world'.

So, we need to create a tool to disarm the god 'money'. How do we do that? Well, let's address each of its points of power and determine how it acquires them.

### Omnipotence (all-powerful)

The first power the god of money acquired was immortality. The ability to 'not rot'. Before man (in agricultural societies) was at war with the natural worlds powers of growth and decay for securing 'his value'. With man seeking control of his domain, this was a stressful situation full of fear a doubt. A man could be wealthy one day, but a single infestation or locust storm could wipe away his fortune.

The ability to 'not rot'(durability), in man's perception, elevated money above the rest of the natural world. When civilizations began to worship this god they gained incredible powers as well. Suddenly, it was much easier to raise armies, manage empires, decimate whole forests and build cities!

The god's power grew.

Now this god was not just immortal, but it also had the ability to multiply upon itself (compound interest). This made money the most valuable form of 'investment' a man could make. Why attempt to take care of his family by simply managing a plot of land and growing his own food when he could worship money and have money "work for him".

Suddenly, people were all too eager to betray their old gods and worship the god that 'worked for them'. Not all people were convinced, however, empire after empire spread the gospel of money. By sword, spear, arrow and bullet money's power enveloped the globe.

What man didn't know was that they were trading in their previous God's (the natural world) ability to provide abundance in for a god dominated by scarcity. Money gained control of mans' hearts by 'playing hard to get' so to speak. This scarcity ensured there would never be enough to go around, which left people constantly seeking the attention of their new god. Money, from time to time, would give man a taste, and it was good, but it was never enough...

### Omnipresence (present everywhere)

As the new god's power grew it began to permeate every aspect of Mans life. Where once the majority of our needs were met and our lives were enriched by the money-less gifts of our communities and our God (the natural world). Now, we see the new god in every aspect of our lives. So much so, that we immediately distrust anything that is 'free'. "Nothing is free" we piously proclaim as we avoid these 'scams'...

The god of money has so infiltrated our lives that many of us find it difficult to imagine the world could possibly exist without it. As if humanity hadn't been here for millions of years before its introduction.

*The god's powers are evolving!*

There was a time in our history where many things were 'priceless' or gifts, were the mere notion of suggesting a monetary value may have been insulting. What do you find more valuable? A song that was sung by a singer who you paid $10 to, or a song from someone who did it for free; because they just felt like giving you a gift... The best things in life are free!

So, what do we do?

## A new tool for an old God`
  },
  {
    slug: "bitcoin-revolution",
    title: "The Bitcoin Revolution and Why We Don't Want It",
    subtitle: "The Bitcoin Revolution - and why it won’t solve humanity’s crises",
    excerpt: "Bitcoin is a revolution and like any revolution (rotation) it’s a revolving from one harmful (to most people and our planet) power structure to another.",
    date: "2020-04-08",
    category: "regenerative-economics",
    source: "medium",
    sourceUrl: "https://rieki.medium.com/the-bitcoin-revolution-and-why-we-dont-want-it-6de8fcf19e90",
    cut: "members",
    image: "/images/covers/MCXttAQrXWjbrZwu-960.webp",
    imageAlt: "Blue circuit lines and digits turning into vines, leaves and flowers",
    content: `Bitcoin is a revolution and like any revolution (rotation) it’s a revolving from one harmful (to most people and our planet) power structure to another.

## TL;DR

### Bitcoin:

Concentrates wealth into the “haves” and “have-nots”.

Doesn’t track any form of contribution to the network outside of energy consumption. Along with wasting energy resources (regardless of how that energy is generated, it’s always a waste) that further harm our planet.

Having money that, just by virtue of holding it, is better than investing in real-world (working) or natural assets, further accelerates our economic and ecological crises. If it’s better for me to clear cut my forest (which I could sustainably harvest indefinitely for 3% return each year) and turn it into Bitcoin (which is gaining significantly more each year) then the homo economicus “rational man” will (same with productive assets).

Is too volatile, difficult, and costly to spend as a day-to-day currency - it’s not better than cash.

Bitcoin created a superior version to gold - but we need something else to replace fiat money.`
  },
  {
    slug: "financing-regenerative-renaissance",
    title: "Financing, Subsidizing, and Rewarding the Regenerative Renaissance",
    excerpt: "We’re setting out to build new financial systems where the people govern how money is spent.",
    date: "2021-02-24",
    category: "regenerative-economics",
    source: "medium",
    sourceUrl: "https://medium.com/joinseeds/financing-subsidizing-and-rewarding-the-regenerative-renaissance-4369b495edb5",
    cut: true,
    image: "/images/covers/ialSUkNZAnOktXHn-960.webp",
    imageAlt: "An open illustrated book on a desk, with a green domed city beyond the window",
    content: `Seeking financial rewards or support for your cause to grow and serve the Regenerative Renaissance?

Here’s a guide on where to go to get support within the SEEDS ecosystem.

We’re setting out to build new financial systems where the people govern how money is spent. Opposed to an extreme minority governing humanities wealth (e.g. those who control government spending) we set out to create a system where all participants in the economy get to decide how public funds are distributed.

What’s important is that our system remain economically stable and financially viable. Meaning, we can’t spend more Seeds (e.g. bring Seeds into circulation) beyond what there is demand for. Otherwise, we create a situation where we have more supply than demand and the value of Seeds will drop. We want to avoid this. So, we’ve created a series of contracts and governance rules that can prevent this situation from occurring whilst still financing the change we wish to see.

## Alliance Shares (Financing)

**Examples include:**

1.  Alliance share for a global and public decentralised organisation designed to serve the SEEDS ecosystem (e.g. Samara, Hypha, Renaissance Explorers, etc.)
2.  Alliance share for a marketplace platform giving communities tools to build online farmers-markets and local gift economies (e.g. Localscale, etc) ;
3.  Alliance share for a non-profit planting trees and regenerating ecosystems (e.g. Forest Without Frontiers, etc);
4.  Alliance share for a organization focused on supporting circular and regenerative local economies;
5.  Etc…

Alliance shares are Seeds in escrow (not available for spending now! These Seeds will be slowly released to your org after “Go-Live”) for aligned organisations.

Alliance shares are providing an asset (Seeds) to organisations to tie their financial success to that of the whole SEEDS movement - and to give them an asset to back further investment into their cause or organisation (e.g. a new organisation may raise investments that are backed by the Seeds they hold in escrow).

**Example:**  
Let’s say \[Movement Making X\] - an organisation focused on movement building - asked for $100k USD in Seeds as an alliance share.

If successful this would justify the valuation for X of **at least $100k** (as on-paper X is valued at $100k+ USD and can use these assets to raise funds from Hypha and others). This is helpful for Hypha investing in organisations (see Hypha incubator below, as it backs Hypha’s investment in Seeds).

Alliance shares are open for any aligned organisation and the expectation is that these organisations offer value back to the movement. Organisations are further rewarded by growing the value of their share (e.g. helping Seeds get increase in value, increases the value of the Seeds their due).

**Organisations are encouraged to have the Seeds payment and invite widgets already set up on the organisation website or on-location for most support from the Citizens (those who are voting for the Alliance shares).**

_Financial Security: Alliance shares can be returned to the community (at anytime before they’re actually paid out of escrow), should the organisation not follow through in supporting the movement or otherwise behave not in alignment with the intention of the alliance. Citizens who voted in favour of an alliance can reverse their vote, and should the reversal bring the support below the pass threshold (e.g. go below 90% support) the allinace funds are recovered and returned to the allies.seeds account._

For example: Alliances from August of 2020 have seen a **3x+ growth** in the USD value of their Alliance Share! It pays to get in early and help the movement grow!

## Invite Campaigns (Subsidizing and Rewarding)

Examples include:

1.  Gift N Seeds for the next 50 people who volunteer at a community gardening day over the next 3 months;
2.  Gift N Seeds to 5000 people who make a video about local regeneration and shares it to these channels;
3.  Etc…

SEEDS **Campaigns are NOT intended for funding projects**, they are for gifting Seeds far and wide to support and grow the movement via **gifting Seeds to people for taking direct regenerative actions. Campaigns exist to help communities form and grow and for fully embodying an abundance and gift culture by creating pathways for people in need to be gifted an invite into this movement!**

> Campaign success is giving hundreds of Seeds to millions of people (distributing wealth)! Not giving millions of Seeds to hundreds of people (concentrating wealth)…

Campaigns are for people or organizations wanting to directly reward and subsidize regenerative behaviours, activating and inviting their communities to SEEDS or otherwise providing rewards to help this movement thrive!

### Rewards for running a campaign

The member running a campaign gets rewarded by:

1.  When a member who was invited through the Campaign becomes a Resident or Citizen you earn a referral award
2.  Built into a Campaign proposal is a reward for every invite claimed for the person who’s running the campaign.

_\*Referral/invite rewards are temporary and there is only enough for approximately the first million Citizens._

## Invite Campaigns vs Funding Proposals vs Donation Campaigns

An “Invite Campaign” is as detailed above. A proposal intended to send a relatively small number of Seeds to a diversity of people for taking a relatively simple and clear action (e.g. plant a tree, earn some Seeds).

Conversely, a “Funding Proposal” is intended to fund a particular project, usually consisting of a much more complex execution strategy, larger payouts in Seeds to a smaller number of people who are executing on the proposal (e.g. finance our community garden to buy tools, land and supplies).

It’s important to discuss the potential harm in pursuing funding proposals within SEEDS.

### Fosters unhealthy competition

Funding proposal (donation campaigns carry this to a degree as well) disproportionately benefits the person, project or region making the proposal.

Whereas an invite campaign doesn’t contain the same self-interested motivations and rewards. A campaign to pay anyone for planting a tree is something anyone, anywhere can participate in - it doesn’t (by default) benefit one person, region or group more than another (a proposal to create a community garden, only benefits that community).

Where a proposal to fund a project in a particular region or organization only benefits that region (sowing competition between regional proposals and organizations).

A premise remains that we can avoid this competition if we focus on funding proposals that are global and non-competitive (e.g. something that equally benefits every participant and is open for all to participate in).

### More examples include

1.  “Do a good deed, make a video and share on social media #GoodDeedsGetSeeds and get N Seeds and an invite to a new economic system”.
2.  “Plant a tree, make a video and share on social media with #PlantTreesGetSeeds, call out 3 friends to do that same and earn N Seeds”.
3.  “Get to know 3 of your neighbours you didn’t know before, share about your experience with #LocalisingtheRegenerativeRenaissance and earn N Seeds”.
4.  “Transform you lawn into a garden, share about your experience with the #growfoodnotlawns and #SEEDS and earn N Seeds”.

### Proposals crafted this way:

1.  help grow the movement by inviting new people in;
2.  don’t require Seeds to be sold to fiat to have a regenerative impact;
3.  are global and non-competitive;
4.  are easy to run and manage. A campaign runner can earn a lot in referrals simply by scanning for the right hashtags on social media for their campaign and sending invites - low effort, high upside (all baked into the current design).
5.  are Regenerative by design (meeting neighbors, planting trees, good deeds, etc) and this is what Citizens are voting for (what’s the most regenerative impact).
6.  are likely to cause much less frustration if your campaign idea doesn’t pass. As it wasn’t about **you and your project** to begin with.

### Campaigns for donations`
  },
  {
    slug: "pledge-global-regeneration",
    title: "Join the Pledge for Global Regeneration",
    excerpt: "We can redirect humanity’s collective wealth to more worthy causes, such as regenerating our planet, setting up more resilient local food systems and supporting the myriad of organizations building a Regenerative Civilization.",
    date: "2020-02-23",
    category: "regenerative-economics",
    source: "medium",
    sourceUrl: "https://medium.com/joinseeds/join-the-pledge-for-global-regeneration-36233c460e2c",
    by: "Franz Josef Allmayer",
    cut: true,
    image: "/images/covers/umIbylPmPoShBQOU-960.webp",
    imageAlt: "Many hands around the Earth, offering a seedling, water, sun, a mushroom and a feather",
    content: `# Join the Pledge for Global Regeneration

_Updated on 23/04/2020. Further translations at the bottom of this article. If you agree with this article,_ [_Sign the pledge_]() _and help spread the word. Below is the list of organizations who have heard the call and are joining this global movement._

### A financial system that rewards, finances and aligns the world’s regenerative and ethical organizations and movements.

## Join the Pledge for Global Regeneration

A healthy financial system is one that can sustain over the long term, one that most generously rewards the people and organisations that make our earth more livable, thrivable and beautiful.

> We can all agree that the current financial system is not fit for purpose.

Across the globe people and businesses are choosing against their short-term financial interests to be more ethical and regenerative for their communities and our planet.

**It’s time we created a financial system that gave the greatest rewards to them.**

It’s time we come together around a shared goal to create a thriving, global civilization by regenerating our planet and giving voice back to the people who are helping to do just that.

### We’re asking all organisations who are dedicated to creating a better world to sign the pledge and join this emergence.

If you believe that the current financial system is failing us, read on.

If you care about sustainability and creating a healthier planet, read on.

If you care about having a direct, transparent and noticeable voice in governance, read on.

If you care about equality of access, and a fair distribution of value, read on.

If you want a healthier global civilization, read on.

## Re-purposing Our Financial Systems

Since the 2008 financial crisis, our global financial systems have only become more fragile and it [looks like history is going to repeat itself, only worse.]()

**We can bail out the banks (again), or we have another choice…**

> We can redirect humanity’s collective wealth to more worthy causes, such as regenerating our planet, setting up more resilient local food systems and supporting the myriad of organizations building a Regenerative Civilization.

## A Regenerative Financial Model

What we need is a financial model that’s not only aligned with sustaining the planet, its beauty, diversity, people or resources - but in regenerating it and increasing our global diversity and health.

**SEEDS is a financial system that rewires incentives and rewards towards global regeneration.**

> SEEDS unites the regenerative projects, movements, organisations and people together into a decentralized whole. It redistributes value to those who are working hard to heal the people, our planet and our communities.

SEEDS is a financial system that gets more decentralized and equitable over time - reversing the trend of inequality and concentration of power of today’s dominant systems.

**Now organisations who take the extra steps to choose more sustainable and ethical practices can finally receive more income for those choices!**

## A Global Alliance

You may have heard of Libra, a new digital currency created by a consortium of corporations. SEEDS is doing something similar but with a different focus designed for the benefit of people and planet.

It’s built specifically for all the projects, organizations and people who are doing good for the world!

> Opposed to having a fee to be a part of this movement, SEEDS distributes value to allies who are selected by the Citizens!

## Grants for Alliance Organisations

By joining this alliance you’re eligible to request a grant from the Citizens of SEEDS to serve your cause. As we grow and the value of Seeds increases, the value of our grants and how much money we can award grows with it.

**This aligns all our financial interests.**

From what we can tell there already exists regenerative organisations and projects for every aspect an alternative (regenerative) society would need in order to thrive.

**These grants go to these organisation to weave our interests together. When SEEDS succeeds you succeed!**

> We can all play our parts individually and make a difference, but imagine the possibilities if we aligned into one.

All distributed grants are held in an escrow account for the organisation until SEEDS “Go Live” (~Q1/Q2 2021). As SEEDS grows the USD value of grants grows with it increasing the wealth this new financial system is able to distribute. See the “[2-Pager and Benefits for Organisations]()” for more on grants.

[**TAKE THE PLEDGE**]() -  First step towards a grant!

So, how do we get people to adopt this new monetary system?

## Better Than Free Transactions

We needed a simple motivating catalyst to drive adoption. For this, SEEDS created the worlds first “better than free” and intrinsically stable currency.

As an alliance organisation you can get rewarded for accepting payments opposed to being charged fees. People can earn rewards (opposed to paying fees) for spending Seeds to meet their needs.

**This reverses the current trend of fee-taking and amplifies adoption.**

> Seeds are more rewarding to spend and more value stable than cash. This can serve as the optimal currency and foundation to a new financial system.

More here: [“An Economic Renaissance”]()

## Decentralized Governance: by the people for our planet

SEEDS plays the role of an evolutionary and decentralized governance and financial system.

This means that SEEDS is governed, evolved and controlled directly by all the Citizens of SEEDS - not by the organisations building SEEDS.

This means that every person reading this has the opportunity to become a Citizen and take part in the direct governance and evolution of this new model. This is designed for all of humanity to be a direct part of.

> In this new system we co-create with you, we want you to be in direct control of the evolution of the system.

## A Civilization Without Borders

SEEDS is a global civilization that unites people around a shared purpose and vision instead of artificial boundaries. This means that anyone in the world can participate in this emergence.

> Co-facilitating the global convergence and transition to a healthier global society.

## A Lesson in Global Cooperation

The next thing we need to do is come together, align, cooperate and gain value for our shared causes and co-direct this value towards healing people and our planet.

Together we’ll lift each other up, share information, tools and networks with a goal to help bring the planet back to health!

> Let’s finally start collaborating at a global scale and create a robust alternative society for us to step into.

## Are you ready?

### Want more info?

> Meet the allies who have heard the call and join this global movement!

## Meet the \[152\] Allies Co-Creating a Regenerative Civilization

November ’19 Network Launch  
December ’19 **21** Confirmed Allies  
January ’20 **42** Confirmed Allies  
February ’20 **88** Confirmed Allies  
March ’20 **108** Confirmed Allies **(Public Launch)**  
April ’20 **152** Confirmed Allies **(Current)**

_Note: This article is updated cyclically with each new moon.  
Note: Alliance members are sorted alphabetically by category. You can use this as a reference to find featured aligned organizations to support. For a more complete list of Alliance partners, check out the Marketplace in the SEEDS Global Passport._

## Causes

### [Descendants’ Alliance]()

Descendants’ Alliance implements indigenous knowledge and ancient wisdom to uplift place-based ecological knowledge and establish autonomous communities for an abundant, regenerative future.

### [Emma Lake Grove Carbon Drawdown Project]()

They grow bamboo for use as food and raw material. Bamboo draws carbon dioxide from the atmosphere at a rapid rate and use it for sustain...`
  },
  {
    slug: "decentralizing-economies-gratitude",
    title: "Decentralizing Our Economies with Gratitude",
    excerpt: "Money is here to serve humanity, humanity is not here to serve money!",
    date: "2021-06-01",
    category: "regenerative-economics",
    source: "medium",
    sourceUrl: "https://medium.com/joinseeds/decentralizing-our-economies-with-gratitude-8526fb8c6bf8",
    cut: true,
    image: "/images/covers/ldXWOlcuMHGoFuvA-960.webp",
    imageAlt: "Small villages along branching rivers, with baskets of food passed from hand to hand",
    content: `Introducing the SEEDS Gratitude Token! Unlocking economies where Gratitude may direct the flows of value over primarily impersonal and unconscious market forces…

## TL;DR

This article:
1. Explores the transformational power of creating new economic realities.
2. Frames what we’re doing at SEEDS (redesigning economies for regenerative civilization’s) and what tools have been built to start doing this.
3. Shares where Gratitude (a new economic tool in SEEDS) fits into our existing economic tool kit.
4. Explores the limitations and strengths of new economic tools (Proposals, Contribution Scores, Gratitude, and Gift Economies) and frame the various tools we’re using.
5. Introduces Gratitude and how to participate.

## One purpose of SEEDS is to…

provide humanity with open-source, transparent and regenerative economies to reverse the degeneration of our planet.

To do so requires that we re-design how we scale coordination and the distribution of value throughout our new economies.

Further, it requires that we create new types of currencies to coordinate (signal and distribute value) with.

## Scaling coordination…

When we look at first principles; the primary (net-beneficial) objective of any economy is about **scaling human coordination across time and space.**

Our *dominant economic systems have primarily used markets and money to scale our coordination.

Those tools have proven to be tremendously powerful (for better and for worse) and have served as the foundational tools for empire builders (for worse) and creating a globally connected humanity (for better).

Additionally, the limitations of markets and money alone have been devastating as they contain too many “externalities”(things not considered). E.g. drinkable rivers, breathable air, nourishing food, unpolluted environments, thriving ecosystems, the commons, active parenting, mental health, etc, etc, etc are all not considered or supported by the market.

As such, not only does the market system poorly coordinate and service those needs, but marketable services that actively destroy them are rewarded. E.g. it’s much more rewarding to degrade mental health and sell a placating pill, than it is to truly heal people. It’s more rewarding to poison our rivers and sell bottled water than it is to restore our rivers etc.

Markets and money are still powerful tools (just 2 tools of many), and may still have a role (albeit a much smaller one) to play in healthy economies. However, **regenerative civilizations would do well to not have the market be the primary coordinating force.**

So, understanding the primary objective of an economy is to scale coordination across time and space we can begin to redesign new tools to better achieve this aim.

Further, we need to do this in a decentralised (as central planning also doesn’t work as a solution to market limitations either) manner.

For this, SEEDS has built 3 (and working on building more) new tools for coordinating and distributing value within new (and regenerative) economies.

_*Dominant = not including the immense diversity of indigenous and alternative economic systems that once existed/and still exist on our planet._

## Our Challenge and Opportunity (Why Gratitude?)

There are endless courses aimed at artists, teachers, healers, and more - designed to help folks “transform their relationship with money”.

What’s happening here is that many folks don’t like charging people for their gifts. It feels wrong to take, when the authentic desire was to give.

Yet, the market economy requires people to earn money to meet their needs. So, the market created a solution. Sell people a course on how they can change their relationship to the market economy to be better suited to serve it and the dominant monetary order…

Somehow we lost our way…

> Money is here to serve humanity, humanity is not here to serve money!

So, let’s forge a different route - why don’t we change our economies to better support thriving human relationships (support the authentic desire to give AND to be able to meet our needs) opposed to changing humans to better fit the market economy?

> Why don’t we get our financial systems to change, so that they better fit how we want to relate to each-other?

## The call for Gratitude!

Gratitude came about as a challenge to redesign how we can relate and coordinate with each other to distribute value throughout our economy.

> Imagine an economy where it’s common for people to lead thriving lives by simply giving gifts to those who most need it (opposed to just those that can afford it), never needing to ask for payment (to take) in return…

How can we create economies where all human needs can be met, not just the needs of those who can afford it?

> When we give deep gratitude to another being, when we give long hugs of appreciation, we’re both filled with joy. We don’t have to remove part of our joy to give joy to another.

Giving appreciation and receiving a gift is not a zero-sum affair (like money and markets).

> Knowing this, how can we create economies that follow the principles of gratitude and gifting?

Money and markets have transformed ancient gift economies into zero-sum games. Where in order for me to pay you, I have to take from myself. It also concentrates humanity’s gifts towards a minority of “wealthy” people.

This is a problem we aim to solve.

## Gift Economy as a tool

It should be said that gifting economies also have their limitations.

They’re less effective when it comes to scaling coordination to unify around complex tasks. E.g. a gift economy would be ineffective in helping us coordinate to clean up the great pacific garbage patch, reverse global desertification, reduce intensive animal agriculture operations in favor of regenerative agriculture and more…

So, a gift economy becomes another tool in our economic toolkit optimally designed for some situations (often local scale circular economies), but not all complex coordination tasks that a thriving civilization requires.

## Scaling REGENERATIVE coordination…

> SEEDS exists to provide tools that help us scale our coordination, in the most generative, regenerative and joyful ways - to distribute value towards achieving our *shared aims.

_*Over the course of 24 months SEEDS established a constitution for aligning on what our shared aims are, providing a template for regions and local communities to evolve from._

## 3 tools for regeneratively scaling coordination

### 1. Proposals

“Proposals” are a tool to collectively decide changes to our economy or to fund projects, ideas and organizations we collectively support. Our decentralised governance system is the “vote” section (found in the Wallet and Passport) currently used to fund Campaigns and Alliances and to ratify Referenda (evolve our systems).

**Known Strengths and Weaknesses**

Proposals excel when decisions are high-stakes/value and we want to benefit from the collective intelligence (by asking all Citizens to make an assessment).

However, this also becomes a weakness as there are limitations to the amount of proposals Citizens are able to collectively assess (mind share each Citizen is willing to give) in a given voting cycle.

Proposals are best suited for projects or ideas that benefit from an extended sense and decision making process and are valuable enough to ask all Citizens (regionally or globally depending on where the proposal is submitted) to assess them.

### 2. Contribution Scores

“Contribution Scores” are a tool within SEEDS to consciously decide, track and reward a variety of contributions to our new civilizations.

In real time we can track when people contribute and continuously compensate members in the form of a Universal Earned Income, called ‘the Harvest’. Contribution Scores are a decentralized and systemic tool for compensating “contributions” within our economies.

**Known Strengths and Weaknesses**

Contribution Scores are most suited for trackable and quantitative metrics (such as, the number of Seeds Planted) and less suited for qualitative metrics (such as, helping someone plant a garden).`
  },
  {
    slug: "rainbow-seeds",
    title: "Rainbow Seeds V1.0: Combining the Best of Local and Global Currencies for a Regenerative Economy",
    excerpt: "What if we could harness and cultivate all the benefits of a local currency (Rainbow Seeds) and combine them with all the benefits of a global currency (Seeds)?",
    date: "2021-11-02",
    category: "regenerative-economics",
    source: "medium",
    sourceUrl: "https://medium.com/joinseeds/rainbow-seeds-v1-0-combining-the-best-of-local-and-global-currencies-for-a-regenerative-economy-1fb713efd9b1",
    cut: true,
    image: "/images/covers/NVgVuYxAxiGeEtXi-960.webp",
    imageAlt: "A rainbow over dark soil where seeds of every color are sprouting",
    content: `Rainbow Seeds! V1.0 Combining the best of local and global currencies for a regenerative economy

Creating local (bioregional, community, etc), topical (local food, regenerative health, etc), and organisational money backed by Seeds for bootstrapping globally regenerative economies.

To start, lets set the stage by quickly touching on the best parts of local and global money.

## The best parts of a local currency

### Keeps value local

Local communities prefer local currencies **because they keep value local!**

### Builds community

They build connection, support, and trust between people in the local community, enhancing community spirit - very valuable where community has been breaking down.

### Promotes resilience

They promote resilience in the local community, protecting communities against the destructive instability of the global markets and the conventional currency system.

### Grows awareness

They encourage us to think more about our purchases and who the currency is benefitting so that we can make better economic choices.

### Promotes creativity

They promote creativity and resourcefulness in the local community, utilising and developing our untapped skills, enthusiasm, and potential - even when austerity is called for in national and global economies.

### Localised risks and rewards

Communities creating their own currency carry all the risks and capture all the rewards by themselves.

### More flexibility for radical experimentation

Communities creating their own currency have much more freedom and flexibility to design their currency in radically new ways without needing to build consensus or agreement amongst other communities.

> Community currencies provides space and flexibility for more radical experimentation in currency design to meet a cultural needs.

## The best parts of a global currency

### Shared overhead

Creating new currencies requires enormous effort to build tools, spread awareness, create educational material, build liquidity/adoption, establish trust, etc. SEEDS has required the concerted effort of hundreds of people over 4+ years to get to where it is in 2021. Any new currency will take similar time and dedication to be effective and this effort is one of the primary reasons why local currencies are scarce or fail.

### Global community building tools and utility

A global currency has a global community building tools and creating utility for the whole ecosystem. More tools and more utility bring in more builders, which creates a positive feedback loop providing more tools and utility.

### More prolific, shared, and specialised education

Global currencies inherit a global community, which dramatically increases the quality and quantity of educational material. Global communities provides opportunity for specialised ambassadors to help merchants understand the new currency for a variety of specialised uses. Such as, ambassadors that work primarily with events and festivals and others that work primarily with food producers, etc. Local communities don’t have the diversity, opportunity or resources for this specialisation.

### Network effects: more liquidity and more value

Currencies live and die by their network effects. Local currencies artificially constrain themselves to their local community, while the currencies they’re competing against (national or global currencies) can fully benefit from network effects that provide key benefits for a currency (like liquidity, utility, and trust). For this reason most local currencies remain a novelty while global currencies (like the USD and Bitcoin) gain more value and adoption.

### Reduction in mandatory value drain

When someone wants to spend their value outside their local community they’ll exchange their local currency for another currency to do so. This constant sell pressure on community currencies ensures that local currencies remain complementary (opposed to primary) as long as people need to trade between communities. Global currencies have the capacity to meet the need for community-to-community exchange.

### Amplify reversing global inequality

While local currencies are effective at isolating communities from the exploitation of global currencies (a potent step in the right direction), they aren’t able to reverse inequalities as they further isolate “poor communities” with “poor currencies” from “rich communities” with “rich currencies”.

> Global currencies could reverse inequality through redistributing global surpluses more equitably in a way that is both beneficial to the “rich” and “poor” communities that comprise the global currency.

### Required to address global challenges and coordinate across communities

A local currency is inept at solving global challenges like the great Pacific garbage patch, healing ocean dead zones, and regenerating whole ecosystems that aren’t “owned” by a particular community, or other global challenges that don’t fall under the domain of a specific “local community”.

> Global challenges require global coordination that can be mediated, amplified, and organized with global currencies.

## Rainbow Seeds: A rainbow bridge uniting the best of both designs

> What if we could harness and cultivate all the benefits of a local currency (Rainbow Seeds) and combine them with all the benefits of a global currency (Seeds)?

### Enter, Rainbow Seeds!

Rainbow Seeds are their own unique tokens/currencies that are backed 1 to 1 by Seeds.

This way anyone can create a unique token/currency (a “Rainbow Seed”) by using their staked or deferred Seeds (or “dSeeds”) and are able to give this new currency it’s own name.

This:

- provides a tool for local communities to make their own currencies/tokens;
- backs the value of each local token in Seeds to help bootstrap adoption and trust for this new currency, and to unite all our interests together;
- creates liquidity for locked Seeds (dSeeds) that communities in SEEDS are able to request the Citizens for via an “Alliance Proposal”.

One of the primary benefits of a local currency is that it doesn’t cost you anything to create it. This need and benefit can be met with each community requesting an “Alliance Share” (a distribution of dSeeds) from the Citizens of SEEDS to back their community currency with.

_Of course, whether this proposal passes or not depends on what the Citizens want to support and will likely need to have a net-positive impact for people and planet to work._

**Rainbow Seeds are backed 1 to 1 by Seeds and redeemable in Seeds when dSeeds are released (after Go-Live).**

In this way communities who’ve earned or been awarded an alliances share can access immediate liquidity for their tokens (be able to start using them), without creating the potential for the community to sell those Seeds themselves (such as taking them to exchanges to sell for other tokens).

### Example

If someone has earned or been awarded 100k dSeeds they would be able to “send” these dSeeds to somebody else by first creating their own “Rainbow Seed” (which can be called anything) and then sending those tokens to another account. The owner of the Rainbow Seed tokens would then have a claim (1 to 1) for your dSeeds and will be able to claim them after go-live when your dSeeds are converted into Seeds.

**The beauty here is that “Rainbow Seeds” combines the best features of local currencies (currencies that are unique to a community) and global currencies (Seeds).**

## Backed by Seeds

**All Rainbow Seeds are backed by Seeds!**

That means all the Rainbow Seeds’ token holders and users benefit when Seeds increase in value. Because, this increases the value that backs each unique token. So, your Rainbow Seeds may start off backed by $0.10 in value (if Seeds are worth $0.10) - but if Seeds increase to $1 then your backing increases to $1 (thus increasing the value that backs every Rainbow Seed in every community that uses them).

Tying our success together creates incentives to collaborate and increase the overall well being and value of Seeds as a whole global community.

This means that all local communities have an incentive (and are rewarded) when another local community grows adoption and use of their own local currency - this provides that incentive:`
  },
  {
    slug: "join-hypha-going-long-on-civilization",
    title: "Join Hypha: Going Long on Civilization",
    subtitle: "Hypha’s Going Long on Civilization",
    excerpt: "Wouldn’t it make sense if our economic systems behaved more like healthy ecosystems?",
    date: "2021-10-21",
    category: "regenerative-economics",
    source: "medium",
    sourceUrl: "https://medium.com/hyphadao/and-others-join-hypha-going-long-on-civilization-3a3af27e220",
    cut: "members",
    image: "/images/covers/gdGzKcqoQSnYsHDQ-960.webp",
    imageAlt: "A forest above ground and, below it, roots joined by a glowing web of mycelium",
    content: `Hypha’s building tools and conducting practical experiments in Web3 that are helping us coordinate and scale our efforts to solve systemic challenges like climate breakdown, political instability, depression, and poverty.

Hypha, named after the individual hairs that comprise mycelium networks, which help healthy ecosystems coordinate, is also the name of a DAO (Decentralised Autonomous Organisation) ecosystem building tools that help healthy economic systems coordinate.

After all, wouldn’t it make sense if our economic systems behaved more like healthy ecosystems? Designed to equally support our human and more-than human worlds.

## Starting from our Roots

Climate breakdown, poverty, homelessness, political disenfranchisement, pollution and more of humanity’s great crises share something in common.

They’re all large-scale coordination challenges.

Ask almost anyone if they would like these crises to be solved and you’d get a clear consensus.`
  },
  {
    slug: "worldview-shifted-chestnut-trees",
    title: "My Entire Worldview Just Shifted: Nature's Food Production vs Ours",
    excerpt: "A single tree species in only half the US and taking up no farmland, provided 9-12 TIMES MORE than ALL the food the US currently produces.",
    date: "2023-06-03",
    category: "health",
    source: "linkedin",
    sourceUrl: "https://www.linkedin.com/posts/rieki-cordon777_okay-my-entire-worldview-just-shifted-and-activity-7070814362940121088-4TjH",
    image: "/images/covers/FSFandVbrUOWvLdw-960.webp",
    imageAlt: "A giant chestnut tree beside a river of salmon, with bears and beavers around it",
    content: `okay, my entire worldview just shifted and need to share!

researching for an upcoming series on designing bioregional scale regenerative economies and villages (videos coming out over the next year) and learned something absolutely mind boggling.

I mean, I intuitively knew this truth I just didn't realize how extreme it was.

I was comparing human-designed food production systems vs human+animals+microbiology+etc designed food production systems.

ex, US food production:

96 Billion Lbs of Wheat
67 Billion Lbs Corn
218 Billion Lbs Milk

BILLIONS, that's a LOT of food!!

makes sense we're creating so much! After all, centuries of industrial progress, all the epic technology we've built, it's obvious that we'd be producing so much food!

When you add up ALL the food the US produces it's the majority of the way to a full TRILLION lbs in one single country of 340m that's nearly 3k pounds of food (7-8 lbs/day) per person!

wow!

But, that's not what surprised me.

What really blew my mind was to learn that a single mature American Chestnut Tree (which used to dominate the forests of Eastern US) produces 3000 lbs of chestnut fruit/nut (which is an incredibly nutritious and complete food source).

Then I learned there was once 3-4 Billion of these trees in US forests.

I did the math and my jaw dropped. I had to do the math 3 times to verify.

9-12 TRILLION lbs FREE FOOD FALLING FROM THE SKY EACH YEAR!

A single tree species in only half the US and taking up no farmland, provided 9-12 TIMES MORE than ALL the food the US currently produces, with ALL our technology and advancements!

This is before we get into the oaks (acorns), paw paws (epic mango like fruit), and 100's of food producing species thriving in these ancient forests.

There's <10k Great American Chestnut trees alive today.

The truth I already knew was that the abundance of nature with her billions of years of technological evolution does a better job than our few centuries of "progress".

What happened?

We damned the rivers and stopped the Salmon from bringing ocean nutrients (like nitrogen, fruiting plants need) deep into forests. "salmon so numerous you could cross the river on their backs" - Native American saying

We hunted the beavers for their fur (colonizers loved fur hats, so fancy) and stopped them from managing the water cycles (the beavers made a slower/flatter water terrain for salmon to get even deeper into the forests, meadows and landscape. est. 300m+ then <13m now

We hunted the bears for their skin, flesh, sport, and because we saw them as competition (eating "our" salmon!). This stopped them from carrying the salmon deep into the forests from the rivers and nurturing those chestnut trees and so many others. Bears are food foresters and do an epic job!

So many others came together to co-create food abundance/health

We're not alone in our quest to heal Earth.

Long story short! Wow! We really need to rethink trying to take on this challenge alone and shift course to doing everything we can to empower these other sentient beings (which are like 100000 times cooler than any AI powered Robot) in restoring balance to our Earth.

I'm currently under the opinion that any other way won't actually work and is a massive waste of time and bad for humanity (but good for capitalism though).`
  },
  {
    slug: "biological-capabilities",
    title: "Our Biological Capabilities Beyond What We're Told",
    excerpt: "What biological capacities have we traded for their technological counterparts?",
    date: "2023-11-22",
    category: "health",
    source: "linkedin",
    sourceUrl: "https://www.linkedin.com/posts/rieki-cordon777_thinking-out-loud-about-how-our-biological-activity-7133162824272412672-mGTS",
    image: "/images/book/v1-07-play-bear.webp",
    imageAlt: "A father and a laughing child at the edge of a pond, playing with a bear cub",
    content: `Thinking out loud about how our biological capabilities atrophy when we replace them with artificial (as in non-living) tech

Talking with Merlin Bola about AI and creating a healthy relationship with this emerging technology...

And I have some questions for us to explore.

How has our relationship with tech helped or hindered us over the centuries?

What biological capacities have we traded for their technological counterparts?

Some examples:

SINGING - IMO all humans are incredible singers.

We used to sing all the time.

Now instead we listen to music, often alone, through electronic mediums (which provide different frequencies than we'd get in real life - one reason why live music sounds & feels better)

and a majority of people think they're bad singers (capability atrophied)

*Imagine the impromptu songs we could all sing together while in our gardens with friends and family...*

*in all cases I'm speaking about the culture that I'm from - as there're still cultures today where they sing together regularly throughout the days*

LAND NAVIGATION - humans were WAY better at this before GPS where we had an inner understanding of where we were in the landscape at all times...

WEATHER PATTERNS - we were better at knowing if and when a storm, rain, etc was coming - before air-conditioning and air gapped housing removed our biology from experiencing those cycles - so now we lost our intuitive understanding of the weather.

BODY TEMPERATURE REGULATION - humans who allow their body to regulate in extreme temperatures gain the ability (by growing "brown fat") to regulate and maintain enjoyable body temperature in a wide range of external temperatures.

We didn't/don't (if we train ourselves again) need all the air conditioning/heating and clothes we rely on today (see the research around Wim Hof (the ice man) for more on this) to enjoy ourselves in nature.

FITNESS - more fit before the automobile, mobility scooters, etc we used to know intuitively what foods we ought to eat and in what quantities for optimal health.

I recently saw a new AI pin bragging about how it can track what we eat & suggest a diet for us...

Our guts, (via our nose, eyes, and mouths) used to (and still will if we heal the relationship) tell us exactly what to eat...

Imo as a civilization we keep creating technology that's a poor replication of biological capabilities we inherently have & that AI is just another step...

I'm a bit nervous for what a society that's addicted/dependent on AI looks like.

Are humans living in that society that's more loving or more polarized?

Are humans more intelligent or more addicted/reliant on technology for basic biological processes (like critical thinking, artistic expression, etc)?

imo before accelerating this tech we can align on:

What world are we creating together?

What world does AI help us create (what do we gain)?

What worlds does AI hinder us in creating (what do we give up)?

*art created by AI...*`
  },
  {
    slug: "crowdpooling-money",
    title: "Do We Really Need Money to Co-Create Our Dreams?",
    excerpt: "There's a universe of potential that we unlock when we stop seeking the permission of money to create reality together!",
    date: "2023-11-26",
    category: "regenerative-economics",
    source: "linkedin",
    sourceUrl: "https://www.linkedin.com/posts/rieki-cordon777_do-we-really-need-money-to-co-create-our-activity-7134621556059631616-kZcs",
    image: "/images/covers/nWVIiWkbQDKcNZwA-960.webp",
    imageAlt: "Villagers pouring water into one shared well that feeds terraced gardens",
    content: `Do we really need money to co-create our shared visions & projects together? Or, does this belief only serve to empower the dominant paradigm and hinder transformational change?

ON CROWDPOOLING & the more-than-money world...

What's the first thing we're told to do when planning to coordinate/achieve/build/create or do something big with others?

We're told we need to "raise funds" first and foremost. Create a pitch deck, etc... & convince investors it's worth doing. Often the main priority in early organizations.

Raise money!

Which means, before most endeavors begin, they must first get the **approval** of those with excess money.

*Which is also at the heart of so many organization challenges with Money having a massive seat at our tables.*

Today, our society is literally built around what gets funded.

Banks & investors (those with excess money) have been working for centuries to take this role away from monarchs, priests, & other governments to be the primary decision makers.

We've given an extremely small minority of humans the ability to decide what our shared futures look like.

This is enormous power we've unconsciously given to monied interests!

The power of deciding what future realities we're able to create together.

Granted, this is a slight improvement over an even smaller number of monarchs and priests deciding everything...

But, what if we could do better?

What if we've advanced beyond the benefits that banks, investors, and money purport to provide society (that is, the role of deciding what does and doesn't get done and how).

Here's an attempt at mapping a way towards creating an alternative story.

I'm currently calling it "Crowdpooling" - and contrasted with "Crowdfunding" that's just focused on pooling money - Crowdpooling includes money and expands to include all the things we **actually need**.

It's about pooling together all the 8+ forms of capital (resources, time/roles, land, equipment, knowledge, etc) that our projects actually need into a shared organization for coordinating together.

Say we wanted to create an ecovillage. Instead of trying to raise $10m for buying land, buying homes, and paying people for labor, etc and asking our community for money, aka "crowdfunding" (which in today's global recession, the vast majority have even less excess money).

We can instead ask our communities to pool together all the things we **actually need.**

We can pool together all our available time, tools, land, vehicles, etc, etc, AND money that our community has, and see if we already have everything we need to create our shared projects and realities together.

Maybe we find we only needed $1m and not the $10m we originally thought - as we already had everything else we needed!

There's a universe of potential that we unlock when we stop seeking the permission of money to create reality together!

That's what "Crowdpooling" is all about.`
  },
  {
    slug: "capitalism-shelter",
    title: "How Does Capitalism Help Us Build Shelter?",
    excerpt: "Actually we have many, many times more empty homes than homeless... what's going on here...",
    date: "2023-12-10",
    category: "regenerative-economics",
    source: "linkedin",
    sourceUrl: "https://www.linkedin.com/posts/rieki-cordon777_how-does-capitalism-help-us-bipedal-mammals-activity-7139671851366051841-34pa",
    image: "/images/covers/KwlhbxEMysoUlOcj-960.webp",
    imageAlt: "A grey tower hung with price tags beside a small earthen home built by many hands",
    content: `How does capitalism help us bipedal mammals coordinate our need for shelter? Let's look at the most capitalistic society for clues:

"In the United States, the number of homeless people on a given night in January 2022 was 582,462 according to the Department of Housing and Urban Development."

So, in one of the richest countries on earth (and supposedly in history) we have 0.5m homeless people.

Ah, we must not have enough homes for them!?

"The number of vacant homes in the United States peaked at nearly 19 million in the wake of the 2008 housing crisis (sits around 15-18m in years since)."

Oh.... Actually we have many, many times more empty homes than homeless... what's going on here...

But wait, there's more!

"Airbnb average occupancy rate for full-time properties is around 50%."

"2022, There are an estimated 1,985,280 professionally managed vacation rental properties nationwide."

So, ~1 million empty vacation homes at any given time to add to the 15-18 million full-time vacant homes.

We're told we have a "supply crisis" and that we must keep chopping down our forests, tearing apart ecosystems in search of materials to build homes as fast as we can - you know to meet the demand for homes.

"The US housing market is short 6.5 million homes": CNN 2023

So, is this demand real; or another fabrication of an economic system addicted to scarcity?

How might other economic systems help us coordinate meeting our needs for shelter?

Looking for insights as I'm working on the chapter for "Housing in a Regenerative Civilization" in an upcoming video series and wanting to paint an inspiring picture of alternatives.

Currently the chapter explores 2 indigenous cultures (one in North America and another in Europe/Asia) and how they once coordinated their need for housing across vast distances and time. Modern examples included are the popular "Ecovillage" movement in the west and the "Kins Domain" movement in Russia/Asia/East Europe.

Any examples that inspire you or ideas for how we could better house ourselves?`
  },
  {
    slug: "parenthood-modern-society",
    title: "Can We Talk About Parenthood in Today's Society?",
    excerpt: "Where is the time for new parents to do the work required to become healthy parents?",
    date: "2024-06-30",
    category: "philosophy",
    source: "linkedin",
    sourceUrl: "https://www.linkedin.com/posts/rieki-cordon777_can-we-talk-about-parenthood-in-todays-society-activity-7213236814243868673-8fzu",
    image: "/images/covers/JVctVyrXnsNVvywH-960.webp",
    imageAlt: "A father on a garden bench with his small child, who reaches for the apple blossom",
    content: `Can we talk about parenthood in today's society and how it's crippling our children and thereby degrading the biology of the human race?

Nearly every family I personally know from Western culture has 1 or both parents working 40+ hrs a week.

This is normal to us westerners.

I can't speak for other parents.

But my experience from the last 2.5 years of fatherhood and 9 months with a pregnant woman. It's a LOT of work.

Personally (and I suspect this is true for all of us) I have a lot of work to do on myself to be a healthy father - programming that I need to consciously identify and rewire so that I don't unconsciously pass on *all* my traumas to my son.

For example; For the first few months after he was born my son would go into "random fits". After a lot of conscious observation my wife and I began to understand the various reasons for them. One being whenever I let myself think of a "poisonous idea" - for example, I was thinking about some work drama and I was examining it from every angle and each time I'd start thinking about the problem - he'd start crying.

My current understanding is that he can feel my pain, and when I was poisoning myself with toxic thoughts he'd feel the pain and cry.

He was simply reacting to the environment I was unconsciously creating for him.

Another was every once in a while (and "randomly") he'd be very abusive with Cece (wife and mother) while breastfeeding. Cece got several bruises and cuts. Not fun! After careful observation we found out it happened every time after I was just "playing with him" by tickling.

I was just tickling him how I was tickled..

Now I know I was unconsciously abusing him and this was getting passed onto abusing Cece.

I haven't tickled him that way anymore, and he's been dramatically less abusive.

Just 2 on an ever growing list of examples of things my culture considers normal that I don't want to unconsciously pass on as a father.

As Dr. Shefali details in "The Parenting Map" raising children is actually about raising ourselves.

Raising ourselves takes time.

Working on ourselves to be better parents is 'actual work', it takes actual time, and IMO there's little more important work than providing the conditions for a healthy human race to live and love.

We just can't keep raising humans the way we're doing it! It's degrading our biology.

Dr. Mate detailed this brilliantly in "The Myth of Normal". What we consider normal in our society is traumatizing humans, giving us systemic brain (and other critical organs) damage.

So, with a standard 40+hr work week that applies to new parents... Where is the time for new parents to do the work required to become healthy parents?

It doesn't exist in our society.

Instead we had the brilliant idea to have "retirement" when we're almost dead and most lonely (with far too many wishing they could do parenting a different way).

Wouldn't it make more sense to give new parents 3 years at least...

Another route is to team up with other families in our local community and form alternative economic models that could support new parents in their transition? Maybe this is how a UBI could be trialled as well (to new parents, 3 years for every child...) as more UBI trials are discussed?

Or some other way... As I believe it's imperative to design a sustainable culture around the biological development of new humans.`
  },
  {
    slug: "schmachtenberger-betterment",
    title: "Daniel Schmachtenberger: A Vision for Betterment",
    excerpt: "By responding to the needs of children we're naturally driven to create a more harmonious, peaceful, abundant, playful, and fun reality.",
    date: "2024-07-17",
    category: "philosophy",
    source: "linkedin",
    sourceUrl: "https://www.linkedin.com/posts/rieki-cordon777_daniel-schmachtenberger-a-vision-for-betterment-activity-7219465691572170753-MvSd",
    image: "/images/covers/UgwJlgcgwKJsJUWZ-960.webp",
    imageAlt: "A robed traveler where two paths part, one to smokestacks and one to windmills and gardens",
    content: `"the mind that was conditioned by this kind of system [our global systems] can't avoid making more of this kind of system": Daniel Schmachtenberger

Absolutely loving the dialogue between Nate Hagens and Daniel here.

As Daniel was explaining the above quote and how it's central to how effective (or ineffective) our global climate/equality/Justice/etc movements are.

How we continually recreate toxic systems as we strive for progress.

I remembered a few years ago before my son was born.

He started showing up in my dreams in the form of a typical 1950s CEO and I was the pin-up skirt secretary...

I had a series of dreams like this... my ultimate understanding of them now is he was telling me that I didn't know how to be part of creating "the more beautiful world my heart knows is possible" - to quote Friends of Charles Eisenstein.

All my efforts weren't succeeding in the way my heart felt was right... I didn't know what to do.

These dreams showed me, and now he's shown me these last few years...

That the children know what to do.

By responding to the needs of children we're naturally driven to create a more harmonious, peaceful, abundant, playful, and fun reality.

On his own he loves gardening, hiking, hugging, being present, laughing, and being fully aware and alive in the moment.

I'm starting to understand that my brain and body has been deeply traumatized by our social systems, as I suspect most of us can relate.

The children being born today don't have this problem yet.

What if we oriented our focus towards building ideal situations for the biological needs of children (I suspect we'd ALL benefit from the repercussions of this move)?

One aspect I'm positive the More Beautiful World contains is the ability for new parents to FULLY focus on the task of parenthood, for at least the first 5 years of any new human we ensure that there's at least 2 full-time humans loving that new Being and having the time themselves to do the work to become parents.

Giving the next generation the welcome into this world they're going to need if they're going to succeed in fixing any of our messes - instead of just being really good at making bigger messes (like we all seem to be addicted to).

What do you think?

Should we re-orient society around the needs of children?`
  },
  {
    slug: "olympics-cooperation",
    title: "The Olympics: A Mirror for Human Cooperation",
    excerpt: "What might an evolution of the Olympics look like for a culture focused on love, peace, compassion, and collective well-being?",
    date: "2024-07-28",
    category: "philosophy",
    source: "linkedin",
    sourceUrl: "https://www.linkedin.com/posts/rieki-cordon777_olympics-activity-7223349393079345152-M978",
    image: "/images/covers/cBsoHKHdifGPPqMp-960.webp",
    imageAlt: "Athletes planting a tree and sharing a meal beneath five rings made of flowers",
    content: `Remember the #Olympics were designed by and for war-based civilizations. To prepare a population to be:

1. Physically prepared (literally all the original sports were based on warfare - from sprinting & rowing to spear throwing & archery) for war...
2. Mentally prepared ("my country is better than your country") for war...
3. Emotionally prepared ("I hate that other country for beating us in ABC sport") for war...

A time when war-based countries gathered to show off their best troops and capabilities while directly competing with potential or active military rivals...

I understand it's a long-standing tradition (just like killing each other for control of territory is...) but maybe it's not a tradition we need to keep carrying forward if we're truly going to co-create a stable and healthy global civilization?

What might an evolution of the Olympics look like for a culture focused on love, peace, compassion, and collective well-being?

Might there be more events where we are meant to collaborate with our brothers and sisters who are born on lands represented by different looking flags (opposed to immediately framing each other as competition)?

Maybe more events where there's a focus on working together to solve complex and difficult challenges opposed to direct competition with one another?

I'm asking as there're some land-based projects looking to put together a sort of "ReGen Olympics" and would love to ideate out loud with y'all...

What "ReGen Olympic" events would you like to see and/or participate in?`
  },
  {
    slug: "businesses-myth-individuality",
    title: "All Our Businesses Will Continue to Fail: The Myth of Individuality",
    excerpt: "We are as connected to each other as the cells in our body.",
    date: "2024-08-25",
    category: "regenerative-economics",
    source: "linkedin",
    sourceUrl: "https://www.linkedin.com/posts/rieki-cordon777_all-our-businesses-will-continue-to-fail-activity-7233480894911508480-X8BK",
    image: "/images/covers/ZwenuiulUZRUCcvr-960.webp",
    imageAlt: "One man bent under a ruined house, while a crowd lifts a bright one together",
    content: `All our businesses will continue to fail - in all the ways that matter - if we continue to design our efforts around a false myth.

Capitalism - and its living ancestors - nationalism and colonialism share this myth.

A myth that's in direct opposition to views held by many and ancient wisdom traditions.

A myth that's being repeatedly disproven by modern (and ancient) science.

This is the myth of individuality.

"Individuality is a false concept. We are not individuals.

We are just a little piece of the chain that is life.

Your human body is made of billions of cells. Every little cell is a living being that can exist outside of your body.

You are that cell also.

The cell itself has many inter-elements and each of them is alive.

The cell is part of a chain. With billions of cells we make a human body. You can say, 'I am a body'. [Throughout our lives every cell in our body will be replaced many times. Yet we still call the new cells, ourselves/ourcells]

Meanwhile, each cell can say 'I am a cell.'

The cell lacks awareness that many cells together make an organ. The liver, the heart, the intestines, the brain, the eyes all the organs together form a human body which is a unity.

Each of us is a human being. Yet, just like a cell, we think we are separate and we are not.

All humans on the planet create another organ for a larger living being, which is Earth.

Planet Earth is a living being. We are planet Earth.

A single cell is human. A single person is the planet.

All humans form only one of Earth's organs. There are many others...": Don Miguel Ruiz

Ruiz speaks from Vedic and Toltec perspectives though this analogy is common amongst ancient wisdom traditions.

We are as connected to each other as the cells in our body.

If we got heart cancer. Then from our perspective - It would be ridiculous for the cells of our liver to be like "oh goodness, thankfully it's only the heart cells that are dying, we're fine". Because we know that our Liver can't live without our Heart.

It would be even more ridiculous for the Liver to wage war on the Heart.

Yet, just as the cells may be unaware of this, our dominant culture seems to be unaware - as we routinely destroy vital organs of Earth.

It's likely no coincidence that the more cancerous humans behave as a species the more cancers we find within each of us.

---

I say our businesses will fail if we continue to play the game prescribed by Capitalism and Colonialism - where "success" means becoming more cancerous cells (better at exploiting others and hoarding resources).

We need to radically redesign mainstream business to view life as it is. Interconnected.

To realize:
- we can't "make a killing" in business without literally harming ourselves.
- Hoarding money is as logical as hoarding blood.
- Competition amongst businesses is as logical as competition amongst organs.
- Zero sum profit games, belittling humans into "consumers", and more are all symptoms of the myth of separation.`
  },
  {
    slug: "kins-domain-life-trajectory",
    title: "My Life Trajectory Changed When I Discovered Kin's Domains",
    excerpt: "A \"Kins Domain\" is a 2-4 acre \"Space of Love\" designed by a couple falling in love.",
    date: "2023-12-14",
    category: "village-design",
    source: "linkedin",
    sourceUrl: "https://www.linkedin.com/posts/rieki-cordon777_my-entire-life-trajectory-changed-when-i-activity-7141105884385935360-Uqsw",
    image: "/images/covers/JvbCKVMFTNzsMqmV-960.webp",
    imageAlt: "A family walking up the path to their home among fruit trees and gardens at sunrise",
    content: `My entire life trajectory changed when I heard this story...

A "Kins Domain" is a 2-4 acre "Space of Love" designed by a couple falling in love (& directing the creative & inspiring potential of love to their design) to meet ALL their needs with minimal effort & maximum joy.

This concept was shared by an indigenous woman named Anastasia who lives deep in the Taiga forests of Siberia on her own Kins Domain/Space of Love that she shares with her family & a growing diversity of life.

A Bear, Wolf, etc help nanny & raise her children, offer protection, warmth, friendship, help gardening, and so much more.

She trained squirrels to gather mushrooms and shell nuts for them - so that her children need only click their tongues a certain way & squirrels would rush to bring them food (just as we love to train horses, dogs, etc today) eager to receive a pat of approval.

In her culture they're taught to seek understanding of the roles of all living beings (plants, animals, etc) and to create "Spaces of Love" designed to optimize life, for all of life, in co-creation with all of life.

Her culture is a one rooted in Life where Love is always at the heart of their civilizational designs.

In a book series (The Ringing Cedars of Russia) containing her stories and cultural wisdom:

She explains how her ancestors once coordinated a vast civilization (who the Roman and Vatican empires were at war with for centuries) that lasted for 1000's (maybe more) of years before being massacred by the Holy Roman Empire.

The Foundation for this civilization is built on top of their "Wedding Festival/Rites".

This system was so beautifully designed that within this one festival it contained how every person in their culture would have food, shelter, meaning, love, & so much more for all their life.

Briefly:

When a new couple decides they're going to get married their first task while falling in love is to find where their "Space of Love" is going to be (which will also be the site of their wedding).

Then to go about designing extremely detailed plans for their future home.

From our PoV this rite also doubles as their 'highschool graduation' where growing up they'd be studying and learning all the things it takes to co-create a successful design - knowing they'll be put to use/test on their wedding day. Including:
- What plants go where and why in order to produce food and beauty with minimal effort (we call this Permaculture today) 350 edible plants minimum.
- Water, air, sunlight, etc patterns & flow.
- Homes/roles for other animals.
- SO much more

This process happens in deep relationship with the land and could take up to 1-2 years to complete - every design is unique to the couple & land. They put an incredible amount of thought and passion into their design.

Once their design is complete they go to each of the couples villages or "Kins Settlements" and visit each domain to invite their community to their special day. This is a simple ritual where they comment on something they love at each place (something that's part of their design).

On their wedding day the couple presents their design for how they're going to increase the diversity of life, meet all their needs, and create a "space of Love" in partnership with the land & more-than-human world they're going to steward.

This culture literally saw themselves marrying the land (and saw no distinction between themselves, the land, and the more-than-human world they shared the land with).

And when the vows complete everyone sings and dances while they plant and put their pieces of the design together. In this way all the "work" of creating the design is done in a state of play and celebration with family and friends.

Then for 2-3 days after their wedding their communities would come together and have a festival to build a house for them to celebrate their Love and wedding.

There's so much more to this story but I wanted to share it as I'm wanting to start a conversation around radically rethinking how we coordinate our civilization and believe stories like this can serve as a foundation for rethinking civilization.`
  },
];

export function getBlogPostBySlug(slug: string): BlogPost | undefined {
  return blogPosts.find(p => p.slug === slug);
}
