/** How tall the site's bar stands right now, in pixels. styles/frame.css sets it (--bar): taller from a tablet up, lower on a phone on its side. */
export const siteBar = () => (typeof document === "undefined" ? 0 : document.querySelector<HTMLElement>("[data-site-bar] .bar-in")?.offsetHeight) || 64;
