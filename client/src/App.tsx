import { Suspense, useEffect } from "react";
import { Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import Layout from "./components/Layout";
import { ThemeProvider } from "./contexts/ThemeContext";
import { LITE } from "./lib/lite";
import { NOT_FOUND, PAGES, warmPage } from "./routes";

if (typeof window !== "undefined") warmPage(window.location.pathname);

/** A link about to be pressed starts its page downloading (never for someone saving data). */
function useWarmLinks() {
  useEffect(() => {
    if (LITE) return;
    const warm = (e: Event) => {
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href^='/']") : null;
      if (a && !a.target && a.pathname !== window.location.pathname) warmPage(a.pathname);
    };
    document.addEventListener("pointerover", warm, { passive: true });
    document.addEventListener("touchstart", warm, { passive: true });
    document.addEventListener("focusin", warm);
    return () => {
      document.removeEventListener("pointerover", warm);
      document.removeEventListener("touchstart", warm);
      document.removeEventListener("focusin", warm);
    };
  }, []);
}

function Router() {
  const [location] = useLocation();
  useWarmLinks();
  return (
    <Layout>
      <ErrorBoundary at={location}>
      {/* The footer sits right under whatever is here. A one-screen wait put it inside the first screen, and it dropped out of sight when the page arrived (a 0.10 layout shift on every page), so the wait is followed by a spacer that keeps the footer below the fold. */}
      <Suspense fallback={<><div className="page-wait min-h-screen" aria-hidden="true" /><div className="h-[200vh]" aria-hidden="true" /></>}>
        <Switch>
          {PAGES.map(({ path, Page }) => (
            <Route key={path} path={path} component={Page} />
          ))}
          <Route component={NOT_FOUND.Page} />
        </Switch>
      </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <Router />
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
