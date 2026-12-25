/*
 * When a page breaks: what happened, in plain words, and two ways on. One
 * boundary sits inside the layout, so the menu and the footer stay and going
 * anywhere else clears it; a second one around everything is the last resort.
 */

import { Component, type ReactNode } from "react";
import { navigate } from "wouter/use-browser-location";
import { isChunkLoadError, loadFresh } from "@/lib/chunkReload";

/** what happened: three lines each */
const WAITS = "I'll fetch it as soon as you're back on the network.";
const WORDS = {
  broken: ["A gap in the trail", "This page didn't load.", "Something broke on my side. Reloading usually fixes it."],
  // its files didn't arrive
  lost: ["A gap in the trail", "This page didn't load.", "The site was just updated, or the connection dropped. Reloading fixes it."],
  // nobody answers, and still nobody once somebody has tried again
  dead: ["No signal out here", "You're offline.", WAITS],
  asking: ["One moment", "This page didn't load.", "I'm asking for it again."],
  still: ["Still no signal", "You're offline.", WAITS],
};

interface Props {
  children: ReactNode;
  /** going to another page (a new key) clears the error */
  at?: string;
}
interface State {
  error: Error | null;
  /** what is known of the line while files are missing */
  line?: "dead" | "asking" | "still";
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  /** a number for each wait: a new one, another page, or leaving ends the one before */
  private wait = 0;

  static getDerivedStateFromError(error: Error): State {
    return { error, line: isChunkLoadError(error) && navigator.onLine === false ? "dead" : undefined };
  }

  componentDidCatch(error: Error) {
    // a page's code didn't arrive (a deploy, or a dropped connection): load the page fresh as soon as that can work
    if (isChunkLoadError(error)) this.bring();
  }

  componentDidUpdate(before: Props) {
    if (!this.state.error) this.wait++;
    else if (before.at !== this.props.at) this.setState({ error: null, line: undefined });
  }
  componentWillUnmount() {
    this.wait++;
  }

  private bring(byHand = false) {
    if (byHand && this.state.line === "asking") return;
    if (byHand) this.setState({ line: "asking" });
    const mine = ++this.wait;
    void loadFresh({ still: () => mine === this.wait, onDead: () => this.setState({ line: byHand ? "still" : "dead" }), byHand });
  }

  render() {
    const { error, line } = this.state;
    if (!error) return this.props.children;
    const { at } = this.props;
    const lost = isChunkLoadError(error);
    const [eyebrow, title, words] = WORDS[line ?? (lost ? "lost" : "broken")];
    return (
      <div className="mpe oops" role="alert">
        <div className="fj-page">
          <p className="mpe-mono oops-eyebrow">{eyebrow}</p>
          <h1 className="mpe-display oops-title">{title}</h1>
          <p className="oops-line">{words}</p>
          {import.meta.env.DEV && <pre className="oops-dev">{error.stack}</pre>}
          <div className="oops-ways">
            <button type="button" className="mpe-btn mpe-btn-gold" onClick={() => (lost ? this.bring(true) : window.location.reload())}>
              {line ? "Try again" : "Reload the page"}
            </button>
            {/* a full load on purpose: whatever broke is left behind. Where only files are missing nothing broke, and on a dead
                line a full load would lead to the browser's own error page */}
            <a
              href="/"
              className="mpe-btn mpe-btn-ghost"
              onClick={(e) => {
                if (!lost || !at) return;
                e.preventDefault();
                if (at === "/") this.bring(true);
                else navigate("/");
              }}
            >
              Back to the trail
            </a>
          </div>
        </div>
      </div>
    );
  }
}
