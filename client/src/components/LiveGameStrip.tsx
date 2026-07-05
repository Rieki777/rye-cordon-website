/*
 * Live proof that the Game is running right now. Pulls the current season and
 * active land projects from regencivics.earth (server-cached, fail-silent).
 * Renders nothing while loading or if the feed is unavailable, so the page
 * never shows a broken or empty state.
 */

import { motion } from "framer-motion";
import { Radio, ArrowUpRight } from "lucide-react";
import GlassCard from "@/components/GlassCard";
import { trpc } from "@/lib/trpc";

export default function LiveGameStrip() {
  const { data } = trpc.game.liveStatus.useQuery(undefined, {
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  if (!data || (!data.season && data.projectCount === 0)) return null;

  return (
    <section className="py-10 md:py-14">
      <div className="container max-w-4xl">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
        >
          <GlassCard variant="light" className="px-6 py-6 md:px-10 md:py-7">
            <div className="flex flex-col md:flex-row md:items-center gap-5">
              <div className="flex items-center gap-2 shrink-0">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="live-ping absolute inline-flex h-full w-full rounded-full bg-gold-warm opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-gold-warm" />
                </span>
                <span className="text-gold-warm text-xs font-semibold uppercase tracking-[0.18em]">
                  Live right now
                </span>
              </div>

              <div className="flex-1">
                <p className="text-foreground/85 leading-relaxed">
                  ReGen Civics is playing{" "}
                  {data.season && (
                    <span className="text-emerald-deep font-semibold">
                      {data.season.name}
                    </span>
                  )}
                  {data.season && data.projectCount > 0 ? " with " : ""}
                  {data.projectCount > 0 && (
                    <span className="text-emerald-deep font-semibold">
                      {data.projectCount} land project
                      {data.projectCount === 1 ? "" : "s"}
                    </span>
                  )}
                  {data.projectCount > 0 ? " in play." : "."}
                </p>
                {data.projects.length > 0 && (
                  <p className="text-foreground/60 text-sm mt-1">
                    {data.projects.map((p) => p.name).join(" · ")}
                  </p>
                )}
              </div>

              <a
                href="https://regencivics.earth"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-emerald-deep hover:text-gold-warm transition-colors text-sm font-medium shrink-0"
              >
                Enter the Game
                <ArrowUpRight className="w-4 h-4" />
              </a>
            </div>
          </GlassCard>
        </motion.div>
      </div>
    </section>
  );
}
