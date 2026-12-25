/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A kind page for when a screen breaks. It never shows the error or a stack:
 * it says so plainly, offers another try, and a way back to /space. It
 * clears itself when `resetKey` changes, so moving to another stage tries
 * that stage afresh.
 *
 * A stage's own files can fail to arrive: the site was updated while the
 * design was open, or the connection dropped. Only a fresh load brings those,
 * so the page loads itself again, once, and "Try again" does the same. Out of
 * signal it waits, and opens by itself when the signal is back.
 */

import { Component, type ErrorInfo, type ReactNode } from "react";
import { isChunkLoadError, sessionStore, shouldAutoReload } from "@/lib/chunkReload";
import { Button, ButtonRow } from "./Button";
import { Page } from "./Page";
import { useTitle } from "./useTitle";

const SAFE = "Whatever you made is safe, and your private link still works.";
const WORDS = {
  broken: { title: "That did not open the way I meant it to", lead: `Something went wrong on my side. ${SAFE}` },
  lost: { title: "This page has not arrived yet", lead: `The connection dropped, or the site was just updated. ${SAFE}` },
  away: { title: "You are out of signal", lead: `This page opens by itself as soon as you are back. ${SAFE}` },
};

function Kind({ why, onRetry }: { why: keyof typeof WORDS; onRetry: () => void }) {
  useTitle("That did not open · Space of Love");
  return (
    <div className="wr pt-16" role="alert">
      <Page {...WORDS[why]}>
        <ButtonRow className="mt-4">
          <Button size="large" onClick={onRetry}>
            Try again
          </Button>
          <Button href="/space" variant="outline" size="large">
            Back to Space of Love
          </Button>
        </ButtonRow>
      </Page>
    </div>
  );
}

interface Props {
  children: ReactNode;
  /** when this changes, a broken screen gets a fresh try */
  resetKey?: string;
}
interface State {
  error: unknown;
  failed: boolean;
  key?: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error, failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // the person sees a kind page; the details stay in the console
    console.error("wedding screen failed", error, info.componentStack);
    if (isChunkLoadError(error) && navigator.onLine && shouldAutoReload(sessionStore())) window.location.reload();
  }

  componentDidMount() {
    window.addEventListener("online", this.onOnline);
  }
  componentWillUnmount() {
    window.removeEventListener("online", this.onOnline);
  }
  // back on the network with a page that never arrived: fetch it now
  onOnline = () => {
    if (this.state.failed && isChunkLoadError(this.state.error)) window.location.reload();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    const lost = isChunkLoadError(this.state.error);
    return <Kind why={!lost ? "broken" : navigator.onLine ? "lost" : "away"} onRetry={() => (lost && navigator.onLine ? window.location.reload() : this.setState({ failed: false }))} />;
  }
}
