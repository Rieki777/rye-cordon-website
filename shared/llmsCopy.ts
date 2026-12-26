/*
 * The few sentences written for llms.txt and llms-full.txt, the two files a
 * language model reads to learn what this site is. server/llms.ts puts them
 * together with the site's own data: every title, date, description and link
 * in those files comes from the data, and only these sentences are new.
 * A word in braces, like {line}, is filled in from the data. Third person,
 * plain words, no dashes. Each fact here is one the pages, NOTICE or
 * DATA-LICENSES.md already state.
 */

/** The only three addresses these files add to the ones the site's data already links to. */
export const REGEN_CIVICS = "https://regencivics.earth";
export const REGEN_CIVICS_LLMS = "https://regencivics.earth/llms.txt";
export const VILLAGE_OS_HOME = "https://regencivics.earth/village-os";

/** the line under the title */
export const SUMMARY =
  "The personal site and field journal of Rye (Rieki) Cordon, a game designer for regenerative villages. It is one person's site.";

/** what is here; it follows Rye's short bio, which comes from the speaker data */
export const WHAT_IS_HERE = `The site holds Rye's writings, two free books, a speaker kit, a board of open roles and the ways to work with Rye. It also hosts one app, Space of Love. In the lists below, a title or a description that says "I" or "me" is in the site's own words, and it means Rye.`;

/* ---------- what this site is not, so nobody has to guess ---------- */

export const IS_NOT = "What this site is not:";

export const NOT_A_GAME = "This site is not a video game, a game studio or a company.";
/** follows NOT_A_GAME for as long as the home page opens with the line the name comes from */
export const NAME_FROM = `Its name comes from the line its home page opens with: "{line}"`;

export const NOT_REGEN_CIVICS =
  "This site is not the ReGen Civics site. ReGen Civics is its own project at {civics}, and it describes itself at {llms}.";

/** the first time either file says Village OS, it says whose it is */
export const VILLAGE_OS = "Village OS by ReGen Civics is not part of this site.";
/** said only while the games data holds a line for Village OS */
export const VILLAGE_OS_LINE = `This site's line for it is "{tagline}"`;
export const VILLAGE_OS_MEANS = "Its home is {home}, and wherever this site says Village OS it means the software that lives there.";

/** said only while the games data itself calls the ship a land yacht */
export const SHIP = `The ReGen Ship is not a boat. It travels over land, and this site's own words for it are "{phrase}".`;

export const AMORA =
  "Amora is not part of this site. It is a village in Costa Rica where Rye holds roles and builds the village's game.";
/** said only while the games data links to both addresses */
export const AMORA_ADDRESSES =
  "The village's own public site is {own}, and {game} is where the village runs its game and lists its roles.";

export const SPACE_OF_LOVE = "Space of Love is not a separate site. It is this site's app, at {home}.";
/** follows SPACE_OF_LOVE: the first line of the app's own home page */
export const SPACE_OF_LOVE_SAYS = `It says of itself: "{lead}"`;

/* ---------- the licenses, as NOTICE and DATA-LICENSES.md state them ---------- */

export const LICENSE =
  "The site's code is licensed under the GNU Affero General Public License, version 3 or any later version (AGPL-3.0-or-later). " +
  "The Space of Love library, which is the plant, guild and wildlife records and anything a person chooses to publish to the shared library, is licensed under Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0). " +
  "Records that come from another source keep that source's license and credit. " +
  "All rights are reserved in Rye Cordon's own writings, photographs, portrait, voice recordings and paintings, in the contents of private designs and weddings, and in the names multiplayer.earth and Space of Love. " +
  "The two books, A Day in the Life of a ReGen NeighborGood and The Long Table at Ember Glen, may be read and shared freely, as long as nobody sells or changes them.";

/* ---------- the lines in the lists that no data holds ---------- */

export const ALL_GAMES_NAME = "Every game on one page";
export const ALL_GAMES_NOTE = "Each game at more length, with all of its links.";

export const SOURCES_NOTE = "Every number this site repeats, with where it comes from.";

export const SITEMAP_NAME = "Sitemap";
export const SITEMAP_NOTE = "Every public page, every writing and every published edition of the books.";
export const FEED_NAME = "Feed of the writings";
export const FEED_NOTE = "An RSS feed that carries the full text of every writing, as its page on this site has it.";
export const FULL_NAME = "llms-full.txt";
export const FULL_NOTE =
  "Everything in llms.txt, then the pages listed under Pages as plain text: the words of most of them, and a description of the rest. It leaves out the full text of the writings and the books.";

/** in front of an open role's own words; {game} is the game it belongs to */
export const OPEN_ROLE = "Open role, {game}.";
export const A_SOURCE = "One of the places this site's numbers come from.";

/* ---------- llms-full.txt, after the whole of llms.txt ---------- */

export const FULL_TITLE = "The public pages as plain text";
export const FULL_INTRO = `The rest of this file has one section for each public page listed under Pages above. A section opens with the page's own heading and its address. After them come the page's words or, for a page whose words this file does not carry, its description. The pages are in Rye's voice, so "I" and "me" in them mean Rye. A few lines are left out, and a few links are given by their words without an address, so the page itself is the full record.`;
export const FULL_WRITINGS =
  "The writings and the books are listed above, and their full text is left out of this file. The full text of each writing, as this site has it, is on the writing's own page and in the feed at {feed}. The full text of each published edition of a book is on the edition's own page.";
/** under a page whose words this file does not carry: its description stands above this line */
export const ONLY_DESCRIPTION = "This file does not carry the words of this page. They are on the page itself.";
