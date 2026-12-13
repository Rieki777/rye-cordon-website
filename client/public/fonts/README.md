# Fonts

The site's own copies of its ten typefaces, so no visitor's address goes to Google and the page's load event waits for no one else. Each is licensed under the SIL Open Font License 1.1 (fonts.google.com lists each family's licence and designers).

Only the `latin` and `latin-ext` subsets are here, and the weights the CSS uses. The `@font-face` rules are inline in `client/index.html` (with `font-display: swap`); the browser fetches a file only when a page shows a character in its range.

| Family | Files | Weights |
|---|---|---|
| Newsreader | normal, italic (variable) | 400 to 700, italic 400 to 600 |
| DM Sans | normal (variable), italic | 400 to 700, italic 400 |
| DM Serif Display | one | 400 |
| Cormorant Garamond | upright and italic (variable) | 400 to 600 |
| Work Sans | variable | 400 to 600 |
| IBM Plex Mono | one file per weight | 400, 500 |
| JetBrains Mono | variable | 400 to 500 |
| Caveat | variable | 500 to 600 |
| Cinzel | variable (the gift wheel's labels) | 500 to 700 |
| Cinzel Decorative | one (the gift wheel's titles) | 700 |

To change a weight, fetch the family from the Google Fonts CSS API with a modern browser's User-Agent, download the `latin` and `latin-ext` files it names, and edit the rules in `client/index.html`.
