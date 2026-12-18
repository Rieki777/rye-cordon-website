// The feedback door (M1 1.7): on every page of the room, a note about the
// process, not a piece. It goes in unsorted, like /feedback in Telegram.
import { useState } from "react";
import { Button, Sheet } from "../ui/index.tsx";
import { sendFeedback } from "./room-api.ts";

export function FeedbackButton({ lane }: { lane?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState<string | null>(null);
  const send = async () => {
    try {
      await sendFeedback(text.trim(), location.pathname, lane);
      setText("");
      setState("Noted. The sorter files it.");
    } catch (err) {
      setState(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <>
      <Button className="rr-door" onClick={() => setOpen(true)} aria-label="A note about the room">
        Feedback
      </Button>
      <Sheet
        open={open}
        title="A note about how this works"
        onClose={() => {
          setOpen(false);
          setState(null);
        }}
      >
        <p className="rr-faint">About the room or the process, not a piece. Notes on a piece go on the piece.</p>
        <textarea className="rr-text" aria-label="Feedback" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
        <Button variant="primary" disabled={!text.trim()} onClick={() => void send()}>
          Send
        </Button>
        {state ? <p className="rr-faint">{state}</p> : null}
      </Sheet>
    </>
  );
}
