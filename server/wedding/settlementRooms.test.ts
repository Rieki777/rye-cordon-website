/*
 * A settlement's rooms, as its people meet them: what this browser remembers
 * of the settlements it is in and out of (a keeper's way in is never lost),
 * where the reason for a refusal is said, and the panels drawn to a string:
 * the invitation to someone with no design, a gathering on somebody's land,
 * the keepers' two links, and what is new since the last visit.
 */

import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import { describe, expect, it } from "vitest";
import { DesignPicker } from "../../client/src/components/wedding/settlement/DesignPicker";
import { Gatherings, memberWords } from "../../client/src/components/wedding/settlement/Gatherings";
import { JoinPanel } from "../../client/src/components/wedding/settlement/JoinPanel";
import { settleLink } from "../../client/src/components/wedding/settlement/KeeperTools";
import { designsHere, forgetDesign, forgetUnopened, noLongerIn, rememberOpened, rememberSeen, rememberSettlement, seenUpTo, settlementsHere } from "../../client/src/components/wedding/settlement/memory";
import { MyDomain } from "../../client/src/components/wedding/settlement/MyDomain";
import { removedWords, takeOut } from "../../client/src/components/wedding/settlement/removing";
import { SinceLastTime } from "../../client/src/components/wedding/settlement/SinceLastTime";
import { TakenOut } from "../../client/src/components/wedding/settlement/TakenOut";
import { clearedAt, spotOf, TroubleContext } from "../../client/src/components/wedding/settlement/trouble";
import { TAKEN_OUT } from "../../shared/wedding/commons";
import type { DomainLine, SettleGathering, SettleStep, SettleView } from "../../shared/wedding/settlement";
import { dateWords, SETTLE_COPY } from "../../shared/wedding/settlementCopy";

const shelf = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const draw = (el: ReactElement) =>
  renderToStaticMarkup(h(Router, { ssrPath: "/space/s" } as never, el))
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"');

const A = "aaaaaaaaaa";
const B = "bbbbbbbbbb";
const line = (id: string, goesBy: string, over: Partial<DomainLine> = {}): DomainLine => ({ id, goesBy, joinedAt: "2026-11-01T10:00:00.000Z", sentAt: "2026-11-01T10:00:00.000Z", picture: false, alone: true, onPublicMap: false, areaM2: 10000, ...over });
const party = (over: Partial<SettleGathering> = {}): SettleGathering => ({ id: "gggggggggg", kind: "work-party", date: "2027-04-10", title: "Hedge planting", coming: {}, by: B, forDomain: A, createdAt: "2026-12-01T10:00:00.000Z", ...over });
const viewFor = (domainId: string | undefined, gatherings: SettleGathering[], over: Partial<SettleView> = {}): SettleView => ({ id: "settlement0001", name: "Linden Hollow", count: 2, who: { keeper: false, invited: false, ...(domainId ? { domainId } : {}) }, v: 1, common: { house: true, school: true, grove: true }, listed: null, domains: [line(A, "Hazel"), line(B, "The Brooks", { alone: false })], gatherings, thumbs: {}, ...over });
const act = async () => true;
const gather = (view: SettleView, today = "2026-12-10") => draw(h(Gatherings, { view, busy: false, act, today }));

