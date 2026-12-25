/*
 * When a page breaks: what happened, in plain words, and two ways on. One
 * boundary sits inside the layout, so the menu and the footer stay and going
 * anywhere else clears it; a second one around everything is the last resort.
 */

import { Component, type ReactNode } from "react";
import { isChunkLoadError, loadFresh } from "@/lib/chunkReload";

interface Props {
  children: ReactNode;
  /** going to another page (a new key) clears the error */
  at?: string;
}
interface State {
  error: Error | null;
  /** the site doesn't answer: the page waits for the signal ("still" once somebody has tried again) */
  dead?: "yes" | "still";
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  /** a number for each wait: a new one, another page, or leaving ends the one before */
  private wait = 0;

  static getDerivedStateFromError(error: Error): State {
    return { error, dead: isChunkLoadError(error) && navigator.onLine === false ? "yes" : undefined };
  }

  componentDidCatch(error: Error) {
    // a page's code didn't arrive (a deploy, or a dropped connection): load the page fresh as soon as that can work
    if (isChunkLoadError(error)) this.bring();
  }

  componentDidUpdate(before: Props) {
    if (!this.state.error) this.wait++;
    else if (before.at !== this.props.at) this.setState({ error: null, dead: undefined });
  }
  componentWillUnmount() {
    this.wait++;
  }

  private bring(byHand = false) {
    const mine = ++this.wait;
    void loadFresh({ still: () => mine === this.wait, onDead: () => this.setState({ dead: byHand ? "still" : "yes" }), byHand });
  }

  render() {
    const { error, dead } = this.state;
    if (!error) return this.props.children;
    const lost = isChunkLoadError(error);
    return (
      <div className="mpe oops" role="alert">
        <div className="fj-page">
          <p className="mpe-mono oops-eyebrow">{dead === "still" ? "Still no signal" : dead ? "No signal out here" : "A gap in the trail"}</p>
          <h1 className="mpe-display oops-title">{dead ? "You're offline." : "This page didn't load."}</h1>
          <p className="oops-line">
            {dead
              ? "I'll fetch it as soon as you're back on the network."
              : lost
                ? "The site was just updated, or the connection dropped. Reloading fixes it."
                : "Something broke on my side. Reloading usually fixes it."}
          </p>
          {import.meta.env.DEV && <pre className="oops-dev">{error.stack}</pre>}
          <div className="oops-ways">
            <button type="button" className="mpe-btn mpe-btn-gold" onClick={() => (lost ? this.bring(true) : window.location.reload())}>
              {dead ? "Try again" : "Reload the page"}
            </button>
            {/* a full load on purpose: whatever broke is left behind */}
            <a href="/" className="mpe-btn mpe-btn-ghost">
              Back to the trail
            </a>
          </div>
        </div>
      </div>
    );
  }
}
