/*
 * A browser that translates the page (Google Translate, Safari's Translate)
 * wraps every run of text in elements of its own, while React still holds the
 * text nodes it made. When React then removes one, or inserts beside one, the
 * node is no longer where it left it, and the browser throws. With these two
 * calls a node someone else has moved is left alone, or the new one goes in at
 * the end, and the page carries on in any language.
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
