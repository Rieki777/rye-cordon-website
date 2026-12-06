/*
 * Can this browser read AVIF? Asked once, by decoding a 2 by 2 AVIF picture (no guessing from the
 * user agent). When it can, the page's <html> gets the class "avif-ok", which switches the airship
 * sheet's CSS background to the AVIF file; until then, and everywhere it cannot, the CSS draws the
 * WebP it always did. The canvas atlas and the sky's warm-up ask here before fetching an AVIF.
 */

const PROBE =
  "data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAJAAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAAgAAAAIAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAALG1kYXQSAAoIGAA2iAhoNCAyFhlHh4Yhh5555oAAAJBAyRxSp8Xvq4g=";

let probe: Promise<boolean> | null = null;

export function canAvif(): Promise<boolean> {
  probe ??= new Promise<boolean>((resolve) => {
    if (typeof Image === "undefined") return resolve(false);
    const img = new Image();
    img.onload = () => resolve(img.width > 0);
    img.onerror = () => resolve(false);
    img.src = PROBE;
  }).then((ok) => {
    if (ok) document.documentElement.classList.add("avif-ok");
    return ok;
  });
  return probe;
}
