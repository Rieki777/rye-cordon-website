/*
 * My letters: nobody is on the list until they have said yes from their own mailbox.
 *
 * The form sends one email and keeps nothing. The link in it opens /letters, a
 * page that says what will happen and has one button, and only pressing that
 * puts the address on the list: a mail program that opens every link says yes
 * for nobody. The link's key sits after the "#", so it is in no server log and
 * no other site is told it. It holds the address, sealed and dated with the
 * site's own secret, which is why nothing has to be kept before the yes.
 */

import { createHash } from "crypto";
import { EncryptJWT, errors, jwtDecrypt, type JWTPayload } from "jose";
import { BOOKING_EMAIL } from "../client/src/components/speaking/speakerData";
import { ENV } from "./_core/env";
import { signingSecret } from "./wedding/secret";

/** how many days a link is good for */
export const LINK_DAYS = 7;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/* ---------------- the link's key ---------------- */

/** a secret of these links' own, made from the site's: no other key of ours opens here, and none of these opens anything else */
const seal = () => createHash("sha256").update(`letters|${signingSecret()}`).digest();

/** The key in an email's link: the address it went to, which nobody can read out of it, and the day it runs out. */
export const makeYesKey = (email: string, days = LINK_DAYS) =>
  new EncryptJWT({ email }).setProtectedHeader({ alg: "dir", enc: "A256GCM" }).setIssuedAt().setExpirationTime(`${days}d`).encrypt(seal());

/** Whose yes a key stands for, and whether it has run out. Null for one that isn't whole, or was never made here. */
export async function readYesKey(key: string): Promise<{ email: string; old: boolean } | null> {
  const from = (p: JWTPayload, old: boolean) => (typeof p.email === "string" ? { email: p.email, old } : null);
  try {
    const { payload } = await jwtDecrypt(key, seal(), { keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"] });
    return from(payload, false);
  } catch (e) {
    return e instanceof errors.JWTExpired ? from(e.payload, true) : null;
  }
}

/* ---------------- the email ---------------- */

/** The one email the form sends. It repeats nothing a visitor typed, asks no other server for anything, and counts nobody. Exported for its test. */
export function yesMail(link: string) {
  const ask = "Do you want my letters?";
  const who = "Somebody put this address into a form on multiplayer.earth, most likely you.";
  const what = "They're infrequent letters on game design for Earth: village economies, governance that works, health sovereignty. I only write when I have something worth your time.";
  const no = `If it wasn't you, or you've changed your mind, do nothing and nothing happens. The link runs out by itself in ${LINK_DAYS} days.`;
  const p = (words: string, look = "font:16px/1.6 Arial,sans-serif;color:#24261d") => `<p style="margin:0 0 20px;${look}">${words}</p>`;
  return {
    subject: "Say yes and you'll get my letters",
    text: `${ask}\n\n${who} If you'd like my letters, open this link, then press the button on the page:\n\n${link}\n\n${what}\n\n${no}\n\nRye (Rieki) Cordon\nmultiplayer.earth`,
    html: `<div lang="en" style="max-width:560px;margin:0 auto;padding:24px;background:#f8f2e3"><h1 style="margin:0 0 14px;font:500 26px/1.2 Georgia,serif;color:#24261d">${ask}</h1>${p(`${who} If you'd like my letters, press here, then once more on the page that opens.`)}<p style="margin:0 0 22px"><a href="${link}" style="display:inline-block;background:#2f5236;color:#f8f2e3;text-decoration:none;font:700 15px Arial,sans-serif;padding:13px 20px;border-radius:6px">Join my letters</a></p>${p(what)}${p(no, "font:14px/1.6 Arial,sans-serif;color:#4a4a3c")}<p style="margin:0;font:italic 16px/1.5 Georgia,serif;color:#24261d">Rye (Rieki) Cordon</p></div>`,
  };
}

/** Hand it to the mail service. True once it has been taken. Neither the address nor the link is ever in the log of the live site. */
async function post(to: string, link: string): Promise<boolean> {
  if (!ENV.resendApiKey) {
    console.warn(`[Letters] mail is off (no RESEND_API_KEY)${ENV.isProduction ? "" : `. The link would be ${link}`}`);
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${ENV.resendApiKey}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(10_000),
      // whoever answers it instead of pressing reaches me
      body: JSON.stringify({ from: ENV.emailFrom, to: [to], reply_to: BOOKING_EMAIL, ...yesMail(link) }),
    });
    if (res.ok) return true;
    // the name of what was wrong: the sentence that comes with it can repeat the address
    const { name } = (await res.json().catch(() => ({}))) as { name?: unknown };
    console.warn("[Letters] Resend refused an email:", res.status, name);
  } catch (e) {
    console.warn("[Letters] could not reach Resend:", (e as Error).name);
  }
  return false;
}

/* ---------------- nobody's mailbox gets filled ---------------- */

/** between two emails to one mailbox: long enough for the first to arrive, short enough for somebody who deleted it */
const APART = 15 * MINUTE;
/** and at most so many while the links in them are good */
const PER_MAILBOX = 3;
/** a day's emails to everybody. The mail service takes a set number a day, and the links that open the inbox and a Space of Love go out through it too. */
export const LETTER_MAILS_A_DAY = 40;

/** One mailbox, however it is spelled: capitals and a "+word" change nothing, Gmail ignores dots, and Proton ignores dots, hyphens and underscores and answers to four names. */
export function mailboxOf(email: string): string {
  const [, name, host] = email.toLowerCase().match(/^(.*)@(.*)$/) ?? ["", email, ""];
  const bare = name.replace(/(.)\+.*$/, "$1");
  if (/^(?:gmail|googlemail)\.com$/.test(host)) return `${bare.replace(/\./g, "")}@gmail.com`;
  if (/^(?:proton\.me|pm\.me|protonmail\.(?:com|ch))$/.test(host)) return `${bare.replace(/[._-]/g, "")}@proton.me`;
  return `${bare}@${host}`;
}

/** what went out while its link is good. The mailbox is a fingerprint: no address is kept, not even here. */
interface Asked {
  box: string;
  at: number;
  /** whether the mail service took it */
  went: Promise<boolean>;
  /** how long it took to say so */
  took: number;
}
let asked: Asked[] = [];

/**
 * Mail this address a link to say yes with. True when there is an email to look for: this one, or one that went to the same
 * mailbox a little earlier, whose link is still good. False when nothing could be sent.
 */
export async function askForYes(email: string, origin: string): Promise<boolean> {
  const now = Date.now();
  asked = asked.filter((a) => now - a.at < LINK_DAYS * DAY);
  const box = createHash("sha256").update(`${mailboxOf(email)}|${signingSecret()}`).digest("base64");
  const before = asked.filter((a) => a.box === box);
  const last = before.at(-1);
  if (last && (now - last.at < APART || before.length >= PER_MAILBOX)) {
    // the same answer, and no sooner than the first time: a stranger with a stopwatch can't tell that somebody asked before
    await new Promise((done) => setTimeout(done, last.took));
    return last.went;
  }
  if (asked.filter((a) => now - a.at < DAY).length >= LETTER_MAILS_A_DAY) {
    console.warn("[Letters] a day's emails have gone out: the next ones wait for tomorrow");
    return false;
  }
  const from = performance.now();
  const mine: Asked = { box, at: now, took: 0, went: makeYesKey(email).then((key) => post(email, `${origin}/letters#yes=${key}`)) };
  asked.push(mine);
  const went = await mine.went;
  mine.took = performance.now() - from;
  // one that never left doesn't count: they may try again at once
  if (!went) asked = asked.filter((a) => a !== mine);
  return went;
}
