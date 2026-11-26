import { cn } from "@/lib/utils";
import { isChunkLoadError, sessionStore, shouldAutoReload } from "@/lib/chunkReload";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error) {
    // a page's code didn't arrive (a deploy, or a dropped connection): load the page fresh, once
    if (isChunkLoadError(error) && navigator.onLine !== false && shouldAutoReload(sessionStore())) {
      window.location.reload();
    }
  }

  render() {
    if (this.state.hasError) {
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      const missing = isChunkLoadError(this.state.error);
      return (
        <div className="flex items-center justify-center min-h-screen p-8 bg-background" role="alert">
          <div className="flex flex-col items-center w-full max-w-2xl p-8 text-center">
            <AlertTriangle
              size={48}
              className="text-destructive mb-6 flex-shrink-0"
              aria-hidden="true"
            />

            <h2 className="text-xl mb-4">{offline ? "You're offline." : "This page didn't load."}</h2>
            <p className="text-muted-foreground mb-6">
              {offline
                ? "Check your connection, then try again."
                : missing
                  ? "The site was just updated, or the connection dropped. Reloading fixes it."
                  : "Something broke on my side. Reloading usually fixes it."}
            </p>

            {import.meta.env.DEV && (
              <div className="p-4 w-full rounded bg-muted overflow-auto mb-6 text-left">
                <pre className="text-sm text-muted-foreground whitespace-break-spaces">
                  {this.state.error?.stack}
                </pre>
              </div>
            )}

            <button
              onClick={() => window.location.reload()}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-lg",
                "bg-primary text-primary-foreground",
                "hover:opacity-90 cursor-pointer"
              )}
            >
              <RotateCcw size={16} aria-hidden="true" />
              Reload the page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
