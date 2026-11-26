/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A kind page for when a screen breaks. It never shows the error or a stack:
 * it says so plainly, offers another try, and a way back to /space. It
 * clears itself when `resetKey` changes, so moving to another stage tries
 * that stage afresh.
 */

import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button, ButtonRow } from "./Button";
import { Page } from "./Page";
import { useTitle } from "./useTitle";

function Kind({ onRetry }: { onRetry: () => void }) {
  useTitle("That did not open · Space of Love");
  return (
    <div className="wr pt-16" role="alert">
      <Page title="That did not open the way I meant it to" lead="Something went wrong on my side. Whatever you made is safe, and your private link still works.">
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
  failed: boolean;
  key?: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // the person sees a kind page; the details stay in the console
    console.error("wedding screen failed", error, info.componentStack);
  }

  render() {
    return this.state.failed ? <Kind onRetry={() => this.setState({ failed: false })} /> : this.props.children;
  }
}
