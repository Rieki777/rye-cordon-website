/*
 * The two kinds of email the wedding rite sends, both plain text through
 * Resend (the way server/_core/notification.ts does it): a sign-in link for a
 * partner, and a report note for Rye. The report never carries any wedding
 * content, only the wedding id, the role, the reason and a switch link.
 */

import type { Request } from "express";
import { ENV } from "../_core/env";

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Sends a mail. Resolves true when it was handed to the mail service. */
export type Mailer = (mail: Mail) => Promise<boolean>;

export const resendMailer: Mailer = async (mail) => {
  if (!ENV.resendApiKey) {
    // Never print a link in production: it is a key to a private wedding.
    console.log(`[Wedding] mail is off (no RESEND_API_KEY): "${mail.subject}"`);
    if (!ENV.isProduction) console.log(mail.text);
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${ENV.resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: ENV.emailFrom, to: [mail.to], subject: mail.subject, text: mail.text }),
    });
    if (!res.ok) {
      console.warn(`[Wedding] Resend rejected an email (${res.status})`);
      return false;
    }
    return true;
  } catch {
    console.warn("[Wedding] could not reach Resend");
    return false;
  }
};

/** https://multiplayer.earth in production, the request's own origin otherwise */
export function originOf(req: Request): string {
  if (ENV.isProduction) return "https://multiplayer.earth";
  return `${req.protocol}://${req.get("host") ?? "localhost"}`;
}

/**
 * Words someone else typed, made safe to stand in a mail to Rye or to a
 * partner: no links of any kind (with or without a scheme, and bare domains),
 * no control or invisible characters, a few lines at most, each one marked as
 * a quote. A reporter can then never forge a line of the mail itself, such as
 * a take-down link.
 */
const BARE_DOMAIN = new RegExp(String.raw`(?<![\p{L}\p{N}@-])(?:[\p{L}\p{N}-]+\.)+[a-z]{2,}(?:[/:?#]\S*)?(?![\p{L}\p{N}])`, "giu");

export function quoted(text: string, maxLines = 12): string {
  const lines = text
    .replace(/[\u2028\u2029]/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, " ")
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S*/gi, "[link removed]")
    .replace(/\bwww\.\S*/gi, "[link removed]")
    .replace(BARE_DOMAIN, "[link removed]")
    .split(/\r?\n|\r/)
    .map((l) => l.replace(/ +/g, " ").trim())
    .filter(Boolean)
    .slice(0, maxLines);
  return (lines.length ? lines : ["(nothing)"]).map((l) => `> ${l}`).join("\n");
}

/** One mail, whatever the number of designs this address holds: a link for each. */
export function magicMail(to: string, origin: string, links: { title: string; token: string }[]): Mail {
  const one = links.length === 1;
  const text: string[] = [
    one ? "Here is your way back in. It works once, for the next 30 minutes." : "Here are your ways back in, one for each design. Each works once, for the next 30 minutes.",
  ];
  for (const l of links) {
    text.push("");
    if (!one) text.push(quoted(l.title, 1));
    text.push(`${origin}/w#m.${l.token}`);
  }
  text.push("", "If you did not ask for this, you can leave it be. Nothing changes.");
  return { to, subject: one ? "Your link back to your wedding" : "Your links back to your designs", text: text.join("\n") };
}

export function reportMail(opts: { wid: string; role: string; reason: string; offLink: string; onLink: string }): Mail {
  return {
    to: ENV.ownerEmail,
    subject: "A wedding page was reported",
    text: [
      `Wedding: ${opts.wid}`,
      `Reported from the ${opts.role} view`,
      "The reason, as the reporter typed it (links taken out):",
      quoted(opts.reason),
      "",
      "The only real links in this email are the two below.",
      `Switch it off: ${opts.offLink}`,
      `Switch it back on: ${opts.onLink}`,
      "",
      "No wedding content is in this email, by design.",
    ].join("\n"),
  };
}
