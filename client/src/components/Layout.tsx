/*
 * Layout: Glassmorphic nav (transparent on hero, frosted on scroll) + footer.
 * Works with parallax pages. Rye's voice. No em-dashes.
 */

import { useState, useEffect, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Menu, X, Leaf, ArrowUp, Mail, CheckCircle } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { trpc } from "@/lib/trpc";
import { games } from "@/components/games/gamesData";
import { isAppRoute, isNightRoute, metaFor } from "@shared/pageMeta";
import BrandMark from "./BrandMark";

interface LayoutProps {
  children: ReactNode;
}

const navLinks = [
  { href: "/", label: "Home" },
  { href: "/games", label: "Games" },
  { href: "/space", label: "Space of Love" },
  { href: "/journey", label: "Story" },
  { href: "/reel", label: "📽️ & 📜" },
  { href: "/book", label: "The Book" },
  { href: "/speaking", label: "Speaking" },
];

const footerLinks = [
  ...navLinks.slice(0, 6),
  { href: "/blog", label: "Writings" },
  { href: "/resources", label: "Toolkit" },
  ...navLinks.slice(6),
  { href: "/work-with-me", label: "Work with me" },
  { href: "/roles", label: "Explore open roles" },
  { href: "/sources", label: "Sources" },
];



function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [subscribed, setSubscribed] = useState(false);
  const subscribe = trpc.newsletter.subscribe.useMutation({
    onSuccess: () => setSubscribed(true),
  });

  if (subscribed) {
    return (
      <div className="flex items-center gap-2 text-gold-warm text-sm">
        <CheckCircle className="w-4 h-4" />
        <span>You're in. Watch for something worth reading.</span>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (email.trim()) subscribe.mutate({ email: email.trim() });
      }}
      className="flex gap-2"
    >
      <div className="relative flex-1">
        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-cream/40" />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Your email"
          required
          className="w-full pl-9 pr-3 py-2.5 bg-cream/10 border border-cream/20 rounded-lg text-cream text-base md:text-sm placeholder:text-cream/40 focus:outline-none focus:border-gold-warm/50 focus:ring-1 focus:ring-gold-warm/30 transition-all"
        />
      </div>
      <button
        type="submit"
        disabled={subscribe.isPending}
        className="px-4 py-2.5 bg-gold-warm hover:bg-gold-warm/90 text-[#1d1406] text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
      >
        {subscribe.isPending ? "..." : "Join"}
      </button>
    </form>
  );
}

/* the reel's label is two emoji: give screen readers words */
function NavLabel({ href, label }: { href: string; label: string }) {
  if (href !== "/reel") return <>{label}</>;
  return (
    <>
      <span aria-hidden="true">{label} </span>
      Videos and writings
    </>
  );
}

/**
 * Each page gets a fresh <main> so its entrance plays. A wedding is one page
 * with many stages: moving between its stages must not start it over.
 */
function pageKey(location: string): string {
  const wedding = location.match(/^\/w\/[^/]+/);
  if (wedding && wedding[0] !== "/w/new") return wedding[0];
  if (location.startsWith("/games/wedding/sample")) return "/games/wedding/sample";
  return location;
}

