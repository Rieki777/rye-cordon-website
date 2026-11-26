/**
 * A first letter capital, for a label that starts a sentence or stands as a
 * heading or a card's title: "the apple by the garden" becomes "The apple by
 * the garden". The rest is left as it was typed.
 */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