describe("what this browser remembers of its settlements", () => {
  it("forgets the ones a design is no longer in, keeps a keeper's way in, and lets an invitation explain itself", () => {
    const s = shelf();
    rememberSettlement({ ssid: "", id: "closed", name: "Closed", kind: "member", w: "WWWWWWWWWW" }, s);
    rememberSettlement({ ssid: "KKKKKKKKKK", id: "kept", name: "Kept", kind: "keeper", w: "WWWWWWWWWW" }, s);
    rememberSettlement({ ssid: "IIIIIIIIII", id: "out", name: "Taken out", kind: "invite", w: "WWWWWWWWWW" }, s);
    rememberSettlement({ ssid: "JJJJJJJJJJ", id: "in", name: "Still in", kind: "invite", w: "WWWWWWWWWW" }, s);
    rememberSettlement({ ssid: "LLLLLLLLLL", id: "other", name: "Another design's", kind: "invite", w: "OOOOOOOOOO" }, s);
    // what a list leaves out: never the keeper's own
    expect(noLongerIn("WWWWWWWWWW", ["in"], s).sort()).toEqual(["closed", "out"]);
    const after = Object.fromEntries(settlementsHere(s).map((x) => [x.id, x]));
    expect(Object.keys(after).sort()).toEqual(["in", "kept", "other", "out"]);
    expect(after.kept).toMatchObject({ ssid: "KKKKKKKKKK", kind: "keeper" });
    expect(after.kept.w).toBeUndefined();
    expect(after.out.w).toBe("WWWWWWWWWW");
    expect(after.other.w).toBe("OOOOOOOOOO");
  });

  it("never drops a session it still holds because another address did not open", () => {
    const s = shelf();
    rememberSettlement({ ssid: "KKKKKKKKKK", id: "kept", name: "Kept", kind: "keeper" }, s);
    forgetUnopened("kept", "OLDOLDOLD1", s);
    forgetUnopened("kept", null, s);
    expect(settlementsHere(s)).toHaveLength(1);
    forgetUnopened("kept", "KKKKKKKKKK", s);
    expect(settlementsHere(s)).toEqual([]);
    rememberSettlement({ ssid: "", id: "known", name: "Through a design", kind: "member", w: "WWWWWWWWWW" }, s);
    forgetUnopened("known", null, s);
    expect(settlementsHere(s)).toEqual([]);
  });

  it("keeps how far it has read, one line for each settlement", () => {
    const s = shelf();
    expect(seenUpTo("a", s)).toBeNull();
    rememberSeen("a", "2026-11-26T10:00:00.000Z", s);
    rememberSeen("b", "0", s);
    rememberSeen("a", "2026-12-01T10:00:00.000Z", s);
    expect([seenUpTo("a", s), seenUpTo("b", s)]).toEqual(["2026-12-01T10:00:00.000Z", "0"]);
  });

  it("still knows a design no list could keep (a sign-in link, blocked storage) when the picker is drawn again", () => {
    // no storage here at all, as in a browser that blocks it
    const picker = () => draw(h(DesignPicker, { value: "MMMMMMMMMM", onChange: () => undefined }));
    expect(picker()).toContain(SETTLE_COPY.noDesignHere);
    rememberOpened({ sid: "MMMMMMMMMM", title: "Opened by a sign-in link" });
    rememberOpened({ sid: "MMMMMMMMMM", title: "Opened by a sign-in link" });
    try {
      expect(designsHere()).toEqual([{ sid: "MMMMMMMMMM", title: "Opened by a sign-in link" }]);
      const again = picker();
      expect(again).toContain("Opened by a sign-in link");
      expect(again).toMatch(/<input[^>]*checked=""[^>]*value="MMMMMMMMMM"|<input[^>]*value="MMMMMMMMMM"[^>]*checked=""/);
      expect(again).not.toContain(SETTLE_COPY.noDesignHere);
      expect(again).not.toMatch(/<details[^>]* open/);
    } finally {
      forgetDesign("MMMMMMMMMM");
    }
    expect(designsHere()).toEqual([]);
  });
});

describe("the reason, beside the button that was pressed", () => {
  it("knows which form or card sent each step", () => {
    const at = (s: Record<string, unknown>) => spotOf(s as SettleStep);
    expect(at({ step: "gathering.add", kind: "common" })).toBe("add:common");
    expect(at({ step: "gathering.add", kind: "open-day", after: "gggggggggg" })).toBe("add:gggggggggg");
    expect(at({ step: "gathering.answer", id: "gggggggggg" })).toBe("gathering:gggggggggg");
    expect(at({ step: "domain.remove", id: B })).toBe(`remove:${B}`);
    expect(at({ step: "rename" })).toBe("rename");
  });

  it("is said in its own card and in no other, with the words that were found", () => {
    const view = viewFor(A, [party(), party({ id: "hhhhhhhhhh", title: "Another" })]);
    const html = draw(h(TroubleContext.Provider, { value: { trouble: { at: "gathering:hhhhhhhhhh", text: SETTLE_COPY.privateWords(["a@b.org"]) }, clear: () => undefined } }, h(Gatherings, { view, busy: false, act, today: "2026-12-10" })));
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html.indexOf('role="alert"')).toBeGreaterThan(html.indexOf(">Another<"));
    expect(html).toContain('I found "a@b.org" in your words.');
  });

  it("goes when its own form begins afresh, and never takes another spot's with it", () => {
    const refused = { at: "add:work-party", text: "No" };
    expect(clearedAt(refused, "add:work-party")).toBeNull();
    expect(clearedAt(refused, "add:common")).toBe(refused);
    expect(clearedAt(null, "add:common")).toBeNull();
  });
});