export default function Layout({ children }: LayoutProps) {
  const [location] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const night = isNightRoute(location);

  useEffect(() => {
    document.documentElement.classList.toggle("mpe-night", night);
  }, [night]);

  // Blog posts and book editions set their own titles (BlogPost, BookReader); everything else follows the shared table.
  useEffect(() => {
    if (/^\/(blog|book)\/./.test(location)) return;
    if (location === "/404") {
      document.title = metaFor("/__not-found__").title;
      return;
    }
    document.title = metaFor(location).title;
  }, [location]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMobileOpen(false);
      document.querySelector<HTMLElement>("header button[aria-expanded]")?.focus();
    };
    // tabbing out of the open menu closes it, so focus never hides behind it
    const onFocus = (e: FocusEvent) => {
      const t = e.target as Node;
      if (!document.querySelector("header")?.contains(t)) setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocus);
    };
  }, [mobileOpen]);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 60);
      setShowTop(window.scrollY > 600);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    // "instant" so html { scroll-behavior: smooth } can't animate (or get
    // cancelled) on a route change. Deep links like /#amora land on their
    // section once the page has rendered.
    const hash = window.location.hash.slice(1);
    if (hash) {
      let tries = 0;
      const seek = () => {
        const el = document.getElementById(hash);
        if (el) el.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "start" });
        else if (tries++ < 20) window.setTimeout(seek, 50);
      };
      window.setTimeout(seek, 0);
    } else {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    }
  }, [location]);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Skip to content for accessibility */}
      <a href="#main-content" className="skip-to-content">Skip to content</a>

      {/* Navigation */}
      <header
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ${
          night
            ? scrolled
              ? "bg-[#f8f2e3]/95 backdrop-blur border-b-[1.5px] border-[#24261d]"
              : "bg-[#f8f2e3]/70 backdrop-blur-sm"
            : scrolled
              ? "bg-white/70 dark:bg-background/80 backdrop-blur-xl shadow-sm border-b border-gold-warm/15 dark:border-gold-warm/10"
              : "bg-white/20 dark:bg-transparent backdrop-blur-sm"
        }`}
      >
        <nav className="container flex items-center justify-between h-16 md:h-20">
          <Link href="/" className="flex items-center gap-2 group min-w-0" aria-label="multiplayer.earth, home">
            <BrandMark />
          </Link>

          {/* Desktop nav */}
          <div className={`hidden xl:flex items-center ${night ? "gap-5 2xl:gap-6" : "gap-7 2xl:gap-8"}`}>
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`${night ? "font-['IBM_Plex_Mono'] uppercase tracking-[0.1em] text-[0.72rem]" : "text-sm"} font-medium transition-colors duration-300 relative group ${
                  night
                    ? location === link.href
                      ? "text-[#24261d]"
                      : "text-[#24261d]/70 hover:text-[#7a5230]"
                    : location === link.href
                      ? "text-emerald-deep"
                      : "text-foreground/70 hover:text-emerald-deep"
                }`}
              >
                {link.href === "/reel" ? (
                  <>
                    <span aria-hidden="true">{link.label}</span>
                    <span className="sr-only">Reel: videos and writings</span>
                  </>
                ) : night && link.href === "/" ? (
                  "The trail"
                ) : (
                  link.label
                )}
                <span
                  className={`absolute -bottom-1 left-0 h-0.5 ${night ? "bg-[#7a5230]" : "bg-gold-warm"} transition-all duration-300 ${
                    location === link.href ? "w-full" : "w-0 group-hover:w-full"
                  }`}
                />
              </Link>
            ))}
            <span className="flex items-center gap-2.5 pl-1">
              <Link href="/work-with-me" className="nav-btn nav-btn-ghost" aria-current={location === "/work-with-me" ? "page" : undefined}>
                Work with me
              </Link>
              <Link href="/roles" className="nav-btn nav-btn-solid" aria-current={location === "/roles" ? "page" : undefined}>
                Explore open roles
              </Link>
            </span>
          </div>

          {/* Mobile: Work With Me CTA + hamburger */}
          {/* with very large text the button gives way first, so the menu always stays on screen */}
          <div className="xl:hidden flex items-center gap-2 min-w-0 pl-2">
            <Link href="/roles" className="nav-btn nav-btn-solid hidden min-[375px]:inline-flex min-w-0 overflow-hidden">
              Open roles
            </Link>
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className={`p-3 -mr-1 min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center ${night ? "text-[#24261d]" : "text-emerald-deep"}`}
              aria-label="Toggle menu"
              aria-expanded={mobileOpen}
              aria-controls="mobile-menu"
            >
              {mobileOpen ? (
                <X className="w-6 h-6" />
              ) : (
                <Menu className="w-6 h-6" />
              )}
            </button>
          </div>
        </nav>

        {/* Mobile menu */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              id="mobile-menu"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className={`xl:hidden backdrop-blur-xl border-b overflow-y-auto max-h-[calc(100dvh-64px)] ${night ? "bg-[#f8f2e3]/97 border-[#24261d]" : "bg-background/95 border-gold-warm/20"}`}
            >
              <div className="container py-4 flex flex-col gap-1">
                {navLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMobileOpen(false)}
                    className={`py-3 px-4 rounded-lg text-base font-medium transition-colors ${
                      night
                        ? location === link.href
                          ? "bg-[#24261d]/10 text-[#24261d]"
                          : "text-[#24261d]/75 hover:bg-[#24261d]/5 hover:text-[#24261d]"
                        : location === link.href
                          ? "bg-sage-light text-emerald-deep"
                          : "text-foreground/70 hover:bg-sage-light/50 hover:text-emerald-deep"
                    }`}
                  >
                    <NavLabel href={link.href} label={link.label} />
                  </Link>
                ))}
                <div className="flex flex-wrap gap-2.5 pt-3 px-1">
                  <Link href="/work-with-me" onClick={() => setMobileOpen(false)} className="nav-btn nav-btn-ghost">
                    Work with me
                  </Link>
                  <Link href="/contact" onClick={() => setMobileOpen(false)} className="nav-btn nav-btn-solid">
                    Write to me
                  </Link>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Main content */}
      <main id="main-content" className="flex-1 page-enter" key={pageKey(location)}>{children}</main>

      {/* the underground: on painted pages, open soil above the footer for growing mycelium */}
      <div className="lg-underground" aria-hidden="true">
        <p className="lg-soil-hint">
          <i />
          tap the soil twice to grow mycelium
        </p>
      </div>

      {/* Footer */}
      <footer className={`text-cream/90 relative z-10 ${night ? "bg-[#24261d] border-t-[1.5px] border-[#24261d]" : "bg-emerald-deep"}`}>
        {/* the bottom padding keeps the last line clear of the field guide chip and the back-to-top button */}
        <div className="container pt-12 pb-24 md:pt-16 md:pb-24">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-12">
            {/* Brand */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <Leaf className="w-5 h-5 text-gold-warm" />
                <span
                  className="text-xl text-cream"
                  style={{ fontFamily: "'DM Serif Display', serif" }}
                >
                  multiplayer.earth
                </span>
              </div>
              <p className="text-cream/70 text-sm leading-relaxed mb-4">
                Earth is a multiplayer game. I design infinite games, grounded in
                real economics, governance and finance, for civilizations built
                on love, truth and freedom.
              </p>
              <div className="flex gap-4">
                <a
                  href="https://www.linkedin.com/in/rieki-cordon777/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cream/60 hover:text-gold-warm transition-colors text-sm"
                >
                  LinkedIn
                </a>
                <a
                  href="https://www.youtube.com/@SEEDSRegenerativeEconomies"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cream/60 hover:text-gold-warm transition-colors text-sm"
                >
                  YouTube
                </a>
                <a
                  href="mailto:rieki@pm.me"
                  className="text-cream/60 hover:text-gold-warm transition-colors text-sm"
                >
                  Email
                </a>
              </div>
            </div>

            {/* Quick Links */}
            <div>
              <h2
                className="text-[#dcaa5c] text-sm font-semibold uppercase tracking-wider mb-4"
                style={{ fontFamily: "'DM Sans', sans-serif" }}
              >
                Explore
              </h2>
              <div className="flex flex-col gap-2">
                {footerLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="inline-block py-2 text-cream/70 hover:text-cream transition-colors text-sm"
                  >
                    <NavLabel href={link.href} label={link.label} />
                  </Link>
                ))}
              </div>
            </div>

            {/* Newsletter */}
            <div>
              <h2
                className="text-[#dcaa5c] text-sm font-semibold uppercase tracking-wider mb-4"
                style={{ fontFamily: "'DM Sans', sans-serif" }}
              >
                Field Notes
              </h2>
              <p className="text-cream/70 text-sm leading-relaxed mb-3">
                Infrequent letters on game design for Earth: village economies, governance that works, health sovereignty. Only when I have something worth your time.
              </p>
              <NewsletterForm />
              <div className="flex flex-col gap-2 mt-6">
                <h2
                  className="text-[#dcaa5c] text-sm font-semibold uppercase tracking-wider mb-2"
                  style={{ fontFamily: "'DM Sans', sans-serif" }}
                >
                  Games in Play
                </h2>
                {games.map((g) => (
                  <a
                    key={g.id}
                    href={g.links[0].href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block py-2 text-cream/70 hover:text-cream transition-colors text-sm"
                  >
                    {g.name}
                  </a>
                ))}
                <Link href="/roles" className="text-cream hover:text-[#e8b04a] transition-colors text-sm font-semibold">
                  Explore open roles across the games
                </Link>
                <Link
                  href="/contact"
                  className="inline-block py-2 text-cream/70 hover:text-cream transition-colors text-sm"
                >
                  Start a conversation
                </Link>
              </div>
            </div>
          </div>

          <div className="sunbeam-line mt-10 mb-6 opacity-30" />

          {/* About This Site */}
          <div className="mb-8 text-center max-w-2xl mx-auto">
            <h2
              className="text-[#dcaa5c] text-sm font-semibold uppercase tracking-wider mb-3"
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              About This Site
            </h2>
            <p className="text-cream/75 text-sm leading-relaxed mb-4">
              This is the home of Rye (Rieki) Cordon: game designer for real life, builder of
              regenerative village games, holistic health coach, and father. The games in play,
              writings, and invitations from more than a decade of building games that serve life.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <Link href="/contact" className="text-[#dcaa5c] hover:text-cream transition-colors text-sm font-medium">
                Get in Touch
              </Link>
              <span className="text-cream/30">|</span>
              <Link href="/work-with-me" className="text-[#dcaa5c] hover:text-cream transition-colors text-sm font-medium">
                Work With Me
              </Link>
              <span className="text-cream/30">|</span>
              <Link href="/speaking" className="text-[#dcaa5c] hover:text-cream transition-colors text-sm font-medium">
                Book a Talk
              </Link>
            </div>
          </div>

          <div className="sunbeam-line mb-6 opacity-20" />

          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <p className="text-cream/65 text-sm">
              &copy; {new Date().getFullYear()} Rye (Rieki) Cordon. Crafted with
              love for the Regenerative Renaissance.
            </p>
            <p
              className="text-cream/60 text-sm italic"
              style={{ fontFamily: "'Cormorant Garamond', serif" }}
            >
              "Lead with Heart. Manage with Mind. Know with Gut."
            </p>
          </div>
        </div>
      </footer>

      {/* Back to top, but not in the app, where it would cover a phone's item sheet and tab bar */}
      <AnimatePresence>
        {showTop && !isAppRoute(location) && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 20 }}
            whileHover={{ scale: 1.1, boxShadow: "0 0 20px 4px rgba(180,160,80,0.3)" }}
            whileTap={{ scale: 0.9 }}
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className={`fixed bottom-6 right-6 z-40 w-12 h-12 rounded-full shadow-lg transition-colors flex items-center justify-center ${
              night ? "bg-[#24261d] text-[#f8f2e3] border-[1.5px] border-[#e2b457] shadow-[0_0_0_3px_rgba(248,242,227,0.25)] hover:bg-[#7a5230]" : "bg-emerald-deep/80 backdrop-blur-sm text-cream hover:bg-emerald-deep"
            }`}
            aria-label="Back to top"
          >
            <ArrowUp className="w-5 h-5" />
          </motion.button>
        )}
      </AnimatePresence>


    </div>
  );
}
