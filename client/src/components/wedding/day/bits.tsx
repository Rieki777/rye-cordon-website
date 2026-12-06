/** @jsxRuntime automatic @jsxImportSource react */
/*
 * A piece the day's pages use and the kit does not have: a calm one-line
 * message for a lost signal.
 */

/** One calm line when the signal is gone. The last known screen stays underneath. */
export function OfflineLine() {
  return (
    <p role="status" className="my-3 rounded-lg border-[1.5px] border-[#B9A77F] bg-[#FFFDF6] px-3 py-2 text-[1rem] text-[#2B2419]">
      I cannot be reached just now, so this is what I last knew, and it may be a little behind. If you printed your pages, they have everything you need.
    </p>
  );
}
