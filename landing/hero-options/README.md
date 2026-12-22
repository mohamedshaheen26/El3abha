# Hero illustration options

Three illustrations drawn in the same style as the app's own artwork
(`assets/stitch/bus-hero.jpg` was the style reference). Each one is a single
3:2 scene with no text baked in, so it works in Arabic and in English and on
both the light and the dark page.

| Option | What it shows | Where it lives |
| --- | --- | --- |
| 1 | five friends on a rug in a warm living room, one holding up a phone, a board game between them | live hero: `../img/hero-friends.webp` |
| 2 | the bus on a winding coastal road, passengers waving, blank coloured tiles floating around it | kept here: `option-2-bus.jpg` |
| 3 | an open notebook full of doodles with a hand drawing, three friends leaning in, blank speech bubbles | live Draw & Guess cover: `../img/draw-cover.webp`, source kept here as `option-3-drawing.jpg` |

Options 1 and 3 are on the page. Option 2 is kept here, at full size, so it can
be swapped in without generating anything again.

## Swapping a live image

1. Convert the chosen file to WebP at 1536 px wide, quality 88 (options 1 and 3
   are about 190-200 KB) and save it as the path in the table above.
2. Update the `alt` and `data-en-alt` on that `<img>` in `../index.html` so the
   description matches the new picture.

The JPEGs here are quality 90 at the full 1536x1024, about 320 KB each. Nothing
in this folder is copied into the built site: only `../img` is.
