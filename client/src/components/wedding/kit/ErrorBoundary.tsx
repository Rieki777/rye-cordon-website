/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A kind page for when a screen breaks. It never shows the error or a stack:
 * it says so plainly, offers another try, and a way back to /space. It
 * clears itself when `resetKey` changes, so moving to another stage tries
 * that stage afresh.
 *
 * A stage's own files can fail to arrive: the site was updated while the
 * design was open, or the connection dropped. Only a fresh load brings those,
 * so the page loads itself again, once, and "Try again" does the same. While
 * nobody answers it waits, with the design still open around it, and opens by
 * itself when the signal is back.
 */

import { Component, type ErrorInfo, type ReactNode } from "react";
import { isChunkLoadError, loadFresh } from "@/lib/chunkReload";
import { Button, ButtonRow } from "./Button";
import { Page } from "./Page";
import { useTitle } from "./useTitle";

const SAFE = "Whatever you made is safe, and your private link still works.";
const WORDS = {
  broken: { title: "That did not open the way I meant it to", lead: `Something went wrong on my side. ${SAFE}` },
  lost: { title: "This page has not arrived yet", lead: `The connection dropped, or the site was just updated. ${SAFE}` },
  away: { title: "You are out of signal", lead: `This page opens by itself as soon as you are back. ${SAFE}` },
  // somebody tries again: on a slow line the answer takes a while, and it can be that there is none
  asking: { title: "One moment", lead: `I am asking for this page again. ${SAFE}` },
  still: { title: "Still out of signal", lead: `This page opens by itself as soon as you are back. ${SAFE}` },
};
type Why = keyof typeof WORDS;

function Kind({ why, onRetry }: { why: Why; onRetry: () => void }) {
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
  why: Why | null;
  key?: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { why: null, key: this.props.resetKey };
  /** a number for each wait: a new one, another stage, or leaving ends the one before */
  private wait = 0;

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { why: !isChunkLoadError(error) ? "broken" : navigator.onLine === false ? "away" : "lost" };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { why: null, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // the person sees a kind page; the details stay in the console
    console.error("wedding screen failed", error, info.componentStack);
    if (isChunkLoadError(error)) this.bring();
  }

  componentDidUpdate() {
    if (!this.state.why) this.wait++;
  }
  componentWillUnmount() {
    this.wait++;
  }

  private bring(byHand = false) {
    if (byHand && this.state.why === "asking") return;
    if (byHand) this.setState({ why: "asking" });
    const mine = ++this.wait;
    void loadFresh({ still: () => mine === this.wait, onDead: () => this.setState({ why: byHand ? "still" : "away" }), byHand });
  }

  render() {
    const { why } = this.state;
    if (!why) return this.props.children;
    return <Kind why={why} onRetry={() => (why === "broken" ? this.setState({ why: null }) : this.bring(true))} />;
  }
}

/**
 * Around a part of a page that loads apart (a small painting, the charts): if it does not arrive, `instead` stands in its
 * place, and the page with everything typed into it stays as it is.
 */
export class Apart extends Component<{ instead: ReactNode; children: ReactNode }, { lost: boolean }> {
  state = { lost: false };
  static getDerivedStateFromError() {
    return { lost: true };
  }
  render() {
    return this.state.lost ? this.props.instead : this.props.children;
  }
}
