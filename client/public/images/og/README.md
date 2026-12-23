# Link-preview pictures

What a link to a page shows in a chat or a feed, each a 1200x630 JPEG under 300 KB (chat apps skip larger ones).

- `page-<name>.jpg`: one card per public page, drawn by `scripts/og-cards.mjs` on the site's own paper and paintings. When a page's headline changes, change it in that script, run it for that page, and raise the `?v=` in `shared/pageMeta.ts`.
- `blog-<slug>.jpg`: one per writing, from its cover. A new post with a cover needs its file added here.
- `book-<slug>.jpg`: one per book edition, from its cover.

`shared/pageMeta.ts` names them and `server/http.test.ts` checks that each is there, at its size.
