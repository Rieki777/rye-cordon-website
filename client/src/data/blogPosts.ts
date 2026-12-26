/*
 * The writings, whole. Rye's archive: his words stay as he wrote them (typos
 * too); only the layout is ours. A piece is written in a loose markdown, see
 * lib/blogHeadings.ts: blank lines between paragraphs, "## " and "### " for
 * headings, "- " and "1. " for lists, "> " or a pair of straight quotes for a
 * quotation, " | " between the cells of a chart, "..." or "---" alone for a pause,
 * "_[our note] ..._" for a line that is ours (where a picture said something).
 * Headings, stress, links and hyphens stand as they do in his originals; a
 * hyphen also stands for a long dash of his. A link whose page is gone is only
 * its words, written "[words]()" where bold words alone would be a heading.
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
  /** who wrote it with Rye */
  with?: string;
  /** our copy stops before the original does, because only Medium's paying members can read that one whole: the page says so and links to it */
  cut?: "members";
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

If you want to see how we structured all of this, the Hypha Handbook (V0.3) walks through everything from compensation bands to proposal types to the cultural agreements that held it together. [Download the Hypha Handbook here](/downloads/hypha-handbook.pdf).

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

That question led me to co-create SEEDS, a regenerative economic system that reached over $20 million in deployed funding and 10,000+ people across our Earth. It led me to help build Hypha DAO, decentralized governance tools for organizations that want to operate without hierarchy. And now it's leading me into ReGen Civics, where I'm bringing everything I've learned into village economy design.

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
    note: { href: "/downloads/neighbourgood-blueprint.pdf", label: "Download the PDF (58 pages, 3.2 MB)" },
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

[Download the full Blueprint PDF](/downloads/neighbourgood-blueprint.pdf)`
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
    image: "/images/covers/jpujVgHDsYEmLklA-960.webp",
    imageAlt: "A woman gathering mushrooms in a forest full of figs, pears and berries",
    content: `Before we get started, [did you know plants can see](https://www.youtube.com/watch?v=couHXnRdIc4)?!

## Fad diets, why do they always come up short?!

Our relationship with our food goes far deeper than the few functions our culture recognizes. Our culture encourages us to look at our world (nature and our food) as if it is a machine, dead and lifeless. We tend to forget to remember that it is all alive, fluid, intelligent and conscious.

Western culture gives far too much recognition to macro nutrients (fat, sugar/carbs, protein) and have only recently begun to consider the micro-nutrients (vitamins, minerals, etc). Just because a food has "nutrients" in it, doesn't mean that our bodies can use them, this is called bioavailability. Not every calorie is created equal.

I have found that our dominant western culture doesn't recognize what I consider the most essential elements and relationships with our food. I'm going to start complex, but I will make it really simple at the end :)

## Vital Energy

(chi, qi, prana, etc)

All of life, including plants contain life promoting energy, connected to the energy you feel when you bite on tin foil, or when we [power a light with a potato](https://cleantechnica.com/2013/05/11/harvesting-electricity-from-plants-plant-based-energy-generation/). The moment we disconnect a plant from it's energy source (pick it) it begins to lose this energy and slowly become lifeless. This isn't some unnoticed phenomenon, our mouths can taste it (nothing compares to biting into a tree ripened fruit plucked straight from the earth), or greens in how they lose their vigor hours after being picked.

## Microbiological Life

(fungi, bacteria, mitochondria, etc)

> A single teaspoon (1 gram) of rich garden soil can hold up to one billion bacteria, several yards of fungal filaments, several thousand protozoa, and scores of nematodes. -Kathy Merrifield

Living (soil not sprayed with poison) soil contains an abundance of life! These other beings are not only for keeping healthy soil and plants they are essential for digesting and breaking down our food.

They are also responsible for up to [30%(possibly more) of our gene expression](http://articles.mercola.com/sites/articles/archive/2017/04/09/soil-microbes-intracellular-communication-affects-health.aspx)! We're not just independent human cells, we're a symbiotic world of organisms (trillions of other living organisms, even outnumbering human cells operating this thing called a body!) We need to maintain a healthy diverse balance of these organisms in order to function optimally.

This is where fermented(living) foods play such a vital role. If the food comes from healthy soil, the dirtier the better :) "eat dirt" is actually a healthy suggestion (if you have healthy dirt) :)

