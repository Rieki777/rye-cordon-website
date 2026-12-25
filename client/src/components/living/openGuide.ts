/** Open the field guide from anywhere on a page. The garden's code comes last: until it is here to hear this, the wish waits on the page (LivingGround reads it). */
export function openGuide() {
  if (window.dispatchEvent(new Event("guide:open", { cancelable: true }))) document.documentElement.dataset.guide = "wanted";
}
