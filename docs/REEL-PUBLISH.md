# Publishing to the multiplayer.earth reel

The site's Media page (`/reel`) and the home page's shelf show, newest first:

- the newest films on the YouTube channels listed in `REEL_YOUTUBE_CHANNELS`. These come from public RSS, so no key is needed. A feed names only the 15 newest, so the site keeps each channel's list in its bucket (`reel/youtube/<channel>.json`) and older films stay. A film you take down or hide on YouTube leaves the page by itself while it is among those 15. To take an older one off, take it out of that file, and its row (if it has one) out of `client/src/components/reel/films.ts`. The default is the SEEDS channel, which also carries the ReGen Civics sessions;
- everything the Studio publishes through the door below;
- the site's own writings, including the imported LinkedIn posts.

If the Studio copy and the YouTube copy of a video share a `youtubeId`, the Studio copy wins.

## The door

```
POST https://multiplayer.earth/api/reel/publish
Authorization: Bearer $REEL_PUBLISH_TOKEN
Content-Type: application/json
```

The body is one item, or an array of items:

```json
{
  "id": "2026-11-20-ship-short-03",
  "kind": "short",
  "title": "The ReGen Ship plants its first food forest",
  "caption": "One sentence, shown under the video.",
  "url": "https://www.instagram.com/reel/...",
  "youtubeId": "abc123XYZ_-",
  "videoUrl": "https://cdn.example.com/ship-short-03.mp4",
  "thumbnail": "https://cdn.example.com/ship-short-03.jpg",
  "lane": "SEEDS",
  "platform": "Instagram",
  "publishedAt": "2026-11-20T17:00:00Z"
}
```

**Fields**

- **Required:** `id` (stable and unique per piece), `title`, and `url`. `url` must be https: it's where the piece lives.
- **`kind`:** `video`, `short` or `post`. It defaults to `video`.
- **What plays inline:** a `youtubeId` plays through privacy-enhanced YouTube. A `videoUrl` plays as an https mp4 or webm. With neither, the card shows the `thumbnail` and links out to `url`.
- **Accepted:** all other fields are optional. Strings are trimmed and capped, and anything that isn't https is dropped.
- **Re-posting:** sending the same `id` again replaces that item. The newest 500 Studio items are kept.

The reply looks like `{ "ok": true, "stored": ["studio:..."], "total": n }`. A 503 means it wasn't saved: send it again in a minute.

**Removing an item:**

```
DELETE https://multiplayer.earth/api/reel/publish/<id>
Authorization: Bearer $REEL_PUBLISH_TOKEN
```

## Setup

- On the `multiplayer-earth` Railway service, set `REEL_PUBLISH_TOKEN` to a long random string. Give the Studio the same value.
- The door stays closed (401) until this token is set.
- Studio items are stored privately in the site's R2 bucket at `reel/items.json`, using the existing `AWS_*` variables.
- Optional: set `REEL_YOUTUBE_CHANNELS` to a comma-separated list of channel ids, so more channels feed the reel automatically.
