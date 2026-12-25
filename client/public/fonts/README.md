# Fonts

The site's own copies of its six typefaces, so no visitor's address goes to Google and the page's load event waits for no one else. Each is licensed under the SIL Open Font License 1.1 (fonts.google.com lists each family's licence and designers).

| Family | What it is for | Files | Weights |
|---|---|---|---|
| Newsreader | titles, quotes, long reading | upright and italic, variable, one optical size (36) | 400 to 600 |
| Work Sans | reading and buttons' neighbours | variable | 400 to 600 |
| IBM Plex Mono | typed labels, buttons | one | 500, used for 400 to 600 |
| Caveat | Rye's hand | one | 600 |
| Cinzel | the gift wheel's labels | variable | 500 to 700 |
| Cinzel Decorative | the gift wheel's titles | one | 700 |

These are smaller cuts of the Google Fonts files (`scripts/cut-fonts.py`): the `latin` and `latin-ext` subsets, only the weights the pages use, and one optical size for Newsreader. That took the home page's fonts from 553 KB to about 160 KB. The `@font-face` rules are inline in `client/index.html`; the browser fetches a file only when a page shows a character in its range.

Newsreader, Work Sans and Caveat set printers' quotes by themselves (`scripts/curly-quotes.py`, run on the latin cuts after `cut-fonts.py`): the words on a page are typed with `'` and `"`, and readers see curly ones.

A font file is cached for a year. When you change one, give it a new number in its name and update `client/index.html`.

The books and the guide people download (`scripts/make-pdfs.mjs`) are set in cuts of the same fonts, kept in `scripts/pdf/fonts`: one weight each, because a PDF can't carry a variable font as type. `python scripts/cut-fonts.py --print` makes them.
