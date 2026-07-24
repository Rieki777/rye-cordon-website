import { COOKIE_NAME } from "@shared/const";
import { TRPCError } from "@trpc/server";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { z } from "zod";
import { createContactSubmission, subscribeNewsletter } from "./db";
import { notifyOwner } from "./_core/notification";
import { getLiveStatus } from "./regencivics";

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

  contact: router({
    submit: publicProcedure
      .input(
        z.object({
          name: z.string().min(1, "Name is required").max(255),
          email: z.string().email("Valid email is required").max(320),
          inquiryType: z.enum([
            "village-consulting",
            "one-on-one-coaching",
            "speaking",
            "other",
          ]),
          website: z.string().max(500).optional(),
          budget: z.string().max(100).optional(),
          message: z.string().min(10, "Please share more about your inquiry").max(5000),
          goals: z.string().max(3000).optional(),
        })
      )
      .mutation(async ({ input }) => {
        const typeLabels: Record<string, string> = {
          "village-consulting": "Village Consulting ($20K+ / 3 month minimum)",
          "one-on-one-coaching": "1-on-1 Coaching ($15K / 1 year minimum)",
          "speaking": "Speaking / Educational",
          "other": "Other Inquiry",
        };

        const notificationContent = [
          `Name: ${input.name}`,
          `Email: ${input.email}`,
          `Type: ${typeLabels[input.inquiryType] || input.inquiryType}`,
          input.website ? `Website: ${input.website}` : null,
          input.budget ? `Budget: ${input.budget}` : null,
          `\nMessage:\n${input.message}`,
          input.goals ? `\nGoals:\n${input.goals}` : null,
        ]
          .filter(Boolean)
          .join("\n");

        // The inquiry must reach Rye. Email is the guaranteed channel; the
        // database is a best-effort record. Neither failure leaks to the
        // visitor, and we only error if BOTH the email and the store fail.
        const [emailed, stored] = await Promise.all([
          notifyOwner({
            title: `New Inquiry: ${typeLabels[input.inquiryType] || input.inquiryType} from ${input.name}`,
            content: notificationContent,
          }).catch((e) => {
            console.error("[Contact] Email notification failed:", e);
            return false;
          }),
          createContactSubmission({
            name: input.name,
            email: input.email,
            inquiryType: input.inquiryType,
            website: input.website ?? null,
            budget: input.budget ?? null,
            message: input.message,
            goals: input.goals ?? null,
          })
            .then(() => true)
            .catch((e) => {
              console.error("[Contact] Database store failed:", e);
              return false;
            }),
        ]);

        if (!emailed && !stored) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message:
              "Something went wrong sending your inquiry. Please email rieki@pm.me directly and I'll get right back to you.",
          });
        }

        return { success: true } as const;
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
      .mutation(async ({ input }) => {
        await subscribeNewsletter(input.email, input.name);
        return { success: true } as const;
      }),
  }),
});

export type AppRouter = typeof appRouter;
