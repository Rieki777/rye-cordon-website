# Link-preview pictures

One 1200x630 JPEG per blog post (`blog-<slug>.jpg`, from the post's cover) and per book edition (`book-<slug>.jpg`, from the edition's cover), centre-cropped to the card's shape and saved at quality 74 (under 200 KB each, which chat apps need). `shared/pageMeta.ts` names them; `server/http.test.ts` checks that every post and edition has one. A new post with a cover needs its file added here.
