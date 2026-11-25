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

export function magicMail(to: string, origin: string, token: string): Mail {
  return {
    to,
    subject: "Your link back to your wedding",
    text: [
      "Here is your way back in. It works once, for the next 30 minutes.",
      "",
      `${origin}/w#m.${token}`,
      "",
      "If you did not ask for this, you can leave it be. Nothing changes.",
    ].join("\n"),
  };
}

export function reportMail(opts: { wid: string; role: string; reason: string; offLink: string; onLink: string }): Mail {
  return {
    to: ENV.ownerEmail,
    subject: "A wedding page was reported",
    text: [
      `Wedding: ${opts.wid}`,
      `Reported from the ${opts.role} view`,
      `Reason: ${opts.reason}`,
      "",
      `Switch it off: ${opts.offLink}`,
      `Switch it back on: ${opts.onLink}`,
      "",
      "No wedding content is in this email, by design.",
    ].join("\n"),
  };
}
