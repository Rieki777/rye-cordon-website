/**
 * GDPR-compliant cookie consent banner.
 * Slides up from bottom. Stores preference in localStorage.
 * Matches the site's glassmorphic design language.
 */

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Cookie, X } from "lucide-react";

const CONSENT_KEY = "rye-cookie-consent";

type ConsentState = "accepted" | "declined" | null;

function getStoredConsent(): ConsentState {
  try {
    const val = localStorage.getItem(CONSENT_KEY);
    if (val === "accepted" || val === "declined") return val;
    return null;
  } catch {
    return null;
  }
}

function setStoredConsent(value: "accepted" | "declined") {
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {
    // localStorage unavailable
  }
}

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Small delay so it doesn't compete with initial page load
    const timer = setTimeout(() => {
      if (getStoredConsent() === null) {
        setVisible(true);
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  const handleAccept = () => {
    setStoredConsent("accepted");
    setVisible(false);
  };

  const handleDecline = () => {
    setStoredConsent("declined");
    setVisible(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          className="fixed bottom-0 left-0 right-0 z-[60] p-4 md:p-6"
        >
          <div
            className="max-w-2xl mx-auto rounded-2xl border border-white/30 shadow-2xl p-5 md:p-6"
            style={{
              background: "rgba(42, 26, 14, 0.92)",
              backdropFilter: "blur(20px)",
              WebkitBackdropFilter: "blur(20px)",
            }}
          >
            <div className="flex items-start gap-4">
              <div className="hidden sm:flex items-center justify-center w-10 h-10 rounded-full bg-gold-warm/20 shrink-0 mt-0.5">
                <Cookie className="w-5 h-5 text-gold-warm" />
              </div>

              <div className="flex-1 min-w-0">
                <h3
                  className="text-cream text-base font-semibold mb-1.5"
                  style={{ fontFamily: "'DM Serif Display', serif" }}
                >
                  A quick note about cookies
                </h3>
                <p
                  className="text-cream/70 text-sm leading-relaxed mb-4"
                  style={{ fontFamily: "'DM Sans', sans-serif" }}
                >
                  This site uses essential cookies to keep things running smoothly and analytics cookies to understand how visitors use the site. No data is sold or shared with advertisers. You can decline non-essential cookies and everything still works.
                </p>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    onClick={handleAccept}
                    className="px-5 py-2.5 rounded-lg bg-gold-warm text-cream text-sm font-medium hover:bg-gold-warm/90 transition-colors"
                  >
                    Accept All
                  </button>
                  <button
                    onClick={handleDecline}
                    className="px-5 py-2.5 rounded-lg bg-cream/10 text-cream/80 text-sm font-medium hover:bg-cream/20 transition-colors border border-cream/15"
                  >
                    Essential Only
                  </button>
                </div>
              </div>

              <button
                onClick={handleDecline}
                className="text-cream/40 hover:text-cream/70 transition-colors shrink-0"
                aria-label="Close cookie banner"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
