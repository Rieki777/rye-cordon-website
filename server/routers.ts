import { COOKIE_NAME } from "@shared/const";
import { TRPCError } from "@trpc/server";
import type { TrpcContext } from "./_core/context";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { z } from "zod";
import { joinTheList, listIsThere, onTheList } from "./letterList";
import { askForYes, readYesKey } from "./letters";
import { getLiveStatus } from "./regencivics";
import { originOf } from "./wedding/mail";

/*
 * Fix-S (QA2-05): the contact form's door (contact.submit) is gone. No page
 * called it any more (/contact is the voice quest, which has its own limits),
 * and it mailed Rye on every call with no limit. The form for the letters is
 * limited per connection, the way the voice quest is: a visitor's own header is
 * never believed, only the address the one trusted proxy saw. (How often one
 * mailbox may be written to is letters.ts's.)
 */
export const NEWSLETTER_PER_HOUR = 5;
export const NEWSLETTER_PER_DAY = 10;
const HOUR = 60 * 60 * 1000;
const newsletterHits = new Map<string, number[]>();
export function newsletterLimited(ip: string, now = Date.now()): boolean {
  const today = (newsletterHits.get(ip) ?? []).filter((t) => now - t < 24 * HOUR);
  const over = today.length >= NEWSLETTER_PER_DAY || today.filter((t) => now - t < HOUR).length >= NEWSLETTER_PER_HOUR;
  if (!over) today.push(now);
  newsletterHits.set(ip, today);
  if (newsletterHits.size > 10_000) for (const [k, v] of Array.from(newsletterHits)) if (!v.some((t) => now - t < 24 * HOUR)) newsletterHits.delete(k);
  return over;
}

/** One email with a link to this address, or an error the page can put into words. The list isn't asked about the address, so no answer tells a stranger who is on it. */
async function mailTheLink(email: string, { req }: TrpcContext) {
  if (newsletterLimited(req.ip || req.socket?.remoteAddress || "?")) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "That is a lot of sign ups from here. Please try again later." });
  }
  // (only asked whether it's there: an email that leads to no list would break its promise two presses later)
  if (!(await listIsThere()) || !(await askForYes(email, originOf(req)))) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The email did not go out." });
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  game: router({
    // Live signal from regencivics.earth. Fail-silent: returns null when the
    // other service is unreachable, and the client hides the strip.
    liveStatus: publicProcedure.query(() => getLiveStatus()),
  }),

  newsletter: router({
    // The form: one email with a link, and nothing is kept.
    subscribe: publicProcedure.input(z.object({ email: z.string().email("Valid email is required").max(320) })).mutation(async ({ input, ctx }) => {
      await mailTheLink(input.email, ctx);
      return { success: true } as const;
    }),

    // The page that link opens, once its button is pressed: the only way onto the list. It may be pressed as often as you like.
    confirm: publicProcedure.input(z.object({ key: z.string().max(2000) })).mutation(async ({ input, ctx }) => {
      const yes = await readYesKey(input.key);
      if (!yes) return { is: "damaged" } as const;
      // somebody found the email weeks later. Whoever joined back then hears so, and for anybody else a fresh link goes to the same mailbox
      if (yes.old) {
        if (await onTheList(yes.email).catch(() => false)) return { is: "already" } as const;
        await mailTheLink(yes.email, ctx);
        return { is: "old" } as const;
      }
      try {
        return { is: (await joinTheList(yes.email)) ? "already" : "joined" } as const;
      } catch (e) {
        // its code alone: the error itself repeats the address
        const { cause, code, name } = e as { cause?: { code?: string }; code?: string; name?: string };
        console.error("[Letters] a yes was not kept:", cause?.code ?? code ?? name);
        throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "The list could not be reached." });
      }
    }),
  }),
});

export type AppRouter = typeof appRouter;
