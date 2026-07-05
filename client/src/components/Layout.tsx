/*
 * Layout: Glassmorphic nav (transparent on hero, frosted on scroll) + footer.
 * Works with parallax pages. Rye's voice. No em-dashes.
 */

import { useState, useEffect, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Menu, X, Leaf, ArrowUp, Mail, CheckCircle, Sun, Moon } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import { motion, AnimatePresence } from "framer-motion";
import { trpc } from "@/lib/trpc";
import FloatingParticles from "@/components/FloatingParticles";

interface LayoutProps {
  children: ReactNode;
}

const navLinks = [
  { href: "/", label: "Home" },
  { href: "/journey", label: "My Journey" },
  { href: "/blog", label: "Writings" },
  { href: "/resources", label: "Resources" },
  { href: "/speaking", label: "Speaking" },
  { href: "/work-with-me", label: "Work With Me" },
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
          className="w-full pl-9 pr-3 py-2.5 bg-cream/10 border border-cream/20 rounded-lg text-cream text-sm placeholder:text-cream/40 focus:outline-none focus:border-gold-warm/50 focus:ring-1 focus:ring-gold-warm/30 transition-all"
        />
      </div>
      <button
        type="submit"
        disabled={subscribe.isPending}
        className="px-4 py-2.5 bg-gold-warm hover:bg-gold-warm/90 text-cream text-sm font-medium rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
      >
        {subscribe.isPending ? "..." : "Join"}
      </button>
    </form>
  );
}