describe("a gathering on somebody's land", () => {
  it("says who called it, that the host's yes is awaited, and lets the host call it off", () => {
    const host = gather(viewFor(A, [party()]));
    expect(host).toContain(SETTLE_COPY.calledBy("The Brooks"));
    expect(host).toContain(SETTLE_COPY.youNotYet);
    expect(host).toContain('aria-label="Call it off: Hedge planting"');
    const caller = gather(viewFor(B, [party()]));
    expect(caller).toContain(SETTLE_COPY.calledByYou);
    expect(caller).toContain(SETTLE_COPY.hostNotYet("Hazel"));
    // a third neighbor reads it and cannot take it away
    const third = gather(viewFor("cccccccccc", [party({ by: undefined })]));
    expect(third).toContain(SETTLE_COPY.calledByGone);
    expect(third).not.toContain("Call it off");
    // once the host has said yes, nobody waits; a past one is tidied away, not called off
    expect(gather(viewFor(B, [party({ coming: { [A]: 1 } })]))).not.toContain(SETTLE_COPY.hostNotYet("Hazel"));
    const past = gather(viewFor(A, [party()]), "2027-06-01");
    expect(past).toContain('aria-label="Take it away: Hedge planting"');
    expect(past).not.toContain(SETTLE_COPY.youNotYet);
  });

  it("asks everybody how many are coming, one person or not", () => {
    const one = gather(viewFor(A, [party()]));
    expect(one).toContain(SETTLE_COPY.howMany);
    expect(one).toContain(">I am coming<");
    // the number is on the button only once it has been said
    const two = gather(viewFor(B, [party()]));
    expect(two).toContain(">We are coming<");
    expect(two).not.toContain(">We are coming: 2<");
    expect(gather(viewFor(A, [party({ coming: { [A]: 9 } })]))).toContain(">We are coming: 9<");
    expect(one).toContain(SETTLE_COPY.noMessages);
  });

  it("says when a pasted map link will not reach the neighbors, and what each field will read", () => {
    const notice = (t: { where: string; bring: string; note: string }) => draw(h(TakenOut, { lead: SETTLE_COPY.membersTakenOut, words: memberWords(t) }));
    const html = notice({ where: "https://maps.app.goo.gl/abc123", bring: "Gloves", note: "Park here: maps.app.goo.gl/xyz then walk" });
    expect(html).toContain(SETTLE_COPY.membersTakenOut);
    expect(html).not.toContain(TAKEN_OUT);
    expect(html).toContain("Where to meet would be left empty.");
    expect(html).toContain("The note will read: <strong>Park here: then walk</strong>");
    expect(html).not.toContain("What to bring will read");
    // an address in words stays, so there is nothing to tell
    expect(notice({ where: "12 Mill Lane, the green gate", bring: "", note: "46.0312, 8.0187" })).not.toContain(SETTLE_COPY.membersTakenOut);
  });
});

describe("a domain taken out", () => {
  const brooks = { id: B, goesBy: "The Brooks" };
  const LINKS = { keeper: "k".repeat(24), invite: "n".repeat(24) };
  /** a server that answers each kind of step as told, and keeps what it was asked */
  const server = (answers: Record<string, { links?: typeof LINKS } | null>) => {
    const asked: string[] = [];
    return { asked, act: async (s: SettleStep) => (asked.push(s.step), answers[s.step] ?? null) };
  };

  it("makes a new invitation only when it was ticked, and says which one works now", async () => {
    const plain = server({ "domain.remove": {} });
    const r = await takeOut(plain.act, brooks, false);
    expect(plain.asked).toEqual(["domain.remove"]);
    expect(removedWords(r!)).toBe("Removed: The Brooks.");
    const both = server({ "domain.remove": {}, "invite.renew": { links: LINKS } });
    const done = await takeOut(both.act, brooks, true);
    expect(both.asked).toEqual(["domain.remove", "invite.renew"]);
    expect(done!.links).toEqual(LINKS);
    expect(removedWords(done!)).toContain(SETTLE_COPY.removedRenewed);
  });

  it("says that the old invitation still works when the second step does not go through", async () => {
    let gone = 0;
    const half = server({ "domain.remove": {}, "invite.renew": null });
    const r = await takeOut(half.act, brooks, true, () => gone++);
    expect(gone).toBe(1);
    expect(r!.links).toBeUndefined();
    expect(removedWords(r!)).toBe(`Removed: The Brooks. ${SETTLE_COPY.removedNotRenewed}`);
  });

  it("changes nothing when the domain itself was not taken out", async () => {
    let gone = 0;
    const no = server({ "domain.remove": null, "invite.renew": { links: LINKS } });
    expect(await takeOut(no.act, brooks, true, () => gone++)).toBeNull();
    expect([gone, no.asked]).toEqual([0, ["domain.remove"]]);
  });
});

