/*
 * Exit-intent popup: shows free book offer when user is about to leave.
 * Desktop: detects mouse leaving viewport (top).
 * Mobile: detects rapid scroll-up after scrolling down significantly.
 * Only shows once per session.
 */

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Download, BookOpen, Sparkles, BookMarked } from "lucide-react";

const BOOK_CHILDRENS = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/QFfHxSeZHaGRfLsE.pdf";
const BOOK_FULL = "https://files.manuscdn.com/user_upload_by_module/session_file/310519663294072435/SYbsbMzlBalxPPVw.pdf";

export default function ExitIntentPopup() {
  const [show, setShow] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const triggerPopup = useCallback(() => {
    if (dismissed) return;
    // Only show once per session
    if (sessionStorage.getItem("exit-popup-shown")) return;
    // Don't show if user hasn't scrolled at all (just arrived)
    if (window.scrollY < 300) return;
    sessionStorage.setItem("exit-popup-shown", "true");
    setShow(true);
  }, [dismissed]);

  useEffect(() => {
    if (sessionStorage.getItem("exit-popup-shown")) {
      setDismissed(true);
      return;
    }

    // Desktop: mouse leaves viewport from top
    const handleMouseLeave = (e: MouseEvent) => {
      if (e.clientY <= 0) {
        triggerPopup();
      }
    };

    // Mobile: rapid scroll-up detection
    let lastScrollY = window.scrollY;
    let maxScrollY = 0;
    const handleScroll = () => {
      const currentY = window.scrollY;
      maxScrollY = Math.max(maxScrollY, currentY);
      // If user scrolled down at least 800px and then scrolled up 400px quickly
      if (maxScrollY > 800 && currentY < maxScrollY - 400 && currentY < lastScrollY) {
        triggerPopup();
      }
      lastScrollY = currentY;
    };

    document.addEventListener("mouseleave", handleMouseLeave);
    window.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      document.removeEventListener("mouseleave", handleMouseLeave);
      window.removeEventListener("scroll", handleScroll);
    };
  }, [triggerPopup]);

  const dismiss = () => {
    setShow(false);
    setDismissed(true);
  };

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          onClick={dismiss}
        >
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 30 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="relative bg-white/95 dark:bg-gray-900/95 backdrop-blur-xl rounded-2xl shadow-2xl max-w-md w-full p-6 md:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={dismiss}
              className="absolute top-4 right-4 text-foreground/40 hover:text-foreground/70 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center mb-5">
              <div className="w-14 h-14 rounded-full bg-gold-warm/15 flex items-center justify-center mx-auto mb-4">
                <BookOpen className="w-7 h-7 text-gold-warm" />
              </div>
              <h3
                className="text-xl md:text-2xl text-emerald-deep mb-2"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                Before You Go...
              </h3>
              <p className="text-foreground/75 leading-relaxed">
                Take a free copy of my illustrated book about life in a regenerative community.
              </p>
            </div>

            <div className="space-y-3">
              <a
                href={BOOK_CHILDRENS}
                target="_blank"
                rel="noopener noreferrer"
                className="block group"
                onClick={dismiss}
              >
                <div className="border-2 border-sage-light/60 dark:border-gray-700 rounded-xl p-4 hover:border-gold-warm hover:bg-gold-warm/5 transition-all">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-gold-warm/15 flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5 text-gold-warm" />
                    </div>
                    <div className="flex-1">
                      <h4 className="text-sm font-semibold text-emerald-deep group-hover:text-gold-warm transition-colors">
                        Illustrated Children's Edition
                      </h4>
                      <p className="text-foreground/65 text-sm mt-0.5 flex items-center gap-1">
                        <Download className="w-3 h-3" />
                        44 pages, watercolor illustrations
                      </p>
                    </div>
                  </div>
                </div>
              </a>

              <a
                href={BOOK_FULL}
                target="_blank"
                rel="noopener noreferrer"
                className="block group"
                onClick={dismiss}
              >
                <div className="border-2 border-sage-light/60 dark:border-gray-700 rounded-xl p-4 hover:border-emerald-deep hover:bg-emerald-deep/5 transition-all">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-emerald-deep/15 flex items-center justify-center shrink-0">
                      <BookMarked className="w-5 h-5 text-emerald-deep" />
                    </div>
                    <div className="flex-1">
                      <h4 className="text-sm font-semibold text-emerald-deep group-hover:text-gold-warm transition-colors">
                        Complete Edition
                      </h4>
                      <p className="text-foreground/65 text-sm mt-0.5 flex items-center gap-1">
                        <Download className="w-3 h-3" />
                        46 pages, full text + illustrations
                      </p>
                    </div>
                  </div>
                </div>
              </a>
            </div>

            <button
              onClick={dismiss}
              className="w-full text-center text-foreground/55 text-sm mt-4 hover:text-foreground/70 transition-colors"
            >
              No thanks, I'll keep browsing
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
