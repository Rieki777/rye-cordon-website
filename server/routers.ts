import { COOKIE_NAME } from "@shared/const";
import { TRPCError } from "@trpc/server";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { z } from "zod";
import { subscribeNewsletter } from "./db";
import { getLiveStatus } from "./regencivics";

/*
 * Fix-S (QA2-05): the contact form's door (contact.submit) is gone. No page
 * called it any more (/contact is the voice quest, which has its own limits),
 * and it mailed Rye on every call with no limit. The newsletter is limited per
 * address, the way the voice quest is: a visitor's own header is never
 * believed, only the address the one trusted proxy saw.
 */
export const NEWSLETTER_PER_HOUR = 5;
const newsletterHits = new Map<string, number[]>();
export function newsletterLimited(ip: string, now = Date.now()): boolean {
  const recent = (newsletterHits.get(ip) ?? []).filter((t) => now - t < 60 * 60 * 1000);
  recent.push(now);
  newsletterHits.set(ip, recent);
  if (newsletterHits.size > 10_000) for (const [k, v] of Array.from(newsletterHits)) if (!v.some((t) => now - t < 60 * 60 * 1000)) newsletterHits.delete(k);
  return recent.length > NEWSLETTER_PER_HOUR;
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
    subscribe: publicProcedure
      .input(
        z.object({
          email: z.string().email("Valid email is required").max(320),
          name: z.string().max(255).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (newsletterLimited(ctx.req.ip || ctx.req.socket?.remoteAddress || "?")) {
          throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "That is a lot of sign ups from here in one hour. Please try again later." });
        }
        await subscribeNewsletter(input.email, input.name);
        return { success: true } as const;
      }),
  }),
});

export type AppRouter = typeof appRouter;
