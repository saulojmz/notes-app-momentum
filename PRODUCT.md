# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Existing codebase: Electron 28, React 18, TypeScript, Vite, Tailwind, Zustand. The repository started as an Electron note-taking starter; it is being turned into Stash. The Electron shell, build tooling and IPC pattern are kept; the notes feature is replaced.

## Users

One person: a design student and practitioner who collects visual references (graphic design, type, indie web, fashion, tattoos, photography) while browsing. They currently keep about ten Pinterest boards of 1 to 90 pins each, plus saved posts on X and other sites. They are not a programmer and will not set up API keys or accounts. The situation is a research session: a browser open on one side, the app on the other, dropping or pasting things in as they go.

## Product Purpose

Stash is a local, offline image board. See something, drag it or paste it into a board, and it is yours, on disk, with the page it came from remembered. Success means two things: saving an image takes one gesture, and the person's existing collections make it in without an evening of setup.

## Positioning

Pinterest boards without Pinterest: the images are plain files in plain folders the person chooses and can open in Finder, back up or sync, and nothing recommends, ranks or expires. The import story is one primitive, "give Stash anything with images in it" (a dragged image, a pasted list of links, a folder, a clipboard payload from the bookmarklet), rather than one connector per platform.

## Operating Context

- Desktop, mostly macOS, dark environment, long sessions alongside a browser.
- Images arrive from: browser drag of an image (bytes plus page URL), copy-paste of an image or of text containing URLs, a folder of already-downloaded files, and a bookmarklet the person clicks on a page they are logged into (a Pinterest board, an X bookmarks page, an Are.na channel), which copies that page's images and source links to the clipboard for pasting into Stash.
- Remote pages are fetched only to resolve a pasted or dropped link to its main image (Open Graph image or a direct image URL). No logins, no cookies, no browser automation.
- Pinterest's and X's data exports are not in v1 (the person chose paste-links and bookmarklet as the routes that matter). An export-zip importer remains a possible later adapter on the same ingest primitive.

## Capabilities and Constraints

- Boards: create, rename, delete, reorder; a board is a folder in the library directory.
- Pins: image file, optional title, source URL, source domain, added date, width and height; status ready, pending or failed with a reason, so a failed fetch stays visible and retryable instead of vanishing.
- Library location chosen by the person; default `~/Pictures/Stash`. Moving it later is supported.
- Deduplication by content hash inside a board; the same image can live on two boards.
- Search across title, source domain and board name.
- Everything works offline once an image is saved; only link resolution needs the network.
- Out of scope for v1: accounts, sync, sharing, recommendations, a clipboard watcher that runs in the background, scraping of pages the person has not opened themselves.
- Terminology: board, pin, library, source, import, bookmarklet.

## Brand Commitments

- Name: Stash (chosen by the user).
- Dark mode only, deliberately simple and not over-designed (user's words). Familiar board-and-grid patterns are expected, with care in the details rather than in expression.
- Standing visual preference (chosen 2026-12-04 over three expressive directions): the category standard, played straight. Graphite dark surfaces, one accent, a masonry grid, no signature ornament. The craft bar is the best dark image tools the user already knows: Pinterest's board grid, Eagle, Are.na. Future surfaces inherit this; do not reopen the direction question unless the user asks.

## Evidence on Hand

- Two screenshots of the user's Pinterest boards and the Graphic design board, showing board names and pin counts: `Interaction Design art 26`, `Graphic design 90`, `Interesting Photography 4`, `NEOCITIES inspo 1`, `Indie web 2`, `Fashion design inspo 65`, `Random pics for inspo 16`, `Body art tattoos 42`, `Font inspo 15`. These are real and may be used as sample board names; the pin images themselves are not available and must not be fabricated as if they were the user's.
- No logo, no brand assets, no testimonials. Do not invent any.

## Product Principles

1. One gesture to save. Drag or paste from anywhere; the app never asks a question it can answer itself.
2. Files first. The library is a folder the person owns; the app is a view onto it.
3. Honest import. Every item shows whether it made it, and a failure keeps its link and a retry.
4. Quiet surface, loud content. The images carry the color; the interface stays out of the way.
5. One ingest, many doors. Every import route produces the same list of (image, board, source) and goes through the same queue.
