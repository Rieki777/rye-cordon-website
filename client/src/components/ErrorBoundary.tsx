/*
 * When a page breaks: what happened, in plain words, and two ways on. One
 * boundary sits inside the layout, so the menu and the footer stay and going
 * anywhere else clears it; a second one around everything is the last resort.
 */

import { Component, type ReactNode } from "react";
import { isChunkLoadError, sessionStore, shouldAutoReload } from "@/lib/chunkReload";

interface Props {
  children: ReactNode;
  /** going to another page (a new key) clears the error */
  at?: string;
}
interface State {
  error: Error | null;
}

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    // a page's code didn't arrive (a deploy, or a dropped connection): load the page fresh, once
    if (isChunkLoadError(error) && !isOffline() && shouldAutoReload(sessionStore())) window.location.reload();
  }

  componentDidMount() {
    window.addEventListener("online", this.onOnline);
  }
  componentWillUnmount() {
    window.removeEventListener("online", this.onOnline);
  }
  componentDidUpdate(before: Props) {
    if (this.state.error && before.at !== this.props.at) this.setState({ error: null });
  }

  // back on the network with a page that never arrived: fetch it now
  onOnline = () => {
    if (this.state.error && isChunkLoadError(this.state.error)) window.location.reload();
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const offline = isOffline();
    return (
      <div className="mpe oops" role="alert">
        <div className="fj-page">
          <p className="mpe-mono oops-eyebrow">{offline ? "No signal out here" : "A gap in the trail"}</p>
          <h1 className="mpe-display oops-title">{offline ? "You're offline." : "This page didn't load."}</h1>
          <p className="oops-line">
            {offline
              ? "I'll fetch it as soon as you're back on the network."
              : isChunkLoadError(error)
                ? "The site was just updated, or the connection dropped. Reloading fixes it."
                : "Something broke on my side. Reloading usually fixes it."}
          </p>
          {import.meta.env.DEV && <pre className="oops-dev">{error.stack}</pre>}
          <div className="oops-ways">
            <button type="button" className="mpe-btn mpe-btn-gold" onClick={() => window.location.reload()}>
              Reload the page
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
