/*
 * When a browser translates the page (Google Translate, Safari's Translate) it
 * wraps every run of text in elements of its own. React still holds the text
 * nodes it made, and the next time it removes or inserts beside one, the
 * browser throws: the contact form went down to an error screen on its second
 * step for anyone reading it in their own language. These two calls now do the
 * sensible thing when the node has been moved by someone else.
 */
export function guardAgainstTranslation() {
  const { insertBefore, removeChild } = Node.prototype;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) return child;
    return removeChild.call(this, child) as T;
  };
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, before: Node | null): T {
    return insertBefore.call(this, node, before && before.parentNode !== this ? null : before) as T;
  };
}
