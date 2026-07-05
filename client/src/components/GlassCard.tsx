/*
 * GlassCard: Glassmorphic card with backdrop blur for use over
 * parallax backgrounds. Warm, translucent, readable.
 * Supports light and dark themes.
 */

import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface GlassCardProps {
  children: ReactNode;
  className?: string;
  /** Variant controls opacity and blur levels */
  variant?: "light" | "medium" | "heavy" | "dark";
}

const variants = {
  light: "bg-white/60 dark:bg-white/10 backdrop-blur-md border-white/30 dark:border-white/10",
  medium: "bg-white/75 dark:bg-white/12 backdrop-blur-lg border-white/40 dark:border-white/15",
  heavy: "bg-white/85 dark:bg-white/15 backdrop-blur-xl border-white/50 dark:border-white/20",
  dark: "bg-emerald-deep/70 dark:bg-emerald-deep/80 backdrop-blur-lg border-white/10 text-cream",
};

export default function GlassCard({
  children,
  className,
  variant = "medium",
}: GlassCardProps) {
  return (
    <div
      className={cn(
        "rounded-2xl border shadow-lg",
        variants[variant],
        className
      )}
    >
      {children}
    </div>
  );
}