describe("the invitation, a domain's own card and the two links", () => {
  it("shows someone with no design how to begin one, and no form that cannot be sent", () => {
    const html = draw(h(JoinPanel, { id: "settlement0001", ssid: "IIIIIIIIII", onJoined: () => undefined }));
    expect(html).toContain('href="/w/new?way=land"');
    expect(html).toContain(SETTLE_COPY.needDesignLead);
    expect(html).not.toContain('maxLength="40"');
    expect(html).not.toContain(`>${SETTLE_COPY.joinButton}</button>`);
    // a keeper holds the keys: no invitation is waiting for them
    const keeper = draw(h(JoinPanel, { id: "settlement0001", ssid: "KKKKKKKKKK", needLead: SETTLE_COPY.needDesignKeeper, onJoined: () => undefined }));
    expect(keeper).toContain(SETTLE_COPY.needDesignKeeper);
    expect(keeper).not.toContain("this invitation");
    // with a design chosen: the form, and how long a name can be
    const form = draw(h(JoinPanel, { id: "settlement0001", ssid: "IIIIIIIIII", initialSid: "WWWWWWWWWW", onJoined: () => undefined }));
    expect(form).toContain('maxLength="40"');
    expect(form).toContain("0 of 40 letters.");
    expect(form).not.toContain('href="/w/new?way=land"');
  });

  it("tells a neighbor when the settlement is listed, and whether their land is drawn there", () => {
    const mine = (over: Partial<DomainLine>, listed: SettleView["listed"]) => {
      const me = line(A, "Hazel", over);
      return draw(h(MyDomain, { view: viewFor(A, [], { listed }), me, who: {}, busy: false, act, onView: () => undefined, onLeft: () => undefined }));
    };
    expect(mine({}, null)).not.toContain("shared library now");
    expect(mine({ onPublicMap: true }, { pid: "abcdefghijkl" })).toContain(SETTLE_COPY.listedDrawn);
    const not = mine({}, { pid: "abcdefghijkl" });
    expect(not).toContain(SETTLE_COPY.listedNotDrawn);
    expect(not).toContain('href="/space/s/abcdefghijkl"');
    expect(not).toContain(SETTLE_COPY.changeName);
  });

  it("writes which link is which before the key, and an address without the word is the old one", () => {
    const key = "k".repeat(24);
    expect(settleLink(key, "join")).toBe(`https://multiplayer.earth/space/s?join#${key}`);
    expect(settleLink(key, "keepers")).toBe(`https://multiplayer.earth/space/s?keepers#${key}`);
    expect(settleLink(key)).toBe(`https://multiplayer.earth/space/s#${key}`);
  });

  it("shows what words will read like once an address is out, and nothing while nothing is", () => {
    const words = (typed: string, cleaned: string) => draw(h(TakenOut, { words: [{ what: "The name", typed, cleaned }] }));
    expect(words("Linden Hollow ", "Linden Hollow")).not.toContain(TAKEN_OUT);
    expect(words("Linden a@b.org", "Linden")).toMatch(/The name will read: <strong>Linden<\/strong>/);
    expect(words("a@b.org", "")).toContain("The name would be left empty.");
  });

  it("lists what came since the last visit, with whose land it is on, and draws nothing when nothing did", () => {
    const view = viewFor(A, [party()], { domains: [line(A, "Hazel"), line(B, "The Brooks", { joinedAt: "2026-12-01T09:00:00.000Z" })] });
    const html = draw(h(SinceLastTime, { view, since: "2026-11-26T10:00:00.000Z" }));
    // (the day in the reader's own time zone)
    expect(html).toContain(`The Brooks. Joined ${dateWords("2026-12-01T09:00:00.000Z")}.`);
    expect(html).toContain("Hedge planting, Saturday, April 10, 2027. Called by The Brooks. It is on your land.");
    expect(draw(h(SinceLastTime, { view, since: "2026-12-02T10:00:00.000Z" }))).toBe("");
  });
});
