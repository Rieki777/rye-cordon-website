import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import Journey from "./pages/Journey";
import Blog from "./pages/Blog";
import BlogPost from "./pages/BlogPost";
import Resources from "./pages/Resources";
import WorkWithMe from "./pages/WorkWithMe";
import Contact from "./pages/Contact";
import Speaking from "./pages/Speaking";
import Games from "./pages/Games";

import Layout from "./components/Layout";
import Book from "./pages/Book";
import BookReader from "./pages/BookReader";
import DayArc from "./components/DayArc";

function Router() {
  return (
    <Layout>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/games" component={Games} />
        <Route path="/journey" component={Journey} />
        <Route path="/blog" component={Blog} />
        <Route path="/blog/:slug" component={BlogPost} />
        <Route path="/book" component={Book} />
        <Route path="/book/:slug" component={BookReader} />
        <Route path="/resources" component={Resources} />
        <Route path="/work-with-me" component={WorkWithMe} />
        <Route path="/contact" component={Contact} />
        <Route path="/speaking" component={Speaking} />

        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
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
