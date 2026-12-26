/*
 * What each page is, said in schema.org's words, so a search engine doesn't
 * have to guess: who Rye is, which organizations he helped found, which page
 * is a piece he wrote, which is a book, which is a talk. The server writes it
 * into the head. Only facts the pages themselves state.
 */

import { topics } from "../client/src/data/blogIndex";
import { blogPosts } from "../client/src/data/blogPosts";
import { editions, getEdition, TERMS } from "../client/src/data/books";
import { SITE, type PageMeta } from "../shared/pageMeta";

type Node = Record<string, unknown>;
const RYE = { "@id": `${SITE}/#rye-cordon` };

const ryeHimself: Node = {
  "@type": "Person",
  ...RYE,
  name: "Rye Cordon",
  alternateName: ["Rieki Cordon", "Rye (Rieki) Cordon"],
  url: `${SITE}/`,
  image: `${SITE}/images/rye-portrait.webp`,
  jobTitle: "Game designer for regenerative villages",
  description:
    "Game designer for regenerative villages: economic, governance and financial games that real people play to grow real villages.",
  knowsAbout: ["Village economy design", "Decentralized governance", "Regenerative economics", "Cryptocurrency design", "Permaculture", "Holistic health"],
  sameAs: ["https://www.linkedin.com/in/rieki-cordon777/", "https://steemit.com/@rieki", "https://rieki.medium.com"],
  // what he builds today, as his short bio says
  worksFor: [
    { "@type": "Organization", "@id": "https://regencivics.earth/#organization", name: "ReGen Civics", url: "https://regencivics.earth" },
    { "@type": "Organization", name: "Amora", url: "https://amora.cr" },
  ],
};

const site: Node = { "@type": "WebSite", "@id": `${SITE}/#site`, url: `${SITE}/`, name: "multiplayer.earth", description: "Earth is a multiplayer game. The field journal of Rye Cordon.", publisher: RYE, inLanguage: "en" };

/** the two organizations his story says he founded or co-founded, each pointing back to him */
const organizations: Node[] = [
  { "@type": "Organization", name: "The Heart Collaborative", founder: RYE },
  { "@type": "Organization", name: "SEEDS", url: "https://joinseeds.earth", founder: RYE },
];

/** the software named on this site, by the address its own site gives it (another program has nearly the same name) */
const villageOs: Node = {
  "@type": "SoftwareApplication",
  "@id": "https://regencivics.earth/village-os#software",
  name: "Village OS",
  url: "https://regencivics.earth/village-os",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  publisher: { "@id": "https://regencivics.earth/#organization" },
};

const talk: Node = {
  "@type": "VideoObject",
  name: "Rye Cordon: Co-Creating a Global Renaissance",
  description: "A talk from the stage at The Conscious Society in Ubud, Bali.",
  thumbnailUrl: "https://i.ytimg.com/vi/XkWgO7bLJxA/hqdefault.jpg",
  uploadDate: "2020-01-26",
  embedUrl: "https://www.youtube-nocookie.com/embed/XkWgO7bLJxA",
  contentUrl: "https://www.youtube.com/watch?v=XkWgO7bLJxA",
};

const crumbs = (...at: Array<[string, string]>): Node => ({
  "@type": "BreadcrumbList",
  itemListElement: at.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${SITE}${path}` })),
});

/** The graph for one public page, or null for a page that says nothing about itself (a private one, a missing one). */
export function jsonLdFor(pathname: string, meta: PageMeta): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (meta.notFound) return null;
  const page: Node = { "@type": "WebPage", "@id": meta.canonical, url: meta.canonical, name: meta.title, description: meta.description, isPartOf: { "@id": `${SITE}/#site` }, inLanguage: "en" };
  const graph: Node[] = [site, ryeHimself, page];

  const post = blogPosts.find((b) => path === `/blog/${b.slug}`);
  const book = path.startsWith("/book/") ? getEdition(path.slice(6)) : undefined;
  if (path === "/") graph.push(...organizations);
  else if (path === "/journey") Object.assign(page, { "@type": "ProfilePage", mainEntity: RYE }), graph.push(...organizations);
  else if (path === "/games") graph.push(villageOs);
  else if (path === "/speaking" || path === "/reel") graph.push(talk);
  else if (post) {
    graph.push(
      {
        "@type": "Article",
        "@id": `${meta.canonical}#article`,
        mainEntityOfPage: { "@id": meta.canonical },
        headline: post.title,
        description: post.excerpt,
        image: meta.image,
        datePublished: post.date,
        author: post.with ? [RYE, { "@type": "Person", name: post.with }] : RYE,
        publisher: RYE,
        inLanguage: "en",
        articleSection: topics[post.category].label,
        wordCount: post.content.trim().split(/\s+/).length,
        ...(post.sourceUrl ? { isBasedOn: post.sourceUrl } : {}),
      },
      crumbs(["Writings", "/blog"], [post.title, path]),
    );
  } else if (book?.status === "published") {
    // one book in two editions tells them apart by their names; a book of its own has a second title
    const oneOfTwo = editions.some((e) => e !== book && e.title === book.title);
    graph.push(
      {
        "@type": "Book",
        "@id": `${meta.canonical}#book`,
        mainEntityOfPage: { "@id": meta.canonical },
        name: book.title,
        [oneOfTwo ? "bookEdition" : "alternativeHeadline"]: book.subtitle,
        description: book.description,
        image: meta.image,
        author: RYE,
        inLanguage: "en",
        isAccessibleForFree: true,
        copyrightHolder: RYE,
        copyrightNotice: TERMS,
        wordCount: book.wordCount,
      },
      crumbs(["The free book", "/book"], [book.title, path]),
    );
  }
  // "<" escaped, so nothing in a title can close the script element
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}
