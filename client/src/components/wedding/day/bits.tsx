/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A piece the day's pages use and the kit does not have: a calm one-line
 * message for a lost signal.
 */

/** One calm line when the signal is gone. The last known screen stays underneath. */
export function OfflineLine() {
  return (
    <p role="status" className="my-3 rounded-lg border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-3 py-2 text-[1rem] text-[#2B2419]">
      No signal just now. This is what we last knew, and it may be a little behind. Your printed pages have everything you need.
    </p>
  );
}