_[our note] A picture of the soil food web stood here, from [Mother Earth News](http://www.motherearthnews.com/organic-gardening/probioticsfor-the-soilbrew-your-own-local-indigenous-microbes-zbcz1402)._

## Potential Hydrogen

(Commonly known as 'ph')

Maintaining a balanced to slightly alkaline ph is something our bodies are constantly striving to achieve. A detour from this balance can kill us. Consuming a high acid diet (this includes protein, which is an acid) wrecks havoc on our system as our bodies strive to maintain balance by pulling alkaline deposits (from bone, teeth, etc) to balance the system. Having a slightly alkaline diet is essential for proper function.

_[our note] A chart by Air Water Life stood here: foods and drinks in a row, from those that make the body more acidic to those that make it more alkaline. [See the chart](https://steemitimages.com/DQmUMPotCeqa5QREwRxexUS6WAydvnZoa6GukdHcWYiW2tS/PH.png)._

## Medicinal Quality

(Food as medicine)

Anything we eat is either curing dis-ease or bringing dis-ease. Consuming highly medicinal foods regularly ensures a healthy ecosystem and promotes proper balance. Nature has provided us powerful plants especially psychotropic and highly medicinal plants like flowers, leaves and fungi (virtually non-existent in our dominant diets) to cure ourselves of any ailments. Nature has provided us powerful medicine to be found virtually anywhere. Check out wild lettuce and [dandelion](https://sunwarrior.com/blogs/health-hub/11-health-benefits-of-dandelion-leaves-and-dandelion-root) as just two simple prolific examples of 'weeds' as medicine. All this without the chronic 'negative side effects' of western medicine. Best part, plant medicine is often accompanied by extremely positive/enjoyable effects! :)

## Raw (living) vs Cooked (less living)

The majority of our food loses some of the functions mentioned above namely vital energy and biological life when heated past 42 C. Sometimes heating can change an alkaline food into an acid. Further, heating food past this temperature changes the molecular structure of many chemicals, decreasing their bioavailability and sometimes worse (like turning them into a toxin).

Why do you think cooking food decreases/alters the flavour of our food so drastically? It's not just the flavor that we're diminishing/altering.

I don't consume a fully raw diet, and some foods are healthier cooked (I'll explain a post later on this). However, getting regular raw foods in our diet will ensure we aren't missing out on these vital enzymes!

## Local Foods In Season

Eating foods in season, isn't just a hip thing to do, it's also the cheapest thing to do! Nature provides food for us that is best adapted for seasonal demands.

Short example: The same organisms that cause the flu in humans are present around the plants that are in your environment, and these plants create medicine to protect themselves. So, by consuming the local plant, you consume medicine for your specific environments. (This is a highly simplified example, for more see or read 'The Secret Life of Plants')

This expands to seasonal adaptations as well, where the plants growing in a particular season are better adapted for providing you optimal health, comfort and vitality for that season. This also ensures diversity in our diets throughout the year.

_[our note] A wheel of the year, lettered by hand, stood here: the vegetables, fish and fruit of each month, around rice, beans, wheat, barley, buckwheat and millet. [See the wheel](https://steemitimages.com/DQmeURzFYJtekBJUcbm89wbhWMiowNVHcjSiz3VhJR9DKmE/food%20in%20season.jpg)._

## Complex Food Combinations

As a culture we have a created a paradox of eating, we have limited overall diet diversity, while simultaneously combining intensely diverse foods at meal time.

Some foods should not be consumed at the same time (especially complex carbs and animal proteins) As each food category requires a [unique stomach environment to digest the food](http://articles.mercola.com/sites/articles/archive/2013/10/27/food-combining.aspx). Sometimes these environments conflict resulting in 'indigestion'.

Contrary to popular belief "protein farts" are **not** healthy nor normal. Our digestion process is much more complex than just in the gut, so even if we do not fully follow these rules we still partially digest most foods. This recommendation is to better fully digest our food gaining the most benefits from it.

_[our note] A chart by the Optimum Health Institute stood here: which foods go together in one meal, and how long each takes to digest. [See the chart](https://steemitimages.com/DQmVPi1VeWY12gNxeKyq9Cf9tatBftU4Ax3u9PpAdxT5FaT/food%20combine.jpg)._

## Eat The Rainbow

Metaphysical: Each color represents a vibrational frequency that corresponds to an energy portal (chakra) in our bodies. Physically speaking they are vibrating at different frequencies and these frequencies interact with our bodies and denote varied amounts of nutrients. So, simply it's important to get a good diversity to nourish our whole beings and imbibe ourselves with all the frequency patterns required and nutrition to thrive. Plus it tastes delicious and looks beautiful :)

## Taste It All

Proving eating healthy is not boring :)

Many people have certain flavors they enjoy, whether it's sweet, umami, sour, astringent, pungent, bitter or salty. Each flavor has various chemical and energetic qualities that are required for balance. Ayurvedic and Chinese medicine often use flavors to determine healing qualities of foods. Often times we find we completely ignore a flavor category, this causes a imbalance as we're not receiving the nutrients associated with that flavour!

_[our note] A picture of the tastes stood here, from [Banyan Botanicals](https://www.banyanbotanicals.com/info/ayurvedic-living/living-ayurveda/diet/six-tastes/)._

## Sound Complex?

Let's make this simple!

How did humanity evolve for hundreds of thousands of years before the advent of agriculture (relatively new invention) and industrial agriculture (intensely recent invention)? We walked around from singular (non-combining) food source to food source. Plucking food right off the tree/bush/vine and into our mouths, straight from the healthy soil into our bodies.

For meat eaters, our ancestors didn't go on a hunt, just to come back and mash some seeds and bake bread to make a sandwich. They had a fire ceremony and ate the deer, alone! (Maybe after quickly gathering a few leaves and herbs for flavour and medicine.)

Our food was Inevitably local, inevitably in season, inevitably high in qi (energetically alive, within a few hours of gathering), inevitably from healthy and diverse ecosystems. So, the only reason it's "complicated" today, is because our culture made it so!

This beautifully ties into intermittent fasting which has become a powerful health trend lately. (an upcoming post) Also something that occurred naturally before agriculture, as it may have been several hours to days between finding feasts!

Doing what we would have naturally done for millennia (before modern agriculture) is the best thing for us, what a coincidence! It's almost like we evolved this way... Simply eating food straight from earth when we found it and when we needed it, in as much diversity as all of nature provided!

So, why do fad diets not work? They're just not OG enough ;)

Good news is, the problem is a solution, in this case multiple solutions :) In my next post I'll explain why creating a cure for our diet woes will also cure our ecological and personal-economic ailments as well; and what I'm doing to grow this transition.

I hope this was able to help some of you along your journey! Until next time! Further, I'll be breaking this up and elaborating on each of these topics another time :)

Rieki

- Dedicated to creating high-quality, detailed, original content!

Home gardening hacks, for those convinced to grow thier own food as I am:
- [Grow Food Not Lawns! Simple Hacks To a No-Cost Organic Food Paradise! (Part 1: From Grass to Mass-terpiece)](https://steemit.com/gardening/@rieki/grow-food-not-lawns-simple-hacks-to-a-no-cost-organic-food-paradise)
- [Grow Food Not Lawns! Simple Hacks To a No-Cost Organic Food Paradise! (Hack 2: Free Plants)](https://steemit.com/gardening/@rieki/grow-food-not-lawns-simple-hacks-to-a-no-cost-organic-food-paradise-part-2-free-plants)
- [Grow Food Not Lawns! Simple Hacks To a No-Cost Organic Food Paradise! (Hack 3: Abracadabra From 1 to 24+)](https://steemit.com/gardening/@rieki/grow-food-not-lawns-simple-hacks-to-a-no-cost-organic-food-paradise-hack-3-abracadabra-from-1-to-24-1498986959-516597)`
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
    image: "/images/covers/lBVfEEvNJImgWcOX-960.webp",
    imageAlt: "A golden coin sprouting green shoots, with roots running through the dark soil",
    content: `"**That's okay. I don't need money!**"

Only two types of people in our world today can honestly say that statement!

Those who are living outside the money system, or those who have (perceived) excess stores of money. Since the majority of us will likely never end up in the latter section. It would be wise of us to choose to aim for the former.

Wait, why am I telling you this?

## The Original God of War

Well, today more than ever, money dominates our lives and near every aspect of our globe. It has more power than any of the gods of antiquity! I could share more of my thoughts here, but I'll let Charles Eisenstein explain it more eloquently:

"Money’s divine property of abstraction, of disconnection from the real world of things, reaches its extreme in the early years of the twenty-first century as the financial economy lost its mooring in the real economy and took on a life of its own. The vast fortunes of Wall Street were unconnected to any material production, seems to exist in a separate realm.

Looking down from Olympian heights, the financiers called themselves “masters of the universe,” channeling the power of the god they served to bring fortune or ruin upon the masses, to literally move mountains, raze forests, change the course of rivers, cause the rise and fall of nations.

But money soon proved to be a capricious god. As I write these words, it seems that the increasingly frantic rituals that the financial priesthood uses to placate the god Money are in vain. Like the clergy of a dying religion, they exhort their followers to greater sacrifices while blaming their misfortunes either on sin (greedy bankers, irresponsible consumers) or on the mysterious whims of God (the financial markets). But some are already blaming the priests themselves." -Charles Eisenstein *Sacred Economics*

This is the world where the "revolution" of Bitcoin began. However, this new god initially claimed to bring freedom from tyranny. But, it is proving to have allied with the gods' of old, the god it was purported to overthrow, 'money'. [More here](https://steemit.com/bitcoin/@rieki/thought-exercise-is-bitcoin-just-a-quicker-path-to-destruction-long-medium-term-destroying-angel-short-term-possible-saviour)

I personally believe I was not destined to this earth to serve money. I have devoted too much of my life in the service of money. Slaving away to increase a number in a machine. Doing tasks I normally wouldn't do.

"But, at least the pay was good..."

That is why I propose we create a new form of money (as a medium of exchange), one that serves our needs and strips the god-like powers of the currencies of old.

## What Are These God-Like Powers?

Well, this information could fill volumes, so I'll keep it extremely brief and focus on the critical points...

### Omnipotence (all-powerful)

Money (fiat, bitcoin, gold, etc) is immortal (human-life scale), it exists outside the life-cycles and rhythms of our natural world governed by growth **and** decay.

Money is seemingly all powerful. The power to coerce humans to poison the very air we breathe, the water we once drank freely and the lands we need to grow our food. The power to encourage us to leave our spouses, children, families and communities at a second's notice because 'business' comes first (as we rationalize it was in their best interest to ignore them and serve the god, money).

The power to manipulate us humans, the most powerful species on the planet, to devote the majority of our lives in servitude(work). What, if not an all powerful entity, could convince us to subjugate ourselves to these conditions.

### Omnipresence (present everywhere)

Money is ubiquitous and has embodied every material item on the planet. Nearly **everything** has a price. The world today that is for sale is forever growing as this gods power spreads across our globe. Not unlike kings of old that claimed their ownership of the earth through divine right, the new kings claim ownership through economic right.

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

_[our note] A table stood here, from [an article on CoinDesk](https://www.coindesk.com/markets/2014/05/25/on-the-origins-of-money-darwin-and-the-evolution-of-cryptocurrency): eleven traits of money, each rated high, moderate or low for gold, the US dollar and Bitcoin._

*The god's powers are evolving!*

There was a time in our history where many things were 'priceless' or gifts, were the mere notion of suggesting a monetary value may have been insulting. What do you find more valuable? A song that was sung by a singer who you paid $10 to, or a song from someone who did it for free; because they just felt like giving you a gift... The best things in life are free!

So, what do we do?

## A new tool for an old God

Simply, we create a replacement to free humanity from the servitude of 'money'. This replacement (maintaining the biblical theme) would be born in the image of our old God (the natural world). This tool will maintain the few advantages money had promised (medium of exchange) while rejecting the elements that betrayed our natural world. It will decay, it would not be preferable to any natural form of 'investment'. It will be abundant and encourage cooperation, bringing happiness and prosperity to those who use it.

Introducing...

## ONC (Our NeighbourGood Coin): Entering a New Paradigm and Rivaling the Old Money God's.

*Addressing ecological destruction, UBI, stagnant Economies and building physical communities, all in one Coin.*

### ONC (Our NeighbourGood Coin):

- Is a medium of exchange, **not** a preferred store of value or form of *investment*.
- Generates a Basic Income: Creating a practical solution to the UBI (Universal/Unconditional Basic Income).
- Creates wealthier communities through adopting ONC.
- Is administered through a collaboratively owned exchange controlled by the ONC community.

## A medium of exchange, **not** a preferred store of value or intelligent form of *investment*.

The reason for this is simple. We at [Our NeighbourGood](https://steemit.com/libertarian/@rieki/introducing-exclusively-on-steem-our-neighbourgood-on-intentionally-creating-societies-designed-for-the-21st-century-and-beyond) (ON) believe in life and the natural world, and we believe that life is worth investing in. As such we rid currency of its advantage over other capital and free our 'rational investments' to pursue other life-bringing stores of value.

Experiential (E) | Action | Embodied Experience, Wisdom, etc
Intellectual (I) | Knowledge | Ideas, Focus, Problem Solving, Skills, etc
Spiritual (Sp) | Intention, Faith, Focus, Karma, etc | Grounding, Balance, Attitude, Passion, Love, etc
Social (S) | Influence | Connections, Family, Relationships, etc
Material (M) | Physical Resources | Tools, Equipment, etc
Financial (F) | Fiat, ONC, Bitcoin, Etc | Mediums of Exchange
Living (L) | Living Resources | Soil, Plants, Water, Animals, Air, etc
Cultural (C) | Song, Story, Ritual, Ceremony, etc | Community
Health/Erotic (H) | Energy, Arousal | Motivation, Vitality, Endurance, Attention, Beauty, Strength, Sex, etc
Time (T) | Attention | Our Life!

As we see with the chart above. There are many ways to store capital (value) in our lives, capital that will bring much more joy and happiness than digits in a computer ever could! Presently, our culture's fixation on creating money is purely driven by it being the most effective (so we believe) store of value. With common phrases such as:

> "You need money to make money..."
> "Make your money work for you..."

We have positioned money at the apex of our thoughts and aspirations. By removing our currency's ability to store value we free ourselves from its alluring subjugation thus giving us economic permission to pursue more worthy, passionate, and joyful forms of value!

How does ONC remove its preferential status as a store of value?

### Demurrage:

> ["Demurrage is essentially a “tax” on the holding of currency out of circulation, intended to prevent the hoarding of currency and to keep it circulating at a rapid pace!"](https://beyondmoney.net/monographs/demurrage-is-it-a-good-idea-for-a-local-currency-or-exchange-system/)

For more information see: [Why You Want to Have a Currency That is Taxed! Guaranteed to change your mind (and possibly life) in 5 minutes or your Steem back!](https://steemit.com/money/@rieki/why-you-want-to-have-a-currency-that-is-taxed-guaranteed-to-change-your-mind-and-possibly-life-in-5-minutes-or-your-steem-back)

This tax (or negative interest rate) discourages hoarding and encourages spending. The tax would be nominal, anywhere from 1%-10% per year and this rate would be set by the ONC community (those who use ONC). The underlying code would continuously apply this tax to the currency.

A major barrier to this system being employed with our physical cash systems is the expense to implement this taxation protocol. With the development of crypto-currencies, this can now easily be accomplished.

Demurrage ensures that money is no longer more valuable than our natural world, this change, if adopted globally would instantly change our interaction with / and willingness to destroy - our natural world.

"Whereas security in an interest-based system comes from accumulating money, in a demurrage system it comes from having productive channels through which to direct it - that is, to become a nexus of the flow of wealth and not a point for its accumulation. In other words, it puts the focus on relationships, not on “having.” It accords with a different sense of self, affirmed not by enclosing more and more of the world within the confines of me and mine, but by developing and deepening relationships with others. It encourages reciprocation, sharing, and the rapid circulation of wealth. ... I store meat in the belly of my brother." - Charles Eisenstein *Sacred Economics*

## Basic Income

ONC isn't quite a 'Universal/Unconditional Basic Income' as it's conditional and it's not universal (yet). First, it would only apply to those who are participating in the system and it would be conditional on said participation. However, it is still a form of basic income and will help to maintain economic homeostasis within the ONC community.

Previously demurrage based systems used the 'tax' money to fund the efforts to 'tax' the money. Ex: Physical cash demurrage systems had to buy stamps to place on the back of their bills in order for the bill to be valid. This incurred the cost of stamps, employees, and offices to administer this service. Technology has rid us of that waste, and now the tax can be used to return the value back to the users of the currency.

A basic income is created by redistributing the demurrage 'tax' equally to those who circulate (at a certain threshold) ONC. The threshold is proposed to deter would-be abusers and can be adjusted and removed by the ONC community at any time.

Demurrage is applied continuously, however, the basic income would be distributed monthly or quarterly to encourage high circulation of ONC.

A basic income will be part of Our NeighbourGoods approach to living a more abundant and cooperation-focused life by helping to provide a feeling of economic security.

### Wealthier Communities and Economic Stability

Use of ONC will encourage intra-community spending keeping value within the community opposed to the siphoning of community value we see today by massive international corporations. This is encouraged through the rapid circulation brought on by demurrage and the exchange fees to convert ONC into other currencies for use outside the ONC-community.

Presently, with our money sharing two opposing forces (medium of exchange and store of value) we are subjected to the destructive cycles of recession and expansion that our global markets routinely experience. A demurrage based economic system is one that is near-guaranteed to maintain high 'economic activity' as participants are always encouraged to exchange their coins for goods, services and other forms of value. This constant encouragement to exchange is in contrast to the cyclical nature of our economy that often times encourages people to 'save' their money.

If money is the blood of a community, then saving money is akin to creating a blood clot, which inevitably leads to death... A sign of a healthy body is the same as a healthy economy, an uninterrupted cycling of energy.

If employed fully ONC will create wealthier communities and provide more economic stability for the community.

## ONC Community and Our NeighbourGood-Exchange (ONE)

Who is part of the ONC Community?

Primarily:
- Neighbours of Our NeighbourGood.
- Collaborators in any ON enterprises.
- Local participating organizations.
- Any person who routinely interacts with ON and would like to be involved.

ONC will not discriminate and ONC is capable of being used and owned by any who are eager and able to participate.

### ON-Exchange (ONE)

ONE is owned by all coin-holders and is an Exchange and holding facility for fiat, other crypto-currencies, and ONC. ONE issue ONC as a 1-1 pair for native currency or any base currency is chosen by the ONC-Community. ONE will exchange fiat and various established Crypto-Currencies.

**Exchange Fee and Community Proposals**

The ONC-Community will determine an exchange fee for trading ONC into other assets, this is designed to discourage value from leaving the ONC-community. Fees gained through ONE will be pooled by the ONC-Community to be used for any proposal which garners enough support by the ONC-Community. Any coin holder can propose a project and coin-holders weigh-in, improve upon, and approve projects.

Coin holders who use ONC above a set threshold have equal voting and proposal rights in the exchange. Again, this threshold is set by the community as a whole and is designed to prevent would-be abuse.

## Benefits of Adopting ONC

- Our communities will enjoy the benefits of a perpetually active economy. (Everyone loves a healthy economy.)
- We will be encouraged to invest in other more life-giving forms of capital as our stores of value. (Economic self-interest is a powerful motivator!)
- We'll be participating in a system that is beneficial for our environment. (Means a healthier environment for us, something money can scant buy.)
- We get to collaborate on group projects that increase our quality of life. (Vote and propose community funded projects.)
- We receive a modest basic income.
- What's not to love?

This concept is a key feature in [Our NeighbourGood](https://steemit.com/libertarian/@rieki/introducing-exclusively-on-steem-our-neighbourgood-on-intentionally-creating-societies-designed-for-the-21st-century-and-beyond) economic system.

As with all functions of Our NeighbourGood this information is collaboratively enhanced and designed. If you find any faults or areas of improvement to these proposals. Please, let's discuss and build a better system together! I am merely proposing the framework.

---

Rieki
**Word-Smithing New Societies**
ON-THC
[Our NeighbourGood](https://steemit.com/libertarian/@rieki/introducing-exclusively-on-steem-our-neighbourgood-on-intentionally-creating-societies-designed-for-the-21st-century-and-beyond) and [The HEART Collaborative](https://steemit.com/spirituality/@rieki/introducing-the-heart-collaborative-facilitating-our-transition-into-the-societies-of-the-future-while-creating-a-more-beautiful)`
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
    image: "/images/covers/ialSUkNZAnOktXHn-960.webp",
    imageAlt: "An open illustrated book on a desk, with a green domed city beyond the window",
    content: `Seeking financial rewards or support for your cause to grow and serve the Regenerative Renaissance?

Here’s a guide on where to go to get support within the SEEDS ecosystem.

We’re setting out to build new financial systems where the people govern how money is spent. Opposed to an extreme minority governing humanities wealth (e.g. those who control government spending) we set out to create a system where all participants in the economy get to decide how public funds are distributed.

What’s important is that our system remain economically stable and financially viable. Meaning, we can’t spend more Seeds (e.g. bring Seeds into circulation) beyond what there is demand for. Otherwise, we create a situation where we have more supply than demand and the value of Seeds will drop. We want to avoid this. So, we’ve created a series of contracts and governance rules that can prevent this situation from occurring whilst still financing the change we wish to see.

## Alliance Shares (Financing)

**Examples include:**

1. Alliance share for a global and public decentralised organisation designed to serve the SEEDS ecosystem (e.g. Samara, Hypha, Renaissance Explorers, etc.)
2. Alliance share for a marketplace platform giving communities tools to build online farmers-markets and local gift economies (e.g. Localscale, etc) ;
3. Alliance share for a non-profit planting trees and regenerating ecosystems (e.g. Forest Without Frontiers, etc);
4. Alliance share for a organization focused on supporting circular and regenerative local economies;
5. Etc…

Alliance shares are Seeds in escrow (not available for spending now! These Seeds will be slowly released to your org after “Go-Live”) for aligned organisations.

Alliance shares are providing an asset (Seeds) to organisations to tie their financial success to that of the whole SEEDS movement - and to give them an asset to back further investment into their cause or organisation (e.g. a new organisation may raise investments that are backed by the Seeds they hold in escrow).

**Example:**
Let’s say [Movement Making X] - an organisation focused on movement building - asked for $100k USD in Seeds as an alliance share.

If successful this would justify the valuation for X of **at least $100k** (as on-paper X is valued at $100k+ USD and can use these assets to raise funds from Hypha and others). This is helpful for Hypha investing in organisations (see Hypha incubator below, as it backs Hypha’s investment in Seeds).

[**How to apply for an Alliance share**]()

Alliance shares are open for any aligned organisation and the expectation is that these organisations offer value back to the movement. Organisations are further rewarded by growing the value of their share (e.g. helping Seeds get increase in value, increases the value of the Seeds their due).

**Organisations are encouraged to have the Seeds payment and invite widgets already set up on the organisation website or on-location for most support from the Citizens (those who are voting for the Alliance shares).**

_Financial Security: Alliance shares can be returned to the community (at anytime before they’re actually paid out of escrow), should the organisation not follow through in supporting the movement or otherwise behave not in alignment with the intention of the alliance. Citizens who voted in favour of an alliance can reverse their vote, and should the reversal bring the support below the pass threshold (e.g. go below 90% support) the allinace funds are recovered and returned to the allies.seeds account._

_[our note] A chart stood here: the price of Seeds in the SEEDS sale, from about $0.011 in August 2020 to $0.0332 on February 24, 2021._

For example - Alliances from August of 2020 have seen a **3x+ growth** in the USD value of their Alliance Share! It pays to get in early and help the movement grow!

## Invite Campaigns (Subsidizing and Rewarding)

Examples include:

1. Gift N Seeds for the next 50 people who volunteer at a community gardening day over the next 3 months;
2. Gift N Seeds to 5000 people who make a video about local regeneration and shares it to these channels;
3. Etc…

SEEDS **Campaigns are NOT intended for funding projects**, they are for gifting Seeds far and wide to support and grow the movement via **gifting Seeds to people for taking direct regenerative actions. Campaigns exist to help communities form and grow and for fully embodying an abundance and gift culture by creating pathways for people in need to be gifted an invite into this movement!**

> Campaign success is giving hundreds of Seeds to millions of people (distributing wealth)! Not giving millions of Seeds to hundreds of people (concentrating wealth)…

Campaigns are for people or organizations wanting to directly reward and subsidize regenerative behaviours, activating and inviting their communities to SEEDS or otherwise providing rewards to help this movement thrive!

### Rewards for running a campaign

The member running a campaign gets rewarded by:

1. When a member who was invited through the Campaign becomes a Resident or Citizen you earn a referral award
2. Built into a Campaign proposal is a reward for every invite claimed for the person who’s running the campaign.

_*Referral/invite rewards are temporary and there is only enough for approximately the first million Citizens._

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

1. “Do a good deed, make a video and share on social media #GoodDeedsGetSeeds and get N Seeds and an invite to a new economic system”.
2. “Plant a tree, make a video and share on social media with #PlantTreesGetSeeds, call out 3 friends to do that same and earn N Seeds”.
3. “Get to know 3 of your neighbours you didn’t know before, share about your experience with #LocalisingtheRegenerativeRenaissance and earn N Seeds”.
4. “Transform you lawn into a garden, share about your experience with the #growfoodnotlawns and #SEEDS and earn N Seeds”.

### Proposals crafted this way:

1. help grow the movement by inviting new people in;
2. don’t require Seeds to be sold to fiat to have a regenerative impact;
3. are global and non-competitive;
4. are easy to run and manage. A campaign runner can earn a lot in referrals simply by scanning for the right hashtags on social media for their campaign and sending invites - low effort, high upside (all baked into the current designs).
5. are Regenerative by design (meeting neighbors, planting trees, good deeds, etc) and this is what Citizens are voting for (what’s the most regenerative impact).
6. are likely to cause much less frustration if your campaign idea doesn’t pass. As it wasn’t about **you and your project** to begin with.

### Campaigns for donations

For those wanting to use Campaigns to finance non-profit or purpose-driven causes, there’s been a few successful models using the Campaign system to subsidize donations (and reward/invite a diversity of donors).

2 examples are Forest Without Frontiers and Barichara Regeneration Fund. **This is a good model as it gets the projects the funding (in fiat currency) they’re needing up-front while still following the spirit of Campaigns** (sending a small number of Seeds to a wide diversity of people without the need for Seeds to be sold to create impact).

> **Again, Campaigns are not intended for projects such as: “I want $30,000 in Seeds to fund my project (however regenerative it may be)!**

If money is needed up-front to pay expenses, then there are other avenues to get funding in the movement - such as the Hypha Incubator, Hypha DHO and other DHO’s starting up (see below).

> Campaign funds are not intended to give Seeds to projects that are looking for up-front pay.

If you need money to pay bills and meet your needs - then Campaigns are not ideal. Prepare a quest to bring to Hypha or another DHO keep reading for more on these…

[**How to propose a Campaign**]()

## Hypha DHO (Financing)

Examples Include:

1. Quest to build an API for wordpress for organisations to accept Seeds payments;
2. Quest to expand the Hypha DHO tools to better support villages, retreats and communities;
3. Role to develop the SEEDS Passport Game and tools;
4. Role to build a decentralized communication tool for supporting our fast growing global movement;
5. etc… (see here for more examples).

> Hypha DHO exists to create tools and systems to scale the Regenerative Renaissance!

Hypha DHO is for product, tech and tool-centric contributions looking for compensation to create the tools the Regenerative Renaissance needs!

If you’re looking to get paid yourself, or for your project/organisation for building and providing tools for this movement, then Hypha is your place to go to co-create.

If you’d like to create with Hypha:

1. [Join the Hypha Discord server](https://discord.gg/Ceu8XQuxgb) and share your idea in the “Quests channel” for feedback;
2. Prepare a Quest outline detailing the value you’d like to bring and how much you’d like to be paid for bringing it;
3. Ensure this Quest is focused on building the tools, tech, products needed for this movement - or otherwise in direct support of [Hypha’s stated milestones](https://wiki.hypha.earth/en/milestones);
4. Attend a “DHO’sday Tuesday” call (reach out to a Hypha member for an invite) and share your idea.

See Hypha real-time at DHO.Hypha.Earth - you can login to Hypha using your SEEDS account (if you don’t have one yet, first connect with a current SEEDS member and get an invite). You can get your Private Key” to login from your SEEDS Passport or SEEDS Wallet in the setting under “back up Private Key”.

_[our note] A picture stood here. Its caption: Screenshot of the “Hypha DHO” realtime showing people applying for and getting votes/funding for their Quests and Contributions._

## Hypha’s Movement Building Circle and Samara DHO (Financing)

Examples map include:

1. Quest to create an “academy” to support the people of SEEDS in understanding all the tools of this movement;
2. Role for supporting new members joining SEEDS and how to find their way in this movement;
3. Role supporting organisations in adding “Pay with Seeds”, getting an Alliance share and joining the movement;
4. Role focused on aggregating and sharing insights about decentralized (and regenerative) finance and governance;
5. etc…

> Hypha’s MBC & Samara DHO exists to support the people of the Regenerative Renaissance!

These two groups are for proposals around Movement Building and supporting the people of the Regenerative Renaissance!

If you’re looking to get paid yourself (or for your project) for supporting in movement building you may want to contribute to one of these groups!

### Hypha’s Movement Building Circle

If you have ideas or would like to directly contribute to building the SEEDS movement such as:

1. Helping people learn about SEEDS and navigate this journey;
2. understanding more about the potential and current tools available for rethinking economics and governance;
3. supporting in running campaigns, onboarding alliance members, helping people use Seeds in their day-to-day lives;
4. Projects that are focused on supporting this movement and helping it thrive can find support in the Movement building Circle.

Connect with Dannie in [the SEEDS Discord](https://discord.gg/rRtbasPCgB) or anyone with the “Ambassador” tag and share your intention!

### Samara DHO

Samara is currently forming a “generation 2 DHO” focused on serving the people and projects of the Regenerative Renaissance with running pilots and on-the-ground activations of movement building and more! They’re currently in the DNA stage and discovering what their purpose is. If you’re wanting to deeply commit to creating a new type of organisation focused on growing the Regenerative Renaissance - this may be the place for you!

## Hypha Incubator (Financing)

Examples Include:

1. Samara (Movement Building org.)
2. Local Scale (Marketplace, Aggregator, Integrator org.)
3. dStudio (Content production house)
4. Bali Food Forest (Regenerative Food org.)
5. Events and Festivals
6. Local/Light Food (Regenerative and Local Food org.)
7. Etc…

**The Hypha Incubator is for funding projects and organisations intended to serve the movement.**

You have a proposal from your organization that you believe would add a lot of value to the Regenerative Renaissance and you need funding up front ?

Then you can make a proposal to the Hypha Incubator program to potentially get funding for your organisation, cause or movement.

_Preference is for projects building and using Hypha’s DHO tools and using a project token (like Samara, Local Scale, Bali Food Forest, etc) as this makes it easier to integrate and share/co-build compensation and finance systems._

> Many SEEDS campaign requests would have been more likely candidates for Hypha Quests and Incubation funding!

**If you’re interested in Quest/Incubation funding - prepare:**

1. A deck or document detailing your model;
2. A team that will execute;
3. Actionable month-to-month milestones (for at least the first 3 months!) and how they serve the movement;
4. A Quest proposal to Hypha for 1 month of operations for your team (if successful, you can continue proposing monthly quests) consisting of how much money you need to complete the first milestone and how this adds value to Hypha and the wider Regenerative Renaissance.

**For more preferential consideration** apply for, and receive, a SEEDS Alliance share for your organisation.

_Reach out to a Hypha DHO Catalyst (Currently, Paulo or Rieki) for further directions on how and where to apply for incubation funding after the above documentation is gathered._

## Global Public Funding

**Examples include:**

1. Hypha that’s building tools for SEEDS.
2. Samara that’s helping organise the movement.
3. Renaissance Explorers that’s focused on evolving the Guide and improving our systems.
4. etc.

SEEDS is evolving to start sharing the “SEEDS Sale” revenue amongst more organizations than Hypha.

Organizations wanting to support the movement that need upfront pay (so that members of these organizations may get paid) can petition the Citizens to receive some of these public funds.

This is the best route for organisations to earn up-front pay (e.g. money to pay bills) to fund their contributions.

## Regional Funding Proposals (Financing) (Coming Later)

**Examples include:**

1. An interest free loan for $30K Euro in Seeds to buy land to start a regenerative market garden in your region.
2. A $20K USD in Seeds grant for running a “Regenerative Renaissance” event to spread the movement in your region.
3. Interest free loan to your project or business that’s focused on providing tools for global regeneration.
4. Any request for a grant for a project intended to serve people and/or planet.
5. etc…

Regional Funding Proposals are similar to the majority of proposals that have been going through as Campaign proposals (as of August 2021).

These types of proposals will best serve the movement when they are proposed to regions that have a minimum level of active participation (e.g. 144 Citizens). Further, more tools (like the DHO, and region-focused Passport) are needed to most effectively serve the local needs of communities.

Regional DHO’s will be the vehicles for financing on-the-ground regeneration in communities across the globe.

> By the community, for the community and our planet.

So, if your proposal for funding consists of a start-up or project focused on serving your community (not growing the global movement or building scalable tools) then it’s probably best to wait until Regional Funding Proposals are up and ready to fund your project. In the meantime maybe there are other ways (listed above) that you can help grow this movement to get SEEDS to a point where it’s healthy enough to fund your project!

This is one of the ways SEEDS is designed to align all our interests. Giving pathways for people to meet their needs today while best serving what this new economy needs to thrive.`
  },
  {
    slug: "pledge-global-regeneration",
    title: "Join the Pledge for Global Regeneration",
    excerpt: "We can redirect humanity’s collective wealth to more worthy causes, such as regenerating our planet, setting up more resilient local food systems and supporting the myriad of organizations building a Regenerative Civilization.",
    date: "2020-02-23",
    category: "regenerative-economics",
    source: "medium",
    sourceUrl: "https://medium.com/joinseeds/join-the-pledge-for-global-regeneration-36233c460e2c",
    with: "Franz Josef Allmayer",
    image: "/images/covers/umIbylPmPoShBQOU-960.webp",
    imageAlt: "Many hands around the Earth, offering a seedling, water, sun, a mushroom and a feather",
    content: `_Updated on 23/04/2020. Further translations at the bottom of this article. If you agree with this article, Sign the pledge and help spread the word. Below is the list of organizations who have heard the call and are joining this global movement._

### A financial system that rewards, finances and aligns the world’s regenerative and ethical organizations and movements.

## Join the Pledge for Global Regeneration

A healthy financial system is one that can sustain over the long term, one that most generously rewards the people and organisations that make our earth more livable, thrivable and beautiful.

> We can all agree that the current financial system is not fit for purpose.

Across the globe people and businesses are choosing against their short-term financial interests to be more ethical and regenerative for their communities and our planet.

**It’s time we created a financial system that gave the greatest rewards to them.**

It’s time we come together around a shared goal to create a thriving, global civilization by regenerating our planet and giving voice back to the people who are helping to do just that.

### We’re asking all organisations who are dedicated to creating a better world to sign the pledge and join this emergence.

[**TAKE THE PLEDGE**]()

_[our note] The page where you could sign the pledge is gone, and SEEDS lives on at [joinseeds.earth](https://joinseeds.earth). This is the article as it stood in April 2020, and the links that are no longer good are left out._

If you believe that the current financial system is failing us, read on.

If you care about sustainability and creating a healthier planet, read on.

If you care about having a direct, transparent and noticeable voice in governance, read on.

If you care about equality of access, and a fair distribution of value, read on.

If you want a healthier global civilization, read on.

## Re-purposing Our Financial Systems

Since the 2008 financial crisis, our global financial systems have only become more fragile and it [looks like history is going to repeat itself, only worse.](https://www.cnbc.com/2018/09/14/the-next-financial-crisis-why-it-looks-like-history-may-repeat-itself.html)

**We can bail out the banks (again), or we have another choice…**

> We can redirect humanity’s collective wealth to more worthy causes, such as regenerating our planet, setting up more resilient local food systems and supporting the myriad of organizations building a Regenerative Civilization.

## A Regenerative Financial Model

What we need is a financial model that’s not only aligned with sustaining the planet, its beauty, diversity, people or resources - but in regenerating it and increasing our global diversity and health.

**SEEDS is a financial system that rewires incentives and rewards towards global regeneration.**

> SEEDS unites the regenerative projects, movements, organisations and people together into a decentralized whole. It redistributes value to those who are working hard to heal the people, our planet and our communities.

SEEDS is a financial system that gets more decentralized and equitable over time - reversing the trend of inequality and concentration of power of today’s dominant systems.

**Now organisations who take the extra steps to choose more sustainable and ethical practices can finally receive more income for those choices!**

More here: “[A regenerative financial system for a thriving global civilization](https://medium.com/joinseeds/a-regenerative-financial-system-for-a-thriving-global-civilization-eebecead5b43)”

And here: [“Cryptocurrency: A Solution to our Environmental Crisis”](https://medium.com/joinseeds/cryptocurrency-a-solution-to-our-environmental-crisis-85dea19cc077?source=friends_link&sk=232f3379bdbe50d8cc41eb819b2a8bfc)

## A Global Alliance

You may have heard of Libra, a new digital currency created by a consortium of corporations. SEEDS is doing something similar but with a different focus designed for the benefit of people and planet.

It’s built specifically for all the projects, organizations and people who are doing good for the world!

> Opposed to having a fee to be a part of this movement, SEEDS distributes value to allies who are selected by the Citizens!

More here: [“Libra - a currency by (and for) corporations. Seeds - a currency by the people for our planet.”](https://medium.com/joinseeds/libra-a-currency-by-and-for-corporations-4c1b1678d89c)

## Grants for Alliance Organisations

By joining this alliance you’re eligible to request a grant from the Citizens of SEEDS to serve your cause. As we grow and the value of Seeds increases, the value of our grants and how much money we can award grows with it.

**This aligns all our financial interests.**

From what we can tell there already exists regenerative organisations and projects for every aspect an alternative (regenerative) society would need in order to thrive.

**These grants go to these organisation to weave our interests together. When SEEDS succeeds you succeed!**

> We can all play our parts individually and make a difference, but imagine the possibilities if we aligned into one.

_[our note] A table stood here: the grant pool as of February 23, 2020, with 376,991,118 Seeds (about $5.6M USD) for alliances, none of them claimed yet, and 126 or more applicants._

All distributed grants are held in an escrow account for the organisation until SEEDS “Go Live” (~Q1/Q2 2021). As SEEDS grows the USD value of grants grows with it increasing the wealth this new financial system is able to distribute. See the “[2-Pager and Benefits for Organisations](https://docs.google.com/document/d/1KOglG8MFNUnhow_iCNY65uQ8lH8VW-opiPCCL2ZnvLs/edit?usp=sharing)” for more on grants.

**TAKE THE PLEDGE** - First step towards a grant!

So, how do we get people to adopt this new monetary system?

## Better Than Free Transactions

We needed a simple motivating catalyst to drive adoption. For this, SEEDS created the worlds first “better than free” and intrinsically stable currency.

As an alliance organisation you can get rewarded for accepting payments opposed to being charged fees. People can earn rewards (opposed to paying fees) for spending Seeds to meet their needs.

**This reverses the current trend of fee-taking and amplifies adoption.**

> Seeds are more rewarding to spend and more value stable than cash. This can serve as the optimal currency and foundation to a new financial system.

More here: “An Economic Renaissance”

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

[**TAKE THE PLEDGE**]()

### Want more info?

1-pager for Media Alliances
2-pager for Organisations
3-pager SEEDS Overview
4-pager for Events, Festivals and Gatherings

> Meet the allies who have heard the call and join this global movement!

## Meet the [152] Allies Co-Creating a Regenerative Civilization

November ’19 Network Launch
December ’19 **21** Confirmed Allies
January ’20 **42** Confirmed Allies
February ’20 **88** Confirmed Allies
March ’20 **108** Confirmed Allies **(Public Launch)**
April ’20 **152** Confirmed Allies **(Current)**

_Note: This article is updated cyclically with each new moon.
Note: Alliance members are sorted alphabetically by category. You can use this as a reference to find featured aligned organizations to support. For a more complete list of Alliance partners, check out the Marketplace in the SEEDS Global Passport._

## Causes

### Descendants’ Alliance

Descendants’ Alliance implements indigenous knowledge and ancient wisdom to uplift place-based ecological knowledge and establish autonomous communities for an abundant, regenerative future.

### [Emma Lake Grove Carbon Drawdown Project](https://www.facebook.com/Vermicycling/)

They grow bamboo for use as food and raw material. Bamboo draws carbon dioxide from the atmosphere at a rapid rate and use it for sustainable and regenerative projects. They help farmers add bamboo to their farms to diversify their enterprises. SEEDS aligns with the Drawdown Project to amplify their efforts towards regenerative solutions to our climate crisis.

### Fast Forward Foundation

Fast Forward Namibia promotes a new approach to getting ALL Namibians to a state of well-being - and leading a happy and productive life. An eco-village network is the heart of the FastForward Namibia Plan to lift us all out of poverty while giving us a good life - in which everyone finds work and income and a place to call home. Fast Forward Namibia aligns with the SEEDS community for an alternate plan for Namibia promoting a harmonious life - in tune with nature - and our loved ones.

### KayX

KayX connects cultural creative people and encourages them to meet up face-to-face as a basis for trust relationships, flourishing real-life collaboration and co-creation for a better tomorrow. Global challenges require a shift in humanity’s consciousness and awareness, together with a fundamental change of perspective on economy, capital, mindfulness and generosity.

KayX joins forces with SEEDS to empower communities and their members to enable humanity to achieve a Type 1 civilization on the Kardashev Scale becoming a peaceful planetary society, reaching out to other civilizations.

### Le Ciel Foundation

Dedicated to helping people navigate a global paradigm shift, UK based charity Le Ciel Foundation addresses humanity’s separation from nature and from its true nature. Bridging the know-how and ingenuity of modernity with the wisdom of ancestral traditions, they adopt a system change approach to catalysing both individual and collective transformation.

Guided by the knowledge and values of wisdom traditions, Le Ciel Foundation and SEEDS align in supporting the emergence of a paradigm in which people, nature and all living beings can thrive.

### [Mangwende Orphan Care Trust](https://mangwendeorphancaretrust.org/)

Mangwende Orphan Care Trust is a locally driven project which seeks to reverse family disintegration resulting from the devastating effects of HIV/AIDS, poverty and diseases consequently leading to countless numbers of orphans and child headed families.

Mangwende Orphan Care Trust and SEEDS align to facilitate the socio-economic transformation of Zimbabwe and Africa as a whole, by educating, assisting and advocating for widows, orphans, the elderly, vulnerable and the underprivileged through permaculture education and practice.

### [Mettā Creative](https://mettacreative.world/#home-2)

Our mission is to connect and inspire a mettā-driven community to live more sustainably through transformational experiences. Metta Creative is a purpose driven community organization with access to proprietary AR technology utilized to inspire others to live more sustainably.

Our mission aligns with SEEDS in the commitment to facilitating experiences that benefit the human condition, the environment, and the community.

### [Obrobibini Peace Complex](https://obrobibini.org)

Obrobibini Peace Complex (OPC) supports materially poor people in low-income countries through the development and maintenance of centres of learning. OPC’s first centre is located in Ghana. The objective of the centres is to foster living in peace and harmony with fellow human beings and nature.

OPC aligns with SEEDS to empower people to unfold their full potential.

### Partners in Rural Integration and Development Organization-Sierra Leone.

Is an indigenous community based organization which seeks to address the most urgent and pressing needs of deprived and marginalized people of the society. Partners in Rural Integration and Development Organization-Sierra Leone and SEEDS align to empower capacity building and socioeconomic development of Sierra Leone and Africa as a whole by educating, assisting, and advocating for deprived, marginalized and vulnerable segments of the society through permaculture education and practice.

### [Sennamiki](https://www.instagram.com/sennamiki/)

Sennamiki means in nahuatl remembering the connection with the entire universe and ourselves. Our mission is to help create community and regenerate the land through our volunteer program based on reforestation and agroecological practices. We are a medicine tribe of light warriors from Costa Rica who are dedicated to transform self and land through the power of love and unity. We are here to serve.

### The Homelessness Novel Project

Telling stories for the homeless and sharing them with the wider community through art, t/shirts, posters and graphic novels. The revenue generated supports the homeless, artists and this project. SEEDS aligns with the Homelessness Novel Project to provide a fresh start - in a new economic system - for those who are homeless and experiencing economic distress.

### Verdant World

Verdant World provides facilitated acceleration services to the ecosystem of organizations and individuals working to recover the health of the world’s forests. SEEDS aligns with Verdant World to amplify the regenerative efforts across the globe.

### Whakamana

Whakamana provides the public with freely available, educational, fun experiences about Cannabis ‘plant -power’, and the medical profession with cutting edge research and accredited courses to advance their knowledge in the use of cannabis in medicines. As well as pioneering new uses for Cannabis as a viable, sustainable food and fibre source.

## Food & Agriculture

### Aiye Alkame

Aiye Alkame soil solutions are based on Regenerative Agriculture principles and are powered by earth chemistry. They are dedicated to farmers who are responding to the global demand for greater efficiency and productivity of crops, while lowering the carbon intensity of production.

Aiye Alkame and SEEDS align to scale the regenerative agricultural movement by promoting soil life while conforming with the natural laws of healthy soil, and encouraging the symbiotic relationships of soil, crops, and environmental stewardship.

### [Cultivate Christchurch](https://cultivate.org.nz)

Cultivate is a youth development programme building a network of urban farms, propagated and powered by young people. Cultivate provides organic food and employment training alongside our skilled farmers and counsellors. Cultivate and SEEDS join forces to empower the Local Food Economy.

### [Conscious Landscape](http://www.consciouslandscape.com)

Ecological Landscape Designers, specialising in Biomimicry, Agroecology, Rewilding and Reforestation to grow the regenerative movement. SEEDS and Conscious Landscape align in the physical practice of bioregional regeneration.

### Green and Gold

Utilizing technology and scientific knowledge to develop tools, technologies and practices for the production of food at scale while promoting sustainable living systems. Our mission is to make these tools, technologies and practices the standard for sustainable food production across the world.

### Geonauts

Geonauts is a global consortium serving as counsel, and stewards for specialty crop producers, processors, buyers and brands in realizing optimal harvests, and value chains. By hands-on experience, emerging technology, applied science, and data, Geonauts design, build, support and supply living systems for Earth, and space. Regenerative ecology, economy and community development enacts our collective mission of Geotherapy (healing Earth), generating and nourishing life, feeding 10 Billion people, and accomplishing the UN Sustainable Development Goals (SDGs).

### [Maasai Center for Regenerative Pastoralism](http://www.maasaiactionfordevelopment.org/)

The Maasai Center for Regenerative Pastoralism was started in 2013 triggered by the devastating drought that decimated the livestock in their Maasai community in Kajiado County. The aim is to help the Maasai become more resilient by addressing the causes of climate change, drought looking for ways to protect the Maasai culture in a changing world. The Maasai Center for Regenerative Pastoralism and SEEDS align to enable the community to become socially and economically empowered whilst living in harmony with the natural environment.

### [OOOOBY](https://www.ooooby.org/)

OOOOBY’s guiding vision is millions of small-scale food producers and independent distributors united across an open global marketplace. Currently in 4 countries OOOOBY and SEEDS join forces to empower the Local Food Economy.

### Paul & Konomi’s Garden

Permaculture garden/regenerated forest advancing biodiversity in Chilean Patagonia offering garden tours & workshops, organic seeds/fermented foods, books. Administrators of the Austral Garden Route.

### Rainbow of Hope

Our mission is to strengthen rural communities and promote sustainable agriculture by linking urban families with rural farmers, while providing healthy and safe food for all. Rainbow of Hope and SEEDS align to foster self-sustainable healthy cities that rely on strong and healthy rural communities.

### [Recipes For Reciprocity:](https://www.kickstarter.com/projects/recipes4reciprocity/recipes-for-reciprocity-a-regenerative-recipe-book) The Regenerative Way From Seed To Table

Offering a book that invites the reader to reconnect to the land from which their food comes. The book comes with recipes and the seeds to grow food for them. Empowering individuals to regenerate their health, ecosystems and our relationship to nature.

### [S33D](http://s33d.life)

S33D is a distributed seed & story library that seeks to recalibrate the value of seed saving and storytelling within both our local and global economies. Aligning with SEEDS to set up S33D pods and seed libraries across the globe to store and preserve biodiversity, wisdom and abundance.

### [Smart-Agro](http://smart-agro.net)

Smart Agro redesigns agriculture in order to add long term value to people, communities and the ecosystem and in order to achieve a carbon negative economy that rewards regeneration. SEEDS and smart agro align to create a regenerative agriculture system powered and governed by the people and for the planet.

### Zambian Institute of Agriculture

Leading leaders into agriculture transformation. SEEDS aligns with ZIA to help the local food transformation in Africa flourish.

## Events, Festivals & Gatherings

Events serve as a portal to a new world. SEEDS aligns with these events to offer their communities a tool that goes beyond the event and enables these communities to keep aligning, growing, connecting and building when the event ends.

### Burning Horse

Burning Horse is a farm festival on a mission to reconnect people with the land, to exhibit radical diversity, land-use optimization and how to have an epic good time doing so. Burning Horse horse brings together regenerators and change-makers - SEEDS aligns to provide those change-makers exponential tools.

### Cosmic Convergence Festival

The Cosmic Convergence Festival is a transformative cultural initiative designed to leave a positive social and local impact. The festival supports different artists, organizations and community projects, encouraging a platform between cultures, individuals and social impact projects.

### Embody Convergence

Embody is a regenerative event that enhances the conscious evolution movement by EMBODYing a new Global Operations System that helps to transcend relational differences into co-creation. SEEDS supports embody events by providing rewards to attendees, sponsorship and technological tools that aid cooperation. While Embody is a physical manifestation of the regenerative movement that is sweeping our planet and helping people activate their potential and utilize all the tools available to them.

### [Planet Home](https://planethome.eco/)

Planet Home is a global movement of solutionaries striving for a world where people live in equilibrium with the planet: where each person makes conscious decisions today to create a better tomorrow. Planet Home brings together artists, scientists and investors into one platform to provide solutions to humanity’s greatest crises. SEEDS aligns with Planet Home to provide them the governance and financial layer to unite and amplify their highest purpose of regenerating our communities and planet.

### Tipping Point Festival

Birthing on the 2020 summer solstice. TPF is a global alliance of music and culture events committed to thrivability for all. These events host hackathons, workshops, playshops, challenges and information sharing all about how we can transform our cities, bioregions and planet.

### [Wonderfruit](https://wonderfruit.co/)

Wonderfruit is a progressive, sustainable and community directed festival that takes place in Thailand. It has been called “much more than just the burning man of Asia…” and draws crowds of 23,000+ each year. SEEDS aligns with Wonderfruit to continue to expand on their mission to provide a regenerative, healthy and empowering experience for their community.

### [World Consciousness Forum](https://wcf2020.com/)

The World Consciousness Forum exists to bring together a growing force of conscious creators, leaders, and change makers to shape a brighter future. Motivated by humanity and hope, we believe collective consciousness can manifest and accelerate impactful change. SEEDS sponsors WCF to grow the movement and provide tools for WCF to better serve its community and the overall movement towards a more conscious and regenerative civilization.

## Movements

### Be Good

An app to Empower humanity to Be Good. Connecting humans and businesses with incentives that encourage simple actions such as Reuse and buying better. Built-in personal carbon and water savings tally. SEEDS and Be Good align to provide tools to empower people to be more regenerative.

### [Collective Intelligence Collaboratory](http://www.cicolab.org)

CICOLAB is a “change tank,” a combination of a think tank and a do-tank, which brings together radically diverse people in focused, online roundtable discussions to pool our unique expertise. Our aim is to create an accessible, academically rigorous, and thoughtful body of knowledge that can guide people into exponentially wiser and more effective collaboration.

CICOLAB and SEEDS align to leverage Collective Intelligence (CI) and work together to envision and create the future we want for ourselves and our children.

### Digital Life Collective

Digital Life Collective members research, develop, fund and support Tech We Trust technologies that prioritize our autonomy, privacy and dignity. Our tech, not their tech. We believe the digital technologies we use should serve without stalking us, protect without limiting us, and empower without betraying us. We believe they should be accessible to all, without exception. We nurture Tech We Trust. We are the team behind cooperation-as-a-service (CaaS).

### Earth Nation

The Earth Nation is an International Alliance of Positive Change Organizations; dedicated to finding, developing, and sharing solutions for all known problems and challenges. SEEDS and EN formed an alliance to research, promote and share technologies and tools that support planetary regeneration.

### Future Proper

Future Proper is a co-op of artists, designers, contractors and fabricators that work collaboratively to create immersive experiences. They value the Human Mythos and use it as inspiration to create stories within spaces that tell about the ‘Future Proper’; a more beautiful and interesting world we know is possible. SEEDS aligns with Future Proper to support meta-pattern design cooperatives that leverage regenerative design principles to create open-source templates and holistic value sharing models that empower local communities.

### Green Steps

Green Steps connects people with nature. We design and implement experiential activities to increase empathy for each other and the planet. We offer training, digital and physical toolkit to build a network of non-profit nature learning centers around the world. We envision a world in which people are in balance with nature and perceive Mother Earth as our common home. Our mission is to Pioneer 3rd millennium learning to secure survival and unfold human potential.

### Impact Leaders Club

Our mission is to introduce new business models that can steer the market forces in a sustainable path; business models that can scale quickly and impact millions of people. Impact Leaders Club aligns with the SEEDS community to envision Humanity entering a win-win era; where wealth redistribution overturns poverty while regenerating natural ecosystems and communities.

### I Trust You

A community, dedicated to the life and prosperity of our planet. It’s members are spread across every corner of the globe and are connected by a common desire to see all Earth species free and safe. I Trust You and SEEDS co-host convergences, gatherings and events that build resilient networks of entrepreneurs and change-makers. We align to provide these people with tools to amplify their causes and co-create a new story for humanity.

### Mycelium Network

Mycelium network is a global movement of regenerators, entrepreneurs, change-makers and activists that are building platforms, tools, events and movements to co-create a healthier world. SEEDS aligns with this movement to offer tools to these innovators and their projects.

### [New World Together](https://newworldtogether.com/)

New World Together is a think tank and advocacy group dedicated to researching the root causes of our society’s biggest problems and promoting associated individual, collective and systemic solutions. SEEDS aligns with NWT to provide knowledge of the root causes and solutions to evolve beyond them to provide more awareness and tools to those who desire.

### SteemChurch

SteemChurch is the first ever Christian Church of the blockchain. United in values they crusade for family, for faith and for freedom. Aligning with SEEDS to spread the message of regeneration, freedom and empowerment possible with these new paradigm tools.

### Together

Together is co-creating Infinite World Game; a whole systems platform and innovation for planetary and universal scale co-creation. They are excited about next level civilizations and have aligned with SEEDS to advance these tools and provide alternative methods for global collaboration and collective evolution.

### [The Psychedelic Society](https://www.psychedelicsociety.org.uk/)

The Psychedelic Society believes the conscious use of psychedelics can help create a more compassionate and joyful world through an appreciation of the unity and interconnectedness of all things. After decades of misinformation, and outlawing on political as opposed to scientific grounds, the potential of these substances is starting to be recognised again. SEEDS and The Psychedelic Society align to amplify our transition to a regenerative culture by helping people regenerate themselves.

## Music

### Nada Brahma Ltd.

Nada Brahma is pioneering the science of “Musical Nutrition” (how the benefits of music work for different contexts and conditions). with personalised musical engagement for your health and potential.

## Personal Development

### Bliss Pilates

Bliss Pilates proposes sessions for individuals and groups to improve health through movement and bodywork. SEEDS aligns with this movement as good health is a necessary component of living with balance and in peace.

### Co-creative Universe

Inspiring a co-creative universe. Sponsoring talks, workshops, and growing initiatives. Such as a (small) village of creation that is an example for a co-creative universe.

### [Conscious Universe](https://couni.org)

‘Conscious Universe combines ancient wisdom with new technology to enlighten society. Their platform financially incentivises personal development and spiritual growth using social media and cryptocurrency. Conscious Universe and SEEDS have partnered to bring awareness to this movement, share the message and discover the best ways to activate our communities. This partnership has led to the video on the Joinseeds.com website and other creative communications.

### EQCulture

EQCulture provides shifts in company and education cultures to embrace human connection and increase communications within your team. EQ Culture and SEEDS aligns to bring EQ wisdom and knowledge to not only this movement but also to the tools being crafted to better aide in our personal and civilizational transformation.

### Flow Into Now

Flow into now are tools to guide people into the present moment and a greater awareness of life to cultivate their own true nature NOW. Aligning with SEEDS to aid in the internal transformation necessary to truly transform our global civilizations. Listen•Breathe•Nourish•Flow

### [Gaia Academy](http://gaiaakadeemia.ee)

Gaia Academy offers a wealth of knowledge and courses on holistic design, permaculture, dragon dreaming, sociocracy and so much more. Gaia Academy is one of the new paradigm educational centres.

### [High Vibe](https://www.highvibe.network)

HighVibe.Network is an experience ecosystem built for the wellness industry. Designed to incentivize personal growth and address the vibrant $4.2 USD Trillion wellness market. SEEDS provides the financial and governance tools for a new society. High Vibe provides the entertainment, education and conscious empowerment platform for this new society.

### [Nursel Arslan Therapies: Your Soul Guide](http://www.yoursoul.guide)

As a systemic family therapist, kinesiology practitioner and soul coach. They hold space, assist and support clients and systems by treating trauma, pain and hurt or other invisible struggles, offering soul constellation & coaching, as well as kinesiology online and in person. They align with SEEDS to bring love & healing into the world. They aling with SEEDS to address the systemic though patterns that are created by and give rise to our cultures.

### [Realifex](http://www.realifex.com/)

Realifex is behind the popular “Coachin’ Up Your Life” applications. These tools aim to optimise wellbeing. SEEDS and Realifex come together to focus on human well-being and the UI of the SEEDS Passport and future applications using the SEEDS financial system.

### We Are Fear Hackers

Our vision is to bring awareness to every single human of how simple and doable it is for anyone who is genuinely interested to remove suffering from their lives, by mentoring and showing how fear, doubt, limiting thinking and negative emotions are reminders and fuel to thrive instead of reasons to get stuck and suffer. This is done online & offline. Whatever it takes. We Are Fear Hackers and SEEDS align to bring more fun, bliss and love everyday.

## Regenerative Homes

### [Dear Earth Wise](https://www.dearwise.earth/)

Dear Wise Earth is a Costa Rican based Regenerative agency/fund for dwelling systems, focused on transitioning individuals, organizations and businesses into resilient climate-ready scenarios. DWELLings are off-the-grid Living Labs for social environmental resilience, focused on exploring the way we can improve our approach to food, water, economy, ownership, entertainment and art. DWELLs partners with SEEDS in this exploration towards a regenerative development of the bio-region and new models for civilization.

### Ohu

Ohu builds communities by building buildings. They work with groups to create collectively owned assets that distribute wealth equitably, in so doing creating places of connection and belonging. SEEDS and OHU aim to provide people with collectively owned towns, buildings and assets. Helping communities reclaim the commons and build environments designed for connection and purpose.

### [NuMundo](http://www.numundo.org)

A platform and a community of over 800 [“impact centers”](https://numundo.org/about#impactcenter) and meaningful experiences facilitating personal transformation and accelerating the development of regenerative living centers. NuMundo and SEEDS align to envision a network of interconnected autonomous, sustainable communities across the globe towards global regeneration.

## Technology

### Autopia

Autopia is an open-source tool for organizing co-created micro-festivals and other real-life gatherings, typically for between 20-200 people and between 2 days-2 weeks long.

### [Commons Stack](https://commonsstack.org/)

Commons Stack is building commons-based microeconomies to sustain public goods through incentive alignment, continuous funding and community governance. Our library of open-source, interoperable web3 components are designed to put effective new tools in the hands of communities, enabling them to raise and allocate shared funds, make transparent decisions, and monitor their progress in supporting the Commons. SEEDS and Commons Stack align to create a world where public goods are valued fairly for the benefits they deliver.

### [Connective](https://www.connective.network/)

A ‘community as a service’ platform that allows any group to set up and manage a suite of tools to build, grow and unite their global community. SEEDS and connective align to bring the power of wealth creation and distribution to these communities. Giving them an integrated route to make payments, send tips, budgeting and build community without transaction fees.

### Diadem Network

Diadem Network provides mechanism to verify contributions in real-time and allows them to make transparent donations for verifiable achievements. SEEDS uses these tools to run the decentralized campaigns, such as #PlantSeedsGetSeeds and #GoodDeedsGetSeeds.

They plant Seeds for people making positive social and environmental contributions: sponsoring volunteers caring about children in Africa, rewarding teachers sharing knowledge freely, and empowering artists to produce “fuel” for the evolution of our society.

### [Digital Mycelium](https://digitalmycelium.com/)

Digital Mycelium is empowering the next generation of smart societies by providing tools for connection, regeneration and unity. Digital Mycelium created the SEEDS website and is creating other front facing web applications to unite the movement.

### Digital Scarcity

SEEDS allied with Digital Scarcity, a leading smart contract firm, to build out the various smart contracts and blockchain protocols required for SEEDS cutting edge DHO and financial tools.

### EOS Sweden

Swedencornet (EOS/ICON Sweden) manages complex blockchain hybrid-cloud infrastructures. They provide security, privacy, reliable operations, governance, legal, compliance and risk management services for the movement.

### [Goodblock](https://goodblock.io/)

SEEDS and Goodblock work closely to improve, decentralized governance, equitable distribution of resources and the creation of a more equitable financial system powered by EOSIO.

### [GreenEOSIO](https://greeneosio.com/)

GreenEOSIO mission is to promote sustainability and enterprise adoption of EOSIO Blockchain Networks by engaging, empowering & educating the community. GreenEOSIO and SEEDS align to drive sustainability using blockchain technology.

### Havuta

Using blockchain technology to support development and impact actors in proving and improving their impact. SEEDS aligns with Havuta to leverage this tool to improve our NGO and Philanthropic efforts to create a more just, beautiful and healthy planet.

### [Hypha](https://hypha.earth/)

Hypha is a Decentralized Human Organisation (DHO) that’s contributing to the development of SEEDS smart contracts. Hypha is also building The Passport that interfaces with SEEDS.

### Social Light

Social Light aims to connect the unconnected with 50% or 4 Billion people who remain disconnected. We believe we can solve poverty by simply giving access to opportunities through the internet. Social Light and SEEDS come together to give access to the SEEDS economy and internet to those with limited internet access.

### [Siempo Inc.](https://wefunder.com/siempo)

Siempo envisions a beautiful world in which the technology we build fortifies human strengths and protects human vulnerabilities. Siempo products represent what it means to build tech that supports wellbeing, authentic human connection, productivity and time spent on what matters most. In the process we aim to create a new center of gravity for ethical innovation in Silicon Valley, and accelerate the market adoption of humane technology.

### TelosAfrique

TelosAfrique is a block producer on the Telos Blockchain Network. They work with teams and the community based in Africa from Nairobi, to grow and improve the Telos Network. SEEDS is part of Telos and Telos Afrique will help grow the SEEDS/Telos community throughout Africa.

### Telos UK

Telos UK are a Founding Block Producer on the Telos Blockchain Network. Telos UK brings accessibility, accountability & reliability to block production. Creator of the Acorns blockchain education site. Helping people easily understand the world of blockchain and how to engage and interact with it. SEEDS and Acorns come together to provide an enjoyable and engaging learning experience.

### [ThreeFold](http://Threefold.io)

The ThreeFold Peer To Peer Cloud (TF P2P Cloud) is the most advanced decentralized network of compute and storage on the planet. It is more secure, performant and sustainable alternative to centralized cloud providers. It is already the largest decentralized grid on the Earth.

ThreeFold aligns with SEEDS to envision a conscious Internet technology that is available everywhere and is owned by everyone without borders nor national discrimination, empowering people to be digitally independent, and providing equal chances to learn, partake and succeed.

### Tipit

Tipit allows sharing of eosio tokens on popular social platforms like Discord, Telegram, Twitter, and tipit.io. Tipit has been operating as a sharing, gift economy. Tipit provides the SEEDS community an easy way to send Seeds using their favorite platforms.

### [Yensesa](https://yensesa.com)

Our product Sesacash is the easiest and fastest way to make micro-payments in Africa with ZERO fees. Built with the same technology as SEEDS our communities align to serve Africa with better ways to pay and rewards for regeneration.

### [Telos](http://telos.net/)

SEEDS is built on the Telos blockchain. SEEDS was awarded a grant for resource use and free accounts on the Telos blockchain to gift to the SEEDS community.

## Experiences and Travel

### Kiyumi Retreat

Kiyumi is a transdisciplinary team of experienced facilitators from many different backgrounds, all sharing a vision of creating an accessible and inclusive space, sensitive towards gender and identity diversity. Kiyumi leverages a combination of traditional and contemporary approaches, along with a deep focus on creative and somatic practices, where both seasoned explorers and new initiates from all walks of life can experience the potential of alternative states of consciousness and personal growth.

Kiyumi and SEEDS align to build solidaritarian communities evolving around integral values.

### [Reconnect: Sustainable Island Retreat](http://www.reconnect.id)

Located on a tiny virgin island of Central Sulawesi (Indonesia) Reconnect is a sustainable eco-resort. Their goal is to help local communities grow and offer an alternative way of doing tourism. SEEDS aligns with this mission to provide an alternative framework for Regenerative Tourism.

## Whole Systems Designers

### [DAO Leadership](https://www.daoleadership.com)

Leadership training, governance consulting, implementation of DAOs, content creation (whitepapers).

### [EARTHwise Centre](https://www.earthwisecentre.org)

As a Centre and Global Community for Planetary Wisdom in Action, they commit to the co-creation of a Thrivable World. As a consciousness growing community, they manifest and share the wisdom codes, processes, and practices for co-creating thrivable, evolutionary, and regenerative business, governance, and educational systems.

As Storytellers of a New Paradigm they align with SEEDS to amplify this global movement and co-create the complex systems underlying SEEDS.

### Earth Equity

Earth Equity aims to give non-human beings, such as mountains, rivers and ecosystems personhood and legal rights/protections. With members having achieved this with a river in NZ and soon a mountain. Earth Equity and SEEDS come together to determine effective strategies for stewarding and regenerating our earth’s bioregions.

### [Integrity.Earth](https://www.integrity.earth/)

Integrity facilitates the convergence of the regenerative society into a co-creative development process that respects a holistic understanding of our interwovenness with life. Integrity partners with SEEDS to catalyze the emergence of bioregional economies of abundance.

### [nRhythm](https://www.nrhythm.co/about)

nRhythm works with organizations, networks and communities to shift individual mindsets and current institutional design into an active state of Regeneration. This living systems-based approach embraces members as active decision-makers, co-creators and collaborators in an effort to redesign roles & responsibilities and systems & structures to create the conditions for our collective work to result in regenerative abundance and resilience. Our partnership with the SEEDS Community is a practical expression of our commitment to redesign the current financial systems into an equitable, life-giving system for all.

### [The University for International Cooperation](https://uci.ac.cr/)

UCI is a global organization of educational innovation serving an inclusive knowledge society, seeking a regenerative and evolutionary development in a complex, diverse and changing world. UCI partners with SEEDS to co-create educational and cooperation solutions that contribute to the construction of an intelligent society with universal ethics, through participative, responsible and solidarity alliances.

### 32 Volcanes

A Guatemalan nonprofit association that seeks social and environmental sovereignty and well-being through a cultural transformation of life. SEEDS aligns with 32 Volcanes to support the regeneration of Central America.

## Regenerative & Sustainable Energy

### Beboo Eco Tech

Energy that is not only renewable but has a byproduct of biochar which captures carbon and heals soil. SEEDS and Beboo Eco Tech have aligned to create regenerative energy systems that heal our lands and communities. Together we’ll reduce the cost of electricity, replant native forests and provide wellness and education centers to those in need.

### [RegenX](https://regenx.io/)

RegenX powers renewable energy and supports investments into renewable and regenerative energy projects. People can realize sustainable returns and invest in the regeneration of our planet.

## Media

### [Connective.Network](https://www.connective.network)

Connective.Network is a unified community and social networking platform for organizations to connect their ecosystem of members, partners, customers for collaboration, knowledge sharing and action. SEEDS aligns with Connective to offer new tools to their community and to offer community platforms to support the expansion of the SEEDS movement.

### Earth and Sky

Earth and Sky is a Distributed Regenerative Storytelling Cooperative. Earth and Sky combines collaborative governance, crowdfunding, and distributed ledgers to tell the most important narratives of our time. Our alliance is to spread the story of regeneration.

### [Goood](https://goood.de/)

An ethical european telecommunications firm out of Germany. Along with being a certified B-Corp they donate to regenerative and sustainable projects.

### Hybrid.Games

Hybrid.Games is an experiment in bridging digital value to the natural world. In Chapter 1: Hybrid Spores, they invite you to experience our planet’s beauty with an immersive audio/vibration iOS puzzle.

### Magic

Magic, best known for running Marianne Williamson’s presidential campaign and supporting the legalisation of Psilocybin in Denver. Magic is a boutique marketing and communication agency out of Boulder Colorado. Magic has aligned with SEEDS to promote the movement and run campaigns.

### [Light Farm Studios](http://lightfarm.com/)

SEEDS and Light Farm come together to make incredibly beautiful animations and other digital art to create beautiful imagery to tell the story of global regeneration.

### Trybe: Social Knowledge Platform

A crypto-powered knowledge sharing community. We’ve Partnered with Trybe to connect the crypto world and the regeneration movement. Trybe is a crypto-powered knowledge sharing network for anyone interested in blockchain technology, cryptocurrencies, or business and startups.

## New (Regenerative) Civilization Incubators

### Nyx Bali

The Nyx Bali is an incubator for startups focused on the world’s most transformative ideas and projects. It’s a place to find ones deeper purpose - align to it and unite with others - to experiment and co-design a new form of civilization. SEEDS and the Nyx align to address creating a new civilization from multiple scales. SEEDS provides a new paradigm financial system while the Nyx provides the new paradigm way of living. One co-designed by all who want to play!

### Hero University

Only 16% of graduating students feel prepared for life after graduation. Hero University takes students preparing for great things after graduation and turns them into purpose-driven entrepreneurs. In a 6 week program in Bali Indonesia, they learn from successful entrepreneurs, find their purpose, and launch companies in teams of their peers. SEEDS and Hero U align to provide the next generation with next generation tools. Helping them conceive of ways to add value and find purpose using the latest tools, economic models and business structures.

### [Local Earth](http://local-earth.org/)

Headquartered in California, Local Earth Is growing a global network of educational ecovillages and providing regenerative community development solutions for the planet! SEEDS aligns with Local Earth to provide the technological, economic and governance tools to facilitate this movement into new models of civilization.

### Pure Network

Pure envisions a world where our creative expression is sourced from a place of deep connection. They curate society’s brightest hearts and minds to live in nurturing communities and explore the subtle art of human connection. Peer facilitated by leaders in the art of community building, leadership development, organizational design, systems change and holistic wellness, together we develop fundamental tools for fostering a culture of connection within ourselves, our relationships, communities and organizations. SEEDS aligns with Pure to provide them economic and governance tools to amplify and accelerate the progression into co-creative and nurturing communities.

### WeAreNature

WeAreNature is committed to help individuals rise in consciousness through the power of reconnection with nature and with our own true nature by reestablishing our loving relationship with Gaia. Grounded in ancestral wisdom and anchored in 2 holistic regenerative sanctuaries in Brazil they guide immersive time in beauty and wilderness for individuals, small groups and families, that allows profound transformation experiences and ultimately access to the sacred in the Earth and within ourselves.

WeAreNature aligns with SEEDS in the collective mission of validating new models for our future, by offering physical unique locations where those models can be manifested. Their network of sacred places ultimately aim to be both incubators of new ideas and powerful integrators of relationships, geared to create collaborative action at brotherhood level.

### We The Future HOMES

We The Future Heaven On Mother Earth Society is a Natural Governed Organisation that regenerates our culture by growing Glocal Development Practises (GDP) and the Liberation Of Vital Elements (LOVE). SEEDS aligns with WTF HOMES to provide the technological, economic and governance tools to map over these new models of thought. To amplify the movement into new models of civilization.

### [XCHC (Exchange Christchurch)](https://www.xchc.co.nz/)

XCHC is a creative hub and cafe in Christchurch NZ designed to bring people together and encourage the sharing of knowledge and ideas, expediting the personal and professional growth of its people and communities. Our artist studios, free hot desking workspace by day, events venue and showcase by night, all used to develop creative practices and share ideas and connect with the community. Our purpose is to cultivate a creative ecology that uses a regenerative financial model of hospitality.

XCHC aligns with the SEEDS community to elevate the impact people have, individually and collectively, while being connected globally.

## Cryptocurrency & Economic

### Arcana Strategic

Aracana supports businesses looking to make a difference. Helping to align these businesses with the best tools available for their success (SEEDS).

### Castel-Blanco & Santiago Legal S.A.S

Castel-Blanco & Santiago Legal is a law firm providing banking, financial, and digital- financial law services. Our vision is to leverage fintech and digital technologies, to facilitate the creation of a new financial system and be an active part of this process. We align with the SEEDS community to empower human beings to play an active role in the evolution of the financial system.

### NewDEX

NewDEX is a decentralized exchange that facilitates trading Seeds with other cryptocurrencies directly with other people. The power of decentralized exchanges is you never have to give up control of your assets or trust a central party to securely hold them. SEEDS aligns with decentralized exchanges for the exceptional security they offer the community to trade assets with.

### Trada: P2P Exchange

Trada is a decentralized, open-source, P2P national currency to crypto currency platform. Trada will be built into the SEEDS Passport to facilitate trading national currencies for Seeds.

---

_I will start adding links to translations here:_

[Deutsch](https://medium.com/@franzallmayer_96499/schliess-dich-dem-b%C3%BCndnis-f%C3%BCr-globale-regeneration-an-a6971e5b69b6)

[_Español_](https://medium.com/joinseeds/%C3%BAnete-al-compromiso-por-una-regeneraci%C3%B3n-global-4f39b82194f1)

Visit Joinseeds.com for more`
  },
  {
    slug: "decentralizing-economies-gratitude",
    title: "Decentralizing Our Economies with Gratitude",
    excerpt: "Money is here to serve humanity, humanity is not here to serve money!",
    date: "2021-06-01",
    category: "regenerative-economics",
    source: "medium",
    sourceUrl: "https://medium.com/joinseeds/decentralizing-our-economies-with-gratitude-8526fb8c6bf8",
    image: "/images/covers/ldXWOlcuMHGoFuvA-960.webp",
    imageAlt: "Small villages along branching rivers, with baskets of food passed from hand to hand",
    content: `Introducing the SEEDS Gratitude Token! Unlocking economies where Gratitude may direct the flows of value over primarily impersonal and unconscious market forces…

### TL;DR

This article:
1. Explores the transformational power of creating new economic realities.
2. Frames what we’re doing at SEEDS (redesigning economies for regenerative civilization’s) and what tools have been built to start doing this.
3. Shares where Gratitude (a new economic tool in SEEDS) fits into our existing economic tool kit.
4. Explores the limitations and strengths of new economic tools (Proposals, Contribution Scores, Gratitude, and Gift Economies) and frame the various tools we’re using.
5. Introduces Gratitude and how to participate.

**If you’re familiar with SEEDS already, jump down to “The Call for Gratitude” section.**

## One purpose of SEEDS is to…

provide humanity with open-source, transparent and regenerative economies to reverse the degeneration of our planet.

To do so requires that we re-design how we scale coordination and the distribution of value throughout our new economies.

Further, it requires that we create new types of currencies to coordinate (signal and distribute value) with.

### Scaling coordination…

When we look at first principles; the primary (net-beneficial) objective of any economy is about **scaling human coordination across time and space.**

Our ***dominant** economic systems have primarily used markets and money to scale our coordination.

Those tools have proven to be tremendously powerful (for better and for worse) and have served as the foundational tools for empire builders (for worse) and creating a globally connected humanity (for better).

Additionally, the limitations of markets and money alone have been devastating as they contain too many “externalities”(things not considered). _E.g. drinkable rivers, breathable air, nourishing food, unpolluted environments, thriving ecosystems, the commons, active parenting, mental health, etc, etc, etc are all not considered or supported by the market._

As such, not only does the market system poorly coordinate and service those needs, but marketable services that actively destroy them are rewarded. _E.g. it’s much more rewarding to degrade mental health and sell a placating pill, than it is to truly heal people. It’s more rewarding to poison our rivers and sell bottled water than it is to restore our rivers etc._

Markets and money are still powerful tools (just 2 tools of many), and may still have a role (albeit a much smaller one) to play in healthy economies. However, **regenerative civilizations would do well to not have the market be the primary coordinating force.**

So, understanding the primary objective of an economy is to scale coordination across time and space we can begin to redesign new tools to better achieve this aim.

Further, we need to do this in a decentralised (as central planning also doesn’t work as a solution to market limitations either) manner.

For this, SEEDS has built 3 (and working on building more) new tools for coordinating and distributing value within new (and regenerative) economies.

_*Dominant = not including the immense diversity of indigenous and alternative economic systems that once existed/and still exist on our planet._

## Our Challenge and Opportunity (Why Gratitude?)

_[our note] The cover of “Transform Your Relationship with Money in 10 Simple Steps” stood here, credited to [Debbie Sassen](https://debbiesassen.com/transform-your-relationship-with-money/)._

_There are endless courses aimed at artists, teachers, healers, and more - designed to help folks “transform their relationship with money”._

_What’s happening here is that many folks don’t like charging people for their gifts. It feels wrong to take, when the authentic desire was to give._

_Yet, the market economy requires people to earn money to meet their needs. So, the market created a solution. Sell people a course on how they can change their relationship to the market economy to be better suited to serve it and the dominant monetary order…_

Somehow we lost our way…

> Money is here to serve humanity, humanity is not here to serve money!

So, let’s forge a different route - why don’t we change our economies to better support thriving human relationships (support the authentic desire to give AND to be able to meet our needs) opposed to changing humans to better fit the market economy?

> Why don’t we get our financial systems to change, so that they better fit how we want to relate to each-other?

## The call for Gratitude!

Gratitude came about as a challenge to redesign how we can relate and coordinate with each other to distribute value throughout our economy.

> Imagine an economy where it’s common for people to lead thriving lives by simply giving gifts to those who most need it (opposed to just those that can afford it), never needing to ask for payment (to take) in return…

How can we create economies where all human needs can be met, not just the needs of those who can afford it?

> When we give deep gratitude to another being, when we give long hugs of appreciation, we’re both filled with joy (literally) . We don’t have to remove part of our joy to give joy to another.

Giving appreciation and receiving a gift is not a zero-sum affair (like money and markets).

> Knowing this, how can we create economies that follow the principles of gratitude and gifting?

Money and markets have transformed ancient gift economies into zero-sum games. Where in order for me to pay you, I have to take from myself. It also concentrates humanity’s gifts towards a minority of “wealthy” people.

This is a problem we aim to solve.

### Gift Economy as a tool

It should be said that gifting economies also have their limitations.

They’re less effective when it comes to scaling coordination to unify around complex tasks. _E.g. a gift economy would be ineffective in helping us coordinate to clean up the great pacific garbage patch, reverse global desertification, reduce intensive animal agriculture operations in favor of regenerative agriculture and more…_

So, a gift economy becomes another tool in our economic toolkit optimally designed for some situations (often local scale circular economies), but not all complex coordination tasks that a thriving civilization requires.

### Scaling REGENERATIVE coordination…

> SEEDS exists to provide tools that help us scale our coordination, in the most generative, regenerative and joyful ways - to distribute value towards achieving our *shared aims.

_*Over the course of 24 months SEEDS established a [constitution](https://docs.google.com/document/d/1hUVYiBANjVDTJyicM8YeEy22Tsliv68GW_y2EE-mvHw/edit?usp=sharing) for aligning on what our shared aims are, providing a template for regions and local communities to evolve from._

## 3 tools for regeneratively scaling coordination

_[our note] A picture stood here. Its caption: Initial drafts for the gratitude token symbol (far left is the Seeds’ currency symbol)._

## 1. Proposals

“Proposals” are a tool to collectively decide changes to our economy or to fund projects, ideas and organizations we collectively support. Our decentralised governance system is the “vote” section (found in the Wallet and Passport) currently used to fund Campaigns and Alliances and to ratify Referenda (evolve our systems).

### Known Strengths and Weaknesses

Proposals excel when decisions are high-stakes/value and we want to benefit from the collective intelligence (by asking all Citizens to make an assessment).

However, this also becomes a weakness as there are limitations to the amount of proposals Citizens are able to collectively assess (mind share each Citizen is willing to give) in a given voting cycle.

Proposals are best suited for projects or ideas that benefit from an extended sense and decision making process and are valuable enough to ask all Citizens (regionally or globally depending on where the proposal is submitted) to assess them.

### Examples

1. A 100M Seeds proposal to fund a project creating a “Community Garden in a Box” for scaling and supporting local food economies.
2. A referendum about changing the economic designs within SEEDS and adding a new type of currency for people to use.

## 2. Contribution Scores

“Contribution Scores” are a tool within SEEDS to consciously decide, track and reward a variety of contributions to our new civilizations.

In real time we can track when people contribute and continuously compensate members in the form of a Universal Earned Income, called ‘the Harvest’. Contribution Scores are a decentralized and systemic tool for compensating “contributions” within our economies.

### Known Strengths and Weaknesses

Contribution Scores are most suited for trackable and quantitative metrics (such as, the number of Seeds Planted) and less suited for qualitative metrics (such as, helping someone plant a garden).

If we can objectively track it, it’s homogenous, and it’s a systemic contribution, then it’s ideally suited to build into the Contribution Score tool. If it’s difficult to quantify or track, it’s less suited for this tool.

### Examples

1. Members Community Building: Points earned to compensate members who invite others and help them understand SEEDS and thrive/progress in the community.
2. Organization's Regenerative Reputation: Points earned by organizations who are using regenerative business practices. This acts as a Contribution Score multiplier to best compensate the organizations doing good in the world and reduce rewards for those organizations who aren’t yet adopting regenerative practices. This is a high-leverage tool to create systemic incentives for organizations adopting regenerative practices (where today there are few).

## 3. And now… Gratitude!

Gratitude fills some of the weaknesses of both the Proposal and Contribution Score tools.

> Gratitude functions as a “swarm intelligence” tool. Where proposals are a “collective intelligence” tool.

The more people using gratitude the more effective and efficient the system gets (more disperse and accurate data). While the more people making and assessing proposals, the more inefficient the system gets (asking for more human time to assess the same number of proposals).

Where the are limits to how many proposals each group can process in a cycle, there are no limits to the amount of Gratitude (and signaling) that can be distributed using Gratitude.

Further, Gratitude fills the “qualitative” gap in the Contribution Scores tool by allowing people to send gratitude for anything they’re grateful for (opposed to only things that can be objectively tracked). This creates a “qualitative” assessment tool that works real-time and is reflective of the individual preferences of those sending Gratitude.

### Known Strengths and Weaknesses

A known strength is that gratitude is optimally scalable and decentralized and benefits from more people actively using it.

While a weakness is that there are no pre-agreed, objective or quantifiable agreements on how Gratitude is to be used. Two friends can simply send all their gratitude to each other (_though there are ways to programmatically track and reduce the benefits of this particular action_), or Gratitude can flow to things that are objectively harmful to a Regenerative Civilization (no way of knowing/tracking or pre-agreeing).

Further, Gratitude is most suited for contributions that are highly visible and exciting (where people celebrate by sending gratitude) and less suited for contributions that are less exciting and noticeable (like debugging some back-end code).

### Ideal Examples

1. Thank you for being present with me today, I really appreciated that “send gratitude”.
2. Thank you for creating that art on the call today! It was so epic to see that and it filled my heart with joy “send gratitude”.

## 4. More tools coming soon!

## Gratitude Token

Ideally the model here is that anyone can:

1. show up,
2. give gifts to others (participate),
3. get acknowledged (receive gratitude),
4. celebrate our gifts,
5. acknowledge others gifts (send gratitude),
6. receive value (Seeds - the financial token) at the end of each cycle for helping build new economies and regenerative civilizations!

If we’re successful and we take this model to its fullest potential, we may be able to create an economic system where Gratitude serves as a foundation to how we meet many of our needs!

**Imagine being able to just share your gifts freely and receive value without having to:**

1. quantify the value of the gift;
2. make a proposal; or
3. request payment.

Each of which carries a lot of overhead (having to take time to quantify the value of the gift, craft a proposal, promote the proposal, bill others, set-up businesses, etc, etc…) An economy rooted in Gratitude may be a more effective way to decentralise value flows and remove some of these excess processes (like having to quantify the value of a gift) that require so much human time.

**However, this all requires active participation and use of this new tool for it to work. So, let’s get grateful!**

_[our note] A picture stood here. Its caption: First round of icon ideas for the Gratitude Token._

## How to Participate in Gratitude:

1. **During each cycle (beginning and ending with each new moon) a Gratitude Account is filled with Seeds.** _These can be by donations (from members or organizations), the SEEDS Harvest, and/or SEEDS proposals. This pot is used to send Seeds to the recipients of Gratitude._
2. **Inactive Gratitude tokens are distributed out.** _Residents receive 100 tokens and Citizens receive 200, to **acknowledge** (send Gratitude to) other people for anything they’d like._
3. **Holding/Hoarding Gratitude tokens providing no benefits.** _Tokens are only activated (and counted) once they’re sent to someone else. Just like a thank you is only meaningful once shared._
4. **Each acknowledgement sends 10% of your Gratitude tokens.** _If you acknowledge more than 10 people in a cycle then each acknowledgment is divided proportionately by the total Gratitude you have to give. So, the optimal strategy is to acknowledge **a minimum of 10 people** each month to have a full impact._
5. **At the end of the cycle, the flows of Gratitude are tracked and Seeds are sent.** _People get a share of the Gratitude Account pot based on the percentage of Active Gratitude tokens they received (people can’t give back, or re-gift, Gratitude tokens they receive)._
6. **The cycle repeats!**

### How to use Gratitude in Discord:

_**Gratitude only works with the Seeds Light Wallet (search in app store to download) for signing your Gratitude signals on the Blockchain (Passport integration coming soon!)**_

Within the brackets [like this] fill in the appropriate information and send as a comment within [Discord.](https://discord.gg/dSFeSW4)

1. **First step: Set up yours or someone else’s gratitude account.** Type: !seedsacct [discord user] [SEEDS account name] | Ex: !seedsacct @drigo drigolove333

2. **Second step: Be grateful! Send someone gratitude.** Type: !ack [discord user you want to acknowledge] [reason for the gratitude] | Ex: !ack @Sorin for everything

_ack = short for acknowledge_

3. **Confirm in your private messages.** You need to sign your gratitude to the Blockchain to make it official! You’ll get a private message in Discord that will ask for your confirmation.

3.1 Scan (using your Wallet’s QR feature) if you’re using desktop. Or, click on the QR code if you’re using mobile.

3.2 Then click the **“Sign with Anchor”** button to sign using the SEEDS Wallet.

_[our note] Screenshots of these steps stood here. Their captions: Click here in the Light Wallet to get the QR reader and scan on your desktop! See your private messages from the Gratzbot (Gratitude Bot) to sign your request (add it to the blockchain!) Click on this button to open up your Light Wallet (ensure you have the Light Wallet set up on your phone before)._

4. **Have fun, be grateful!**

### How to use in the Passport (coming soon)!

## New to SEEDS?

1. [Join Discord](https://discord.gg/dSFeSW4) ← Link here!
2. Introduce yourself, share what you’re up to, what your purpose and passion is. Then, ask for an invite to the Passport.
3. Set up your SEEDS account.
4. Become a Resident. Click here for the steps.
5. Get the Light Wallet (Search “Seeds Light Wallet” in the app store) and use your “private key” found in your profile in the Passport to login to the Wallet.
6. Go back into Discord and follow the “How to use in Discord” steps to start sharing gratitude!
7. Welcome to the world of SEEDS!

## Going deeper in Gratitude:

1. An important difference between Proposals and Gratitude is that Gratitude is for recognizing people, while Proposals are for recognizing projects. This being a main difference, and the “voting” strategy (e.g. how to best use the tool) is different too.
2. Also Gratitude tokens are a poor tool to use for bartering and payment, because the actual value to be received is unknown until the end of the cycle (the pot may grow or people may receive more tokens). So, Seeds are more ideal for market-based interactions (where the price is known/set) and Gratitude is best suited for non-market interactions.

### Better than just a basic income

Basic income (represented in SEEDS as the Harvest) is another powerful tool, that if carefully applied, can serve as a healthy foundation to a regenerative civilization.

However, a basic income alone doesn’t take into account individual contributions to improve our Commons, regenerate our planet, or make life more wonderful for ourselves and others.

Gratitude tokens compliment the Harvest (basic earned income) program beautifully, so people may get enough to live with dignity and get an extra reward based on their perceived contributions and gifts to others.

This is a beautiful way to recognize people who volunteer, provide gifts or other altruistic services such as:

- caring for children and elderly,
- house keeping,
- teaching and facilitating,
- healing services,
- artists,
- cleaning up pollution,
- regenerating our communities,
- and anything else that someone may express gratitude for receiving.

### Exchange Tokens versus Signal Tokens

SEEDS carries a growing diversity of tokens and tools to scale our coordination. While “exchange tokens” carry a market rate (can be bought/sold/traded for other currencies like, central bank currencies) “signal tokens” are not tradable and can’t be sold or bought.

**Example Exchange Tokens**

1. Seeds Currency
2. DHO/Project/Organisation equity tokens

**Example Signal Tokens**

1. Trust tokens (for voting)
2. Gratitude tokens (for gifting)
3. Badge tokens (like ambassador Badge) that can only be earned and provide various benefits

### Gratitude Rewards

For the first 2 cycles Citizens have already passed a proposal to fill the Gratitude Account with 106,528 Seeds where 20k will be available the first cycle and the remaining Seeds for the the 2nd (and possibly 3rd, depending on how this trial goes) cycle (to give people time to get used to using it).

If Citizens wish to continue filling the gratitude account we’ll need to make unique Campaign proposals to fill the account - any member may propose a campaign to top up the Gratitude Account!

## Let’s co-create a more generative economy!`
  },
  {
    slug: "rainbow-seeds",
    title: "Rainbow Seeds V1.0: Combining the Best of Local and Global Currencies for a Regenerative Economy",
    excerpt: "What if we could harness and cultivate all the benefits of a local currency (Rainbow Seeds) and combine them with all the benefits of a global currency (Seeds)?",
    date: "2021-11-02",
    category: "regenerative-economics",
    source: "medium",
    sourceUrl: "https://medium.com/joinseeds/rainbow-seeds-v1-0-combining-the-best-of-local-and-global-currencies-for-a-regenerative-economy-1fb713efd9b1",
    image: "/images/covers/NVgVuYxAxiGeEtXi-960.webp",
    imageAlt: "A rainbow over dark soil where seeds of every color are sprouting",
    content: `Creating local (bioregional, community, etc), topical (local food, regenerative health, etc), and organisational money backed by Seeds for bootstrapping globally regenerative economies.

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

_[our note] A picture stood here: seven quotations on community currencies. Its caption: Image Credit Mark Scheer via Will Ruddick on Community Inclusion Currencies._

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

1. provides a tool for local communities to make their own currencies/tokens;
2. backs the value of each local token in Seeds to help bootstrap adoption and trust for this new currency, and to unite all our interests together;
3. creates liquidity for locked Seeds (dSeeds) that communities in SEEDS are able to request the Citizens for via an “Alliance Proposal”.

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

This means that all local communities have an incentive (and are rewarded) when another local community grows adoption and use of their own local currency - this provides that incentive:

1. to collaborate across communities;
2. help new communities use these tools and get started;
3. and other incentives to collaborate and coordinate that aren’t present in local-only currencies.

### Example:

A community, let’s call them Regenville, wants to support the adoption of local food within their community. This aligns with the SEEDS ethos and mission and they hear that they might be able earn an “Alliance Share’’ in SEEDS to support their noble cause.

So, what do they do?:

1. They make a proposal to the Citizens of SEEDS and successfully win 50k dSeeds to support local food adoption in Regenville.
2. Now that they have 50k dSeeds they can create their own community token called “Regen Local Food (RFL)” token (boring name, I know).
3. This community now has 50k RLF tokens and only 50k of these tokens exist in the whole world! _This means that the community gets to decide for themselves how they value these tokens, how to exchange them for other currencies, or any other economic considerations that they desire. **Each community gets to design these unique traits for their unique token, and it can be whatever the local community agrees.**_
4. As it happens this community has an investor who’s passionate about local food and wanting to support this project. She makes a commitment to buy up each RLF for $1 a piece. _Communities don’t need 1 big investor, or even need to start with anyone agreeing to buy the tokens to get going, all they need is an agreement and trust to use the token to trade. Trust can be established with a commitment to buy the token, or it can be established through an agreement amongst members to accept it as payment._
5. Because of this agreement, the community agrees that each RLF is worth $1 each and agrees to keep it “pegged” at that price (this could happen even if Seeds is only worth $0.50 each at the time). _Communities can choose to value their token at anything they collectively agree to or just agree to value thir tokens at the exact same price as Seeds. The backing by Seeds just creates a “floor” for the globally agreed upon value._
6. Regenville members then go about using their RLF tokens to award grants to local food producers and kickstart their local food economy.

_An additional benefit of the RFL token is knowing that another community/cause wouldn’t be able to sell their unique Rainbow Seeds for the $50k that the investor provided, as **that money is only for the USD <-> RFL pair and no other.** Further, this provides a benefit to the SEEDS community as a whole because RFL tokens can’t be sold on exchanges for other tokens (and reducing the price of Seeds on exchanges). So, communities running experiments to build local and circular economies can’t sell their Seeds. So, communities can’t cause systemic harm AND they benefit from systemic success (a best of both worlds union)._

**In the above scenario, why does the investor/philanthropist buy tokens at $1 that are only backed by $0.50?**

**Many reasons, some could be:**

1. She’s more interested in supporting local food than maximising her profits;
2. Or, she is interested with **making a return and an impact**, and believes Seeds will be worth more than $1 in the future;
3. She wanted to support the community and local food with $50k in value. This was an easy way to do so while also supporting that community in transitioning into a new currency and economic system;
4. She understands that her impact could be equal or greater than $50k without her actually having to spend this money. It could be that the promise to buy RFL for $1 was all that the community needed to accept it as a medium of exchange, and it could be that the community never actually sells all their RFL tokens to her for $1. **So, she was able to bootstrap $50k worth of support for the Local Food Economy without actually having to spend the full $50k.** This is one of the most significant impacts of introducing a the Rainbow Seeds currency; as those seeking impact are able to boost economic and impact for regenerative causes without having to spend the full amount they otherwise would have if they stayed in the legacy economic systems alone.

## Rainbow Seeds and Seeds: Facilitating Regenerative Economies

Quick overview of the benefits of SEEDS and creating both local and global currencies in the same ecosystem.

### No transaction fees: Stop continued exploitation and concentration of wealth

First and foremost, **being free to transact** Seeds and any Rainbow Seeds, are superior to the vast majority of currency alternatives that charge transaction fees.

Transaction fees on local currencies create friction for adoption (as cash is free).

Transaction fees on global currencies extract value from the communities using the currency and concentrates that value to whomever is receiving these fees (often the already wealthy). A global currency with even a “miniscule” $0.05 fee per transaction would significantly drain value from the poorest communities on our planet, who are also the ones most desperate for better money, where $0.05 on every transaction isn’t “miniscule” but rather significant. **It’s critical that global currencies don’t have transaction fees** that would perpetuate the exploitation of poor communities (as fees set globally are always relative and have a relatively greater impact on the poor) and concentration of wealth.

### Shared tools

Any tool that is built for the global SEEDS community can be enjoyed by every local community that creates their own “Rainbow Seed”. This means local communities can use these new tools: wallets, decentralised exchanges, decentralised organisation and governance tools, etc. when sharing the same protocol and don’t have to create these tools themselves.

### Shared story

The movement, the storytelling, the successes of communities who’ve bootstrapped their circular and regenerative economies, are all additional fuel to help serve our global movement and the transition we need to take as a whole species and planet. **Working together, as communities across the globe, is our challenge and opportunity.**

### Shared underlying value accrual and liquidity

The global network of local communities all growing adoption of their own Rainbow Seeds and Seeds directly are all sharing in the combined increase in adoption of our common tools and network, which in turn will increase the value of Seeds, which will increase the value backing all Rainbow Seeds, which will encourage more adoption and create a beneficial positive feedback loop for the whole ecosystem.

### A voluntary and optional bridge from local to glocal

This also gives us an optional bridge for communities. Communities get to choose if they want to convert their Rainbow Seeds back into Seeds after go-live when those dSeeds are issued out and the SEEDS economy matures into a global economic system. Or, they can continue to use their unique Rainbow Seeds unique to their local community, the choice is theirs.

### A global support network for local communities

As a global currency that benefits from global adoption, the global SEEDS community can sustainably provide resources for helping new local communities learn about and adopt SEEDS (and is incentivized/rewarded for doing so). This isn’t the case with local-only currencies that require each local community to learn about, champion, and find their own methods to get support to create their own isolated currency.

### Rewarding local exchanges

In the SEEDS economy local exchanges are given greater reward (provides a multiplier for their contribution scores!) to those exchanging. This means that even if local communities bridge their Rainbow Seeds back into Seeds **there is still an incentive to buy local and keep value flowing in the local community**. This economic design is to encourage more local interaction and to reward local circular economies by providing appropriate incentives for doing so.

### Reversing inequality *before* Go-Live

If Seeds increase in value with global adoption, then the value backing each Rainbow Seed increases as well. This value increase is the same for every community using Rainbow Seeds. So, communities in the poorest parts of our globe will see a **relatively greater impact with this value appreciation** as a $0.10 increase in value could have a life-changing impact in some of the poorest communities while having only a minor impact in wealthier communities.

> Having local communities backed by a shared global currency gives us the medium and tool to reduce global inequality without having to “steal from the rich to give to the poor”.

### Reversing inequality *after* Go-Live

The SEEDS Global economy will continue to systemically reduce inequality after go-live through the Harvest mechanisms (you can learn more by exploring the [SEEDS Guide](https://docs.google.com/document/d/1C4w9Ol8VGabCIcQDVPDrwcTRoJXBqhrb7VjslwQbUGU/edit#) or [this video](https://youtu.be/4xwvGbzoUX0)).

By using SEEDS, local communities earn more Seeds from the Harvest for their community (a direct reversal of the exploitation that money has so far facilitated.

This brings more value into the local community, opposed to extracting value (such as fees and inflation), all the while local communities continue to improve their community governance processes in governing how to spend this new money together to finance regeneration.

### A global currency for solving global challenges

Before “Go Live” the Citizens of SEEDS can vote to give Alliance Shares to projects aimed at solving global challenges (reforestation, pollution clean up, education, etc.) and the whole economy benefits if SEEDS gains more awareness, utility, new members, etc. This has already been happening for the last 2+ years of SEEDS life.

After go-live the Harvest fuels a global treasury that the Citizens govern to continue to fund globally regenerative projects (none of this is practical with a local-only currency).

## Exploring More Use Cases

> “I want to support regenerative currencies and Seeds - but only for my local community. Can I provide money to buy Seeds, but only for my region?”

> “I want to provide support for a particular cause, say local food adoption, and I want to buy Seeds only for that cause. Can I provide N$ in liquidity to buy Seeds, but only for that cause?”

> “Our community wants to adopt a local currency! We love what SEEDS is about, but don’t quite feel comfortable with the idea of a global currency. Is there a way to get all the benefits of creating a regenerative global economy and currency (such as tools and network effects), with all the benefits of a local currency (keeping money and value circulating locally)?”

> “We want to experiment with new types of economies and currencies, but we don’t want to endanger the entire SEEDS economy in running our own experiments as they’re pretty radical. Is there a way to run a new currency experiment without causing any systemic risks to the SEEDS economy?”

**With Rainbow Seeds - the answer to all the above is YES!**

## Focused support and liquidity

There’s been a lot of desire for financiers to fund local and regenerative economy pilots in specific communities, yet so far in SEEDS this hasn’t been possible. That’s because Seeds aren’t local - they’re global. So, it hasn’t been possible for a funder to provide liquidity for a single region.

With Rainbow Seeds a community can acquire Seeds or dSeeds and use them to back their own local currency.

Those who want to fund a particular community can then provide liquidity for community’s token directly (opposed to providing liquidity for all Seeds).

### Example

A wealthy benefactor wants to run a UBI experiment in their community. They want to provide $10 Million to a single community as liquidity to guarantee that they will buy that specific community’s local currency.

This guarantee will quickly provide the trust needed for local businesses to accept this new token, knowing that they can always convert it to central bank money should they choose without worrying that another community will “cash out” their tokens using that $10 Million.

**This will mean that each Rainbow Seed will have its own exchanges, liquidity, price, community, etc…**

It’s possible that a local currency would trade for more (or less) than the price of Seeds. Just as there are current crypto experiments being run that trade at a 600x++ premium to the value that’s backing them (for example, OHM is a “backed currency” that trades for 600x+ more than the value backing the token!).

If communities require a stable token to start trading today they could agree to:

1. Value their token at $1;
2. Better, value their token to be anti-inflationary (increasing in value at the same rate their central bank money decreases in value);
3. or anything else a community wants to agree to do.

Then this community could immediately create a stable currency, or an anti-inflationary currency to start using today (and not wait for Seeds to mature to meet this need).

## Removing ecosystem risks of experimentation

If we use Seeds to experiment with various pilots, if those pilots go south this risk is carried by the entire SEEDS community and there is no way to contain risks of individual experiments.

### Example

Let’s say we run a pilot to give 1 million Seeds to a community for them to kickstart a circular and regenerative economy pilot. We release these Seeds to the community leader and instead of giving them out to 1000’s of people to start trading locally, they decide instead to sell them on the open market and abscond with the money. The potential for this risk causes the SEEDS community to be less willing and trusting to run such pilots and require a great deal of trust-building up front.

### Enter Rainbow Seeds!

With Rainbow Seeds we can instead give that community 1 million dSeeds (Seeds that are in an escrow account that can’t be sold on the market) to use as collateral to create 1 million “Circular Economy Credits” (Or, likely a more meaningful name for the community). These “Circular Economy Credits” can’t be sold on the open market until that community establishes an exchange and market for these tokens locally.

This is important, because now that community can create unique liquidity pools where people can invest directly into that Circular Economy pilot by only buying “Circular Economy Credits” opposed to any of the other tokens that communities are creating.

If that pilot fails to follow through with the agreement they made with the Citizens of SEEDS, then the Citizens can reverse the Alliance Share Agreement (as is the case with any standing Alliance Share) and recover the dSeeds that are in escrow. In this way, Citizens can be much more open, trusting and willing to have communities run experiments knowing that it cannot harm SEEDS as a whole (or the value of the Seeds currency) should that experiment fail or the leaders choose to not follow through with their agreements.

**This maintains sound economics for Seeds; while giving us more freedom to run experiments and liquidity for communities today!**

## Not just for communities and alliances

Rainbow Seeds can be used for local currencies or new types of global currencies that are designed for a specific purpose. Say a foundation wants to provide $77 Million towards funding Local Food Economies - they want to leverage the community and technology that SEEDS has provided. But, they don’t want to provide that $77m in liquidity for all of SEEDS, they want it to be specifically used for those participating in the Local Food Economy programs across the globe.

So, they can buy $77m in Seeds and use them to create their own “Local Food” token that they use specifically for funding local food programs. Or, since this project is particularly regenerative and helping create a regenerative civilization they could petition the Citizens of Seeds for a 77m dSeeds Alliance to support Local Food Economies. Then they could use their $77m to provide liquidity (guaranteed to buy back) each “Local Food” token for $1 each.

This gives us the ability for funders and organisations to target their impact and isolate their experiments all while leveraging the technology and community of SEEDS and providing value to the whole ecosystem and helping us all create the Regenerative Economies we so desperately need.

Or, just for fun, anyone with dSeeds (or who stakes Seeds) can mint a new token. You can create your very own currency backed by Seeds! Call it whatever you’d like and share it with your friends and family as “your” token!

## Reintegration: Merging Rainbow Seeds back with Seeds

How do we bring this all back together?

If or once the value of Seeds is greater than the value of a particular Rainbow Seed. For example, say your “Constant” Rainbow Seed is holding at ~$1.00-$1.07. If Seeds becomes worth $1.10 then there is incentive to convert them back into Seeds and gain the difference in value.

_In this way as Seeds increases in value (and if the deferred Seeds backing a Rainbow Seed are released) gradually Rainbow Seeds will be converted back into Seeds and unify our economy (for those who wish to). The other reason folks may convert their Rainbow Seeds back into Seeds is benefit from the Harvest protocols (as only Seeds are tracked for Contribution Scores)._

Since every “Rainbow Seed” is backed by Seeds, they are also limited by the number of Seeds in existence. So, an increase in demand for all new Rainbow Seeds also drives demand for Seeds. This way the ecosystem of a diversity of Rainbow Seeds gradually reintegrates into 1 as our economy matures.

_Join the conversation in the [Community Chat](https://discord.gg/rRtbasPCgB) (Discord) or Forum (Discourse)._

### The technical details:

1. If someone has issued Rainbow Seeds their first dSeeds released will move to the stake/mint contract for their Rainbow Seeds to be held as collateral for their Rainbow Seeds (for holders of their Rainbow Seeds to redeme for these Seeds).
2. These Seeds can then be redeemed by sending a “Rainbow Seed” back to that contract (and you will get 1 to 1 Seeds for each Rainbow Seed).
3. The contract will only allow an account to mint new tokens equal to the number of dSeeds and Staked Seeds of that account.`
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
