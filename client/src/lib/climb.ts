/** Back up to the top of the page. The focus comes along: left on a button far below, the next Tab would jump back down to it. */
export function climb() {
  window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  document.getElementById("main-content")?.focus({ preventScroll: true });
}
