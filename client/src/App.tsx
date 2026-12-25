import { Suspense, useEffect, useState } from "react";
import { Route, Router as Address, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import Layout from "./components/Layout";
import { LITE } from "./lib/lite";
import { usePortalLocation } from "./lib/portal";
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

/** One page. Its code may be here already (then it is drawn at once) or still on its way; which of the two is settled once, so a page never starts over. */
function Shown({ of, params }: { of: (typeof PAGES)[number]; params: unknown }) {
  const [Page] = useState(() => of.ready ?? of.Page);
  return <Page params={params} />;
}

function Router() {
  const [location] = useLocation();
  useWarmLinks();
  return (
    <Layout>
      <ErrorBoundary at={location}>
      {/* The footer sits right under whatever is here. A one-screen wait put it inside the first screen, and it dropped out of sight when the page arrived (a 0.10 layout shift on every page), so the wait is followed by a spacer that keeps the footer below the fold. */}
      <Suspense fallback={<><div className="page-wait min-h-screen"><p role="status"><span>one moment</span></p></div><div className="h-[200vh]" aria-hidden="true" /></>}>
        <Switch>
          {PAGES.map((entry) => (
            <Route key={entry.path} path={entry.path}>
              {(params) => <Shown of={entry} params={params} />}
            </Route>
          ))}
          <Route>{(params) => <Shown of={NOT_FOUND} params={params} />}</Route>
        </Switch>
      </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <Address hook={usePortalLocation}>
        <Router />
      </Address>
    </ErrorBoundary>
  );
}

export default App;
