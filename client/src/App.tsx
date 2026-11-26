import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { lazy, Suspense } from "react";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";

// The night-world pages ship in the main bundle; everything else loads on visit.
const Games = lazy(() => import("./pages/Games"));
const Journey = lazy(() => import("./pages/Journey"));
const Blog = lazy(() => import("./pages/Blog"));
const BlogPost = lazy(() => import("./pages/BlogPost"));
const Resources = lazy(() => import("./pages/Resources"));
const WorkWithMe = lazy(() => import("./pages/WorkWithMe"));
const Quest = lazy(() => import("./pages/Quest"));
const Inbox = lazy(() => import("./pages/Inbox"));
const Speaking = lazy(() => import("./pages/Speaking"));
const OneSheet = lazy(() => import("./pages/OneSheet"));
const Reel = lazy(() => import("./pages/Reel"));
const Roles = lazy(() => import("./pages/Roles"));
const Sources = lazy(() => import("./pages/Sources"));
const Book = lazy(() => import("./pages/Book"));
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
      <Suspense fallback={<div className="min-h-screen" />}>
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
        <TooltipProvider>
          <Toaster />
          <DayArc />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
