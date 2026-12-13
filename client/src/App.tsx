import { lazy, Suspense } from "react";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
// Every page loads on visit. The page you arrived on starts downloading right
// away, alongside the app, so the painted first frame hands straight over to it.
const homeChunk = () => import("./pages/Home");
const gamesChunk = () => import("./pages/Games");
const rolesChunk = () => import("./pages/Roles");
const workChunk = () => import("./pages/WorkWithMe");
const reelChunk = () => import("./pages/Reel");
const bookChunk = () => import("./pages/Book");
const ARRIVAL: Array<[RegExp, () => Promise<unknown>]> = [
  [/^\/$/, homeChunk],
  [/^\/games\/?$/, gamesChunk],
  [/^\/roles\/?$/, rolesChunk],
  [/^\/work-with-me\/?$/, workChunk],
  [/^\/reel\/?$/, reelChunk],
  [/^\/book\/?$/, bookChunk],
];
if (typeof window !== "undefined") {
  const arrival = ARRIVAL.find(([re]) => re.test(window.location.pathname));
  if (arrival) void arrival[1]().catch(() => {});
}
const Home = lazy(homeChunk);
const Games = lazy(gamesChunk);
const Journey = lazy(() => import("./pages/Journey"));
const Blog = lazy(() => import("./pages/Blog"));
const BlogPost = lazy(() => import("./pages/BlogPost"));
const Resources = lazy(() => import("./pages/Resources"));
const WorkWithMe = lazy(workChunk);
const Quest = lazy(() => import("./pages/Quest"));
const Inbox = lazy(() => import("./pages/Inbox"));
const Speaking = lazy(() => import("./pages/Speaking"));
const OneSheet = lazy(() => import("./pages/OneSheet"));
const Reel = lazy(reelChunk);
const Roles = lazy(rolesChunk);
const Sources = lazy(() => import("./pages/Sources"));
const Anastasia = lazy(() => import("./pages/Anastasia"));
const Gift = lazy(() => import("./pages/Gift"));
const Book = lazy(bookChunk);
const BookReader = lazy(() => import("./pages/BookReader"));
// Space of Love, the app: its home at /space, the wedding rite's public door, a sample wedding, and private weddings under /w.
const Space = lazy(() => import("./pages/wedding/Space"));
const Library = lazy(() => import("./pages/wedding/Library"));
const SharedDesign = lazy(() => import("./pages/wedding/SharedDesign"));
// a settlement of many domains: begin one, a private one, a listed one
const SettlementNew = lazy(() => import("./pages/wedding/SettlementNew"));
const Settlement = lazy(() => import("./pages/wedding/Settlement"));
const SettlementPublic = lazy(() => import("./pages/wedding/SettlementPublic"));
const WeddingDoor = lazy(() => import("./pages/wedding/Door"));
const WeddingSample = lazy(() => import("./pages/wedding/Sample"));
const WeddingNew = lazy(() => import("./pages/wedding/New"));
const WeddingEnter = lazy(() => import("./pages/wedding/Enter"));
const Wedding = lazy(() => import("./pages/wedding/Wedding"));
const NotFound = lazy(() => import("./pages/NotFound"));

import Layout from "./components/Layout";
import DayArc from "./components/DayArc";

function Router() {
  return (
    <Layout>
      {/* The footer sits right under whatever is here. A one-screen wait put it inside the first screen, and it dropped out of sight when the page arrived (a 0.10 layout shift on every page), so the wait is followed by a spacer that keeps the footer below the fold. */}
      <Suspense fallback={<><div className="page-wait min-h-screen" aria-hidden="true" /><div className="h-[200vh]" aria-hidden="true" /></>}>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/games" component={Games} />
        <Route path="/space" component={Space} />
        <Route path="/space/library" component={Library} />
        <Route path="/space/d/:id" component={SharedDesign} />
        <Route path="/space/settlement/new" component={SettlementNew} />
        <Route path="/space/s" component={Settlement} />
        <Route path="/space/s/:id" component={SettlementPublic} />
        <Route path="/games/wedding" component={WeddingDoor} />
        <Route path="/games/wedding/sample/:stage?/:id?" component={WeddingSample} />
        <Route path="/w" component={WeddingEnter} />
        <Route path="/w/new" component={WeddingNew} />
        <Route path="/w/:sid/:stage?/:id?" component={Wedding} />
        <Route path="/journey" component={Journey} />
        <Route path="/blog" component={Blog} />
        <Route path="/blog/:slug" component={BlogPost} />
        <Route path="/book" component={Book} />
        <Route path="/book/:slug" component={BookReader} />
        <Route path="/resources" component={Resources} />
        <Route path="/work-with-me" component={WorkWithMe} />
        <Route path="/contact" component={Quest} />
        <Route path="/inbox" component={Inbox} />
        <Route path="/speaking" component={Speaking} />
        <Route path="/speaking/one-sheet" component={OneSheet} />
        <Route path="/reel" component={Reel} />
        <Route path="/roles" component={Roles} />
        <Route path="/sources" component={Sources} />
        <Route path="/anastasia" component={Anastasia} />
        <Route path="/gift" component={Gift} />
        <Route path="/gift1" component={Gift} />

        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
      </Suspense>
    </Layout>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <DayArc />
        <Router />
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
