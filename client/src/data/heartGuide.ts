/*
 * Lead with Heart, Manage with Mind, Know with Gut: Rye's guide, word for word
 * as he wrote it. The PDF in the toolkit is laid out from here
 * (scripts/make-pdfs.mjs). The little pictures he typed into his text stay where
 * he put them; the PDF paints each one.
 */

/** the picture he typed, and what it shows */
export const SIGNS: Record<string, string> = { "🧠": "brain", "🫀": "heart", "🤰": "belly", "☯️": "yin and yang" };

export interface GuidePart {
  id: "opening" | "mind" | "heart" | "gut" | "whole";
  /** his heading, with its picture */
  title: string | null;
  paragraphs: string[];
}

export const heartGuide: { title: string; lines: string[]; parts: GuidePart[] } = {
  /** what the site calls it */
  title: "Lead with Heart, Manage with Mind, Know with Gut",
  /** the three lines it opens with */
  lines: ["🧠 MANAGE with BRAIN", "🫀 LEAD with HEART", "🤰 KNOW with GUT"],
  parts: [
    {
      id: "opening",
      title: null,
      paragraphs: [
        "The oceans of information we’re all swimming in are increasingly polluted. Much like our physical oceans the landscapes where we seek information are filled with garbage.",
        "Propaganda and lies everywhere! There’s even propaganda on creating new words for propaganda and lies.",
        "Much like our actual oceans we’re getting filled up with all sorts of novel, lifeless and toxic material. We even had to invent new words for this:",
        "Misinformation, disinformation, malinformation, deep fakes, AI hallucinations, and so on.",
        "We can hardly tell if the “people” we engage online or on the phone are humans or robots.",
        "IMO many of our struggles, stresses, and overwhelming challenges are a result of improper use of our own bodies and their gifts.",
        "Specifically today I want to talk about the 3 major centers we have for understanding our world and making decisions.",
        "Each of these areas of our bodies 🧠 🫀🤰are packed with neurons and have unique abilities to “talk” to us and provide us insights about our lives and the world.",
        "For examples:",
      ],
    },
    {
      id: "mind",
      title: "🧠 MANAGE WITH MIND",
      paragraphs: [
        "The brain is a powerful organ at processing information.",
        "It can help us when we give it a task with finite options (such as HOW to do things).",
        "However, it has severe limitations when we set it to figure out tasks with infinite options (such as WHAT to do).",
        "For example it can help us figure out HOW to move to a new city once we’ve decided where we want to go (a finite task). However, if we try to employ it with the task of figuring out which city to move to - and provide it the entire world of options - the brain can spend many lifetimes working through all the variables and coming to partial (and unsatisfactory) conclusions.",
        "This experience is also known as “decision fatigue” and the burnout we experience by employing this organ to the wrong task.",
        "We also experience this struggle with the common symptom of “buyers remorse” and other cliches of unsatisfied decisions that we made using the brain.",
        "When we employ our brain into making a decision it can often keep “changing its mind” as new information comes in or the brain has had more time to process.",
        "This is great when we’re holding beliefs in our minds (that should change with new information) but not so great when we’re trying to make decisions - which leads to constantly feeling burnt out, overwhelmed, and unsatisfied with life’s many choices.",
        "The brain houses our schemas, heuristics, biases and other belief systems that we’ve developed over our lives. These are (and should be) constantly changing as we and our world changes to best adapt to new situations.",
      ],
    },
    {
      id: "heart",
      title: "🫀LEAD WITH HEART",
      paragraphs: [
        "The heart generates its own electromagnetic field which can connect to the electromagnetic field of the earth, other humans, and other living beings.",
        "Information flows through electromagnetic fields (in a similar fashion to how data flows through wireless communication using fields) and this occurs beyond most conscious awareness.",
        "Our hearts receive vast amounts of information this way, which then is often turned into feelings.",
        "We’ve heard the saying ‘a picture contains a thousand words’, well a feeling contains a thousand pictures.",
        "These feelings deliver us information about people, environments, situations and more that our brains aren’t able to comprehend.",
        "If we’re used to employing our brains for decisions, then our brain may try to adapt to this situation by “hallucinating” or otherwise making up a reason for the feeling - which often is only part of the story, if true at all.",
      ],
    },
    {
      id: "gut",
      title: "🤰KNOW WITH GUT",
      paragraphs: [
        "I’m reminded of this mantra",
        "English words describing different types of inner knowing (notice how all these words start with “in”).",
        "🧠",
        "Insight, inference, ingenuity",
        "🫀",
        "Instinct, introspection, intimacy",
        "🤰",
        "Intuition, inkling, inclination",
      ],
    },
    {
      id: "whole",
      title: "☯️",
      paragraphs: [
        "To add further complexity to this scenario there’s a “masculine” and “feminine” component to each of these organ/mind centers.",
        "What science is calling the “left brain” and “right brain” talk about the polarity in the brain. We could also further distinguish between the “left gut/heart” and “right gut/heart” to talk about the various differences in perspectives these complementary polarities possess and how they communicate in unique ways.",
        "One way of looking at this is that each of these centers (and their polarities, among other differentiations) has a unique personality. If you’ve noticed that sometimes it feels like you have a host of different voices in your mind that hold different perspectives - well, we actually do - they’re just not all contained within our 🧠!",
      ],
    },
  ],
};

/** every line of it, in the order he wrote them */
export const guideLines = [...heartGuide.lines, ...heartGuide.parts.flatMap((p) => (p.title ? [p.title, ...p.paragraphs] : p.paragraphs))];
