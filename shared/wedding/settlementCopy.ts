/*
 * The words of a settlement (lane SETTLE). Rye's own "I" for the site's
 * voice; a domain's own voice is "we" only when two people design it, and
 * "I" for one person. Nothing is bought or sold here: no money words. The
 * books' telling lives in canon.ts (SETTLEMENT_PANEL), never here.
 */

export const SETTLE_COPY = {
  eyebrow: "A settlement of many domains",
  newTitle: "Begin a settlement",
  newLead:
    "A settlement here is a few family domains side by side, around a common clearing with a common house and a school. I keep it as private as a design: only the people who hold its links can see it, and it never reads your design. It holds only the copies its neighbors choose to hand it.",
  fromDesign: "Which design begins it?",
  fromDesignHint: "A settlement is begun from one of your designs. It does not join on its own: you can join with it, or with another one, once it is made.",
  noDesignHere: "I do not know any of your designs in this browser yet. Open one with its private link, and I will remember it here.",
  pasteLink: "Your design's private link",
  pasteHint: "The link that opens your design as you. It stays in this browser.",
  openIt: "Open this design",
  name: "The settlement's name",
  nameHint: "A name the neighbors will know it by.",
  words: "A few words about it",
  wordsHint: "Your neighbors read this before they join. Say who is inviting them, and where the place is in spirit. Leave out addresses and links.",
  begin: "Begin the settlement",
  begun: "Your settlement is begun",
  linksLead: "Two links. Each one is a key, so keep them as you keep your design's own link.",
  keeperLink: "The keepers' link",
  keeperNote: "Whoever holds it can rename the settlement, set the common places, remove a domain, list it in the shared library or close it. Keep it for yourself, and for anyone who keeps it with you.",
  inviteLink: "The invitation link",
  inviteNote: "Send it to your neighbors. With it, the people of a design can look at the settlement's name and join with their design.",
  inviteShare: "Come and join the settlement on Space of Love.",
  openSettlement: "Open the settlement",

  /* the settlement's page */
  mapTitle: "The map",
  mapHint: "A picture of neighbors, not a survey: each land keeps its own shape, drawn at a size that lets everyone be seen, around the common clearing. Tap a land to see its design.",
  mapEmpty: "No domain has joined yet. When one does, its land appears here around the clearing.",
  clearing: "The common clearing",
  house: "Common house",
  school: "School",
  grove: "Common grove",
  domainsTitle: "The domains",
  joinedOn: "Joined",
  lastSent: "Last sent",
  yours: "yours",

  /* someone invited */
  invitedEyebrow: "You are invited",
  invitedLead:
    "A settlement here is a shared map: a few households, each with a land design of their own, drawn side by side around a common clearing. Once you join, you can see each other's lands, call a gathering and answer one. You can leave any time.",
  /* someone invited who has no design in this browser */
  needDesign: "First, a design of your own",
  needDesignLead: "You join with a land design of your own. It takes a few minutes to begin one, and this invitation will be waiting: come back to it on this page, or from your new design's Settings.",
  /* the same, for somebody who holds the keepers' link: no invitation is waiting for them */
  needDesignKeeper: "You join with a land design of your own. It takes a few minutes to begin one. Then come back here with it.",
  designMine: "Design a piece of land",
  haveDesign: "I already have a design",
  /* a neighbor whose copy was taken out */
  removedTitle: "Your land is no longer on this map",
  removedLead: "Your copy was taken out of this settlement. Your own design is untouched. If this is a surprise, ask the person who invited you.",
  /* its page no longer opens at all: the copy may have been taken out, or everything closed */
  removedOrClosed: "Your copy is not in this settlement any more: it was taken out, or the settlement was closed. Your own design is untouched. If this is a surprise, ask the person who invited you.",
  openMine: "Open my design",
  joinAgain: "Join again",
  joinTitle: "Join with this design",
  joinLead: "Joining hands the settlement a copy of your design, made at that moment, apart from the design itself. It never reads your design again until you press Send my latest design.",
  holds: "What the settlement will hold",
  holdsList: [
    "The shape and size of your land",
    "Every plant and place on your map, with its label",
    "The climate, hardiness zone and ecoregion name",
    "The name you go by here, which you type now",
  ],
  never: "What it never holds",
  neverList: [
    "The names in your design, your notes, the words you wrote, your kin and emails",
    "Your circle, who is coming and who is bringing what",
    "Where exactly your land is, unless someone writes it in a gathering",
    "The picture under your map, unless you tick it",
  ],
  goesBy: "The name you go by here",
  goesByHint: "A family name or a first name, your choice. It is typed fresh here and never taken from your design.",
  goesByCount: (n: number, max: number) => `${n} of ${max} letters.`,
  picture: "Send the picture under my map too",
  pictureHint: "Only the people of this settlement can see it.",
  publicMap: "If the settlement is listed in the shared library, draw my land on its public map",
  publicMapHint: "With no name, small among the others. Off unless you tick it, and you can change it any time.",
  chooseDesign: "Which design joins?",
  joinButton: "Join with this design",
  joinedNote: "You have joined. Your land is on the map.",
  privateFound: "Something private would stand in the copy, so I did not send it:",
  privateFix: "Change those words in your design (often a plant's label), then try again.",
  rememberHint: "Open your design in this browser once, and come back to this invitation: I will list it here.",
  alreadyIn: "This design is already in the settlement.",

  /* a joined domain's own card */
  mineTitle: "Your domain here",
  sendLatest: "Send my latest design",
  sendHint: "Your copy here stays as it was when you last sent it. Press this after you change your design.",
  sent: "Sent. The settlement now holds your latest design.",
  leave: "Leave the settlement",
  changeName: "Change the name",
  saveName: "Save the name",
  nameSaved: "Saved. Your neighbors see the new name.",
  /* said to every joined domain while the settlement is listed */
  listedDrawn: "This settlement is in the shared library now, and your land is drawn on its public map, with no name.",
  listedNotDrawn: "This settlement is in the shared library now. Your land is not drawn there.",
  leaveConfirm: "Leave it? Your copy is taken out at once. Your design is not touched, and you can join again with the invitation link.",
  /* the gatherings on that land go with it: said only when there are any still to come */
  leaveGatherings: (n: number) => (n === 1 ? "The gathering for your land goes too, and I do not tell the others." : `The ${n} gatherings for your land go too, and I do not tell the others.`),
  leaveYes: "Yes, leave",
  leftTitle: "You have left",
  left: "You have left the settlement. Your copy is gone from it.",

  /* gatherings */
  gatherTitle: "Gatherings",
  gatherLead: "Work parties, open days and the plain common gatherings of the settlement. Every domain can call one and every domain can answer.",
  noMessages: "I do not send messages about this settlement. Come back here, or agree on another way to reach each other.",
  /* what came since this browser last looked */
  sinceTitle: "Since you were last here",
  sinceYourLand: "It is on your land.",
  seeDomains: "See the domains",
  seeGatherings: "See the gatherings",
  /* who called it, and whether the people of the land have said yes */
  calledByYou: "Called by you",
  calledBy: (name: string) => `Called by ${name}`,
  calledByGone: "Called by a neighbor who has since left",
  hostNotYet: (name: string) => `Still waiting for a yes from ${name}, whose land it is on.`,
  youNotYet: "This is on your land, and you have not said yes to it yet. Say you are coming, or call it off.",
  /* only the settlement's own people read a gathering */
  whereHint: "Only the people of this settlement see this. An address is fine here, in words. Web addresses and map links are taken out.",
  /* what the cleaner takes out of where, the note and what to bring: less than of a name */
  membersTakenOut: "I take out emails and web addresses, map links too. Write the address in words.",
  privateWords: (found: string[]) => `I found ${found.map((f) => `"${f}"`).join(", ")} in your words. Everyone here would see it, so I did not send it. Take it out and try again.`,
  gatherNone: "No gatherings yet.",
  callWorkParty: "Call a work party",
  callOpenDay: "Call an open day after it",
  callCommon: "Call a common gathering",
  workPartyFor: "Whose land is it for?",
  bring: "What to bring",
  bringHint: "Tools, gloves, seedlings, a dish to share.",
  howMany: "How many are coming",
  notComing: "Not coming after all",
  coming: "coming",
  comingFrom: "Coming",
  noOneYet: "No one has said yet.",
  openDayFollows: "An open day follows",
  linkToDay: "This is also my planting day",
  linkedHint: "Tied to the planting day in your own design. Nothing is copied between them: change each one in its own place.",
  linkedOthers: "It is also the planting day on their own land.",
  openMyDay: "Open my planting day",
  /* one still to come is called off, a past one is taken away */
  callOff: "Call it off",
  callOffAsk: "Call this off?",
  callOffComing: (n: number) => (n === 1 ? "1 person has said they are coming." : `${n} people have said they are coming.`),
  callOffOpenDay: "The open day after it goes too.",
  callOffTell: "I do not tell them, so let them know yourself.",
  callOffYes: "Yes, call it off",
  remove: "Take it away",
  removeAsk: "Take it away for good?",
  removeYes: "Yes, take it away",
  keepIt: "Keep it",
  past: "Past gatherings",

  /* keepers */
  keepTitle: "Keepers' tools",
  keepLead: "You hold the keepers' link.",
  forYouAlone: "For you alone",
  rename: "Save the name and words",
  commonTitle: "The common places",
  commonHint: "What stands in the common clearing.",
  listTitle: "In the shared library",
  listOn: "List it in the shared library",
  listHint: "Off unless you switch it on. Listed, it shows its name and its map, with no names of the domains. A domain's land is drawn there only when its people said yes. You can take it back any time.",
  listedNow: "Listed in the shared library.",
  listedLink: "See it as everyone sees it",
  takenDown: "I took this settlement out of the shared library after a report. You can list it again, and I will look again if it is reported.",
  newInvite: "Make a new invitation link",
  newInviteHint: "The old one stops working at once. Domains that have joined stay.",
  /* lane SEC3: a new keepers' link */
  newKeeper: "Make a new keepers' link",
  newKeeperConfirm: "The old keepers' link stops working at once, in every browser that opened it. This browser moves to the new one. Anyone who keeps the settlement with you will need the new link.",
  newKeeperYes: "Make the new link",
  newKeeperKeep: "Keep the old one",
  newKeeperDone: "A new keepers' link is made. The old one no longer opens anything. Keep this one somewhere safe.",
  /* lane SEC3: how many gatherings one domain may keep */
  gatherCap: "Each domain can keep up to 12 gatherings here at once. Take away a past one to call another.",
  removeDomain: "Remove this domain",
  removeConfirm: "Remove it? Its copy is taken out at once, and its design is not touched.",
  removeRejoin: "They can join again with the invitation link they have, unless you make a new one.",
  removeGatherings: (n: number) => (n === 1 ? "The gathering for its land goes too, and I do not tell the others." : `The ${n} gatherings for its land go too, and I do not tell the others.`),
  removeRenew: "Make a new invitation link too, so the old one stops working",
  removeRenewHint: "It stops for everyone: anyone you invited who has not joined yet will need the new link.",
  removed: (name: string) => `Removed: ${name}.`,
  removedRenewed: "Here is the new invitation link. The old one no longer opens anything.",
  removedNotRenewed: "The invitation link did not change, so the old one still works. Make a new one above.",
  newInviteLink: "The new invitation link",
  close: "Close the settlement",
  closeHint: "Everything in it goes at once: its map, every copy, every gathering and both links. No design is touched.",
  closeConfirm: "Type close to say you mean it",
  closeYes: "Close it for good",
  closedTitle: "The settlement is closed",
  closed: "The settlement is closed. Everything in it is gone.",
  joinWithMine: "Join with one of my designs",

  /* not open */
  notOpenTitle: "This settlement is not open to you",
  notOpenLead: "Its link may have been replaced, the settlement may be closed, or the address may be wrong. A settlement is private: only the people with its links can see it.",
  offlineTitle: "I could not reach the settlement",
  offlineLead: "Check your connection and try again in a moment.",

  /* where to find them */
  spaceTitle: "A settlement of many domains",
  spaceLead: "Bring your design beside your neighbors' around a common clearing, with a common house, a school and a grove. Call a work party for a neighbor's land, and an open day after it.",
  cardTitle: "Settlements",
  cardLead: "Join your land with your neighbors' around a common clearing. A settlement holds only a copy of your design, and only when you send it.",
  yourSettlements: "Your settlements",
  invitation: (name: string) => `Invitation: ${name}`,
  invitesHere: "Invitations in this browser",
  thisDesignIn: "This design is in",

  /* the library */
  libLead: "Settlements whose keepers chose to list them: each one's name and its map, with no names of the people. A land is drawn only when its people said yes.",
  libNone: "No settlement is listed yet.",
  libCount: (shown: number, all: number) => `${all} ${all === 1 ? "domain" : "domains"}${shown === all ? "" : `, ${shown} drawn`}`,
  publicEyebrow: "A settlement, listed by its keepers",
  publicLead: "Its name and its map, as its keepers chose to share them. The lands are drawn small around the common clearing, with no names, and only where their people said yes.",
  report: "Report this settlement",
  reportLabel: "What is wrong with it?",
  reportHint: "A few words is enough. Please do not include anyone's private details.",
  reportSend: "Send the report",
  reportThanks: "Thank you. I read every report. Nothing is taken down by a report alone, and I will look at this one.",
} as const;

/** "November 26, 2026 at 9:41 AM": when a copy was sent, to the minute, since it may be sent twice in a day. */
export function sentWords(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${dateWords(iso)} at ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

/** "Joined May 2, 2027" style dates, in the reader's own way of writing them. */
export function dateWords(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}
