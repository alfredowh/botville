# Wall editing, room painting and shareable homes

**Context.** Build mode moves furniture; walls and rooms are fixed per layout file.

**Idea.** Draw/remove walls, paint rooms, resize the lot; share a home via URL (compressed layout in the hash) or an accounts backend later.

**Why it matters.** Designing your own world is half the fun, and sharing makes it spread on LinkedIn.

**Sketch.** Edge-wall editing on the existing `WallEdge` model; `#h=<base64(deflate(layout))>` for links.

**Status.** done in v0.4 (walls and share links; room painting, lot resizing and accounts not yet)