export default function Layout({ children }: LayoutProps) {
  const [location] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const [showTop, setShowTop] = useState(false);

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
    window.scrollTo(0, 0);
  }, [location]);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Skip to content for accessibility */}
      <a href="#main-content" className="skip-to-content">Skip to content</a>

      {/* Floating particles for depth */}
      <FloatingParticles count={10} />
      {/* Navigation */}
      <header
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ${
          scrolled
            ? "bg-white/70 dark:bg-background/80 backdrop-blur-xl shadow-sm border-b border-gold-warm/15 dark:border-gold-warm/10"
            : "bg-white/20 dark:bg-transparent backdrop-blur-sm"
        }`}
      >
        <nav className="container flex items-center justify-between h-16 md:h-20">
          <Link href="/" className="flex items-center gap-2 group leaf-spin">
            <Leaf
              className={`w-6 h-6 transition-colors duration-300 ${
                scrolled ? "text-emerald-deep" : "text-emerald-deep"
              } group-hover:text-gold-warm`}
            />
            <span
              className={`font-display text-xl md:text-2xl transition-colors duration-300 ${
                scrolled ? "text-emerald-deep" : "text-emerald-deep"
              }`}
              style={{ fontFamily: "'DM Serif Display', serif" }}
            >
              Rye Cordon
            </span>
          </Link>

          {/* Desktop nav */}
          <div className="hidden md:flex items-center gap-8">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`text-sm font-medium transition-colors duration-300 relative group ${
                  location === link.href
                    ? "text-emerald-deep"
                    : "text-foreground/70 hover:text-emerald-deep"
                }`}
              >
                {link.label}
                <span
                  className={`absolute -bottom-1 left-0 h-0.5 bg-gold-warm transition-all duration-300 ${
                    location === link.href ? "w-full" : "w-0 group-hover:w-full"
                  }`}
                />
              </Link>
            ))}
            {/* Dark mode toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-foreground/60 hover:text-emerald-deep hover:bg-emerald-deep/5 transition-all duration-300"
              aria-label="Toggle dark mode"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>

          {/* Mobile: Work With Me CTA + hamburger */}
          <div className="md:hidden flex items-center gap-2">
            <Link href="/work-with-me">
              <button className="header-cta-glow text-cream text-xs font-semibold px-3 py-1.5 rounded-full whitespace-nowrap transition-all">
                Work With Me
              </button>
            </Link>
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="p-2 text-emerald-deep"
              aria-label="Toggle menu"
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
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="md:hidden bg-background/95 backdrop-blur-xl border-b border-gold-warm/20 overflow-hidden"
            >
              <div className="container py-4 flex flex-col gap-1">
                {navLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`py-3 px-4 rounded-lg text-base font-medium transition-colors ${
                      location === link.href
                        ? "bg-sage-light text-emerald-deep"
                        : "text-foreground/70 hover:bg-sage-light/50 hover:text-emerald-deep"
                    }`}
                  >
                    {link.label}
                  </Link>
                ))}
                {/* Dark mode toggle in mobile menu */}
                <button
                  onClick={toggleTheme}
                  className="py-3 px-4 rounded-lg text-base font-medium text-foreground/70 hover:bg-sage-light/50 hover:text-emerald-deep transition-colors flex items-center gap-3"
                >
                  {theme === 'light' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                  {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Main content */}
      <main id="main-content" className="flex-1 page-enter" key={location}>{children}</main>

      {/* Footer */}
      <footer className="bg-emerald-deep text-cream/90 relative z-10">
        <div className="container py-12 md:py-16">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-12">
            {/* Brand */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <Leaf className="w-5 h-5 text-gold-warm" />
                <span
                  className="text-xl text-cream"
                  style={{ fontFamily: "'DM Serif Display', serif" }}
                >
                  Rye Cordon
                </span>
              </div>
              <p className="text-cream/70 text-sm leading-relaxed mb-4">
                Regenerative systems designer, father, and catalyst for the
                Regenerative Renaissance. Building economies and communities that
                serve life.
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
              <h4
                className="text-gold-warm text-sm font-semibold uppercase tracking-wider mb-4"
                style={{ fontFamily: "'DM Sans', sans-serif" }}
              >
                Explore
              </h4>
              <div className="flex flex-col gap-2">
                {navLinks.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="text-cream/70 hover:text-cream transition-colors text-sm"
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            </div>

            {/* Newsletter */}
            <div>
              <h4
                className="text-gold-warm text-sm font-semibold uppercase tracking-wider mb-4"
                style={{ fontFamily: "'DM Sans', sans-serif" }}
              >
                Stay Connected
              </h4>
              <p className="text-cream/70 text-sm leading-relaxed mb-3">
                Infrequent updates. Only the highest value insights on regenerative systems, village design, and the work ahead.
              </p>
              <NewsletterForm />
              <div className="flex flex-col gap-2 mt-6">
                <h4
                  className="text-gold-warm text-sm font-semibold uppercase tracking-wider mb-2"
                  style={{ fontFamily: "'DM Sans', sans-serif" }}
                >
                  Projects
                </h4>
                <a
                  href="https://joinseeds.earth"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cream/70 hover:text-cream transition-colors text-sm"
                >
                  SEEDS
                </a>
                <a
                  href="https://hypha.earth"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cream/70 hover:text-cream transition-colors text-sm"
                >
                  Hypha
                </a>
                <a
                  href="https://www.regencivics.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cream/70 hover:text-cream transition-colors text-sm"
                >
                  ReGen Civics
                </a>
                <a
                  href="/contact"
                  className="text-cream/70 hover:text-cream transition-colors text-sm"
                >
                  Start a Conversation
                </a>
              </div>
            </div>
          </div>

          <div className="sunbeam-line mt-10 mb-6 opacity-30" />

          {/* About This Site */}
          <div className="mb-8 text-center max-w-2xl mx-auto">
            <h4
              className="text-gold-warm text-sm font-semibold uppercase tracking-wider mb-3"
              style={{ fontFamily: "'DM Sans', sans-serif" }}
            >
              About This Site
            </h4>
            <p className="text-cream/75 text-sm leading-relaxed mb-4">
              This is the personal website of Rye (Rieki) Cordon, a regenerative systems designer,
              holistic health coach, and father. Here you'll find writings on regenerative economics,
              village design, and holistic health alongside resources from over a decade of building
              systems that serve life.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <Link href="/contact" className="text-gold-warm hover:text-cream transition-colors text-sm font-medium">
                Get in Touch
              </Link>
              <span className="text-cream/30">|</span>
              <Link href="/work-with-me" className="text-gold-warm hover:text-cream transition-colors text-sm font-medium">
                Work With Me
              </Link>
              <span className="text-cream/30">|</span>
              <Link href="/speaking" className="text-gold-warm hover:text-cream transition-colors text-sm font-medium">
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

      {/* Back to top */}
      <AnimatePresence>
        {showTop && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 20 }}
            whileHover={{ scale: 1.1, boxShadow: "0 0 20px 4px rgba(180,160,80,0.3)" }}
            whileTap={{ scale: 0.9 }}
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="fixed bottom-6 right-6 z-40 w-12 h-12 rounded-full bg-emerald-deep/80 backdrop-blur-sm text-cream shadow-lg hover:bg-emerald-deep transition-colors flex items-center justify-center"
            aria-label="Back to top"
          >
            <ArrowUp className="w-5 h-5" />
          </motion.button>
        )}
      </AnimatePresence>


    </div>
  );
}
