# Stash

A local image board for your desktop. See something online, drag it or paste it into a board, and it is yours: a plain file in a plain folder, with the page it came from remembered. Dark, simple, no account.

Built with Electron, React, TypeScript, Vite and Tailwind.

## What it does

- **Boards** are folders inside one library directory (default: your Pictures folder, `Stash` inside it). Open it in Explorer or Finder, back it up, sync it.
- **Save with one gesture**: drag an image from a browser or from a file window onto the window or onto a board name, or press ⌘V with an image or links on the clipboard.
- **Tidy by dragging**: drag pins onto a board name to move them, or toward the trash can in the corner to delete them. Near the can the picture bends into a funnel and slides in, the way windows minimise on a Mac.
- **Clip from anywhere**: press Ctrl+Alt+S (⌘⌥S) in any app, drag a rectangle, and the screenshot lands in the board you have open. Turn it off in Settings if another app wants that key.
- **Right-click a pin** for Open source page, Copy image, Copy link, Show in Explorer, Move to and Delete. Press Space for a quick look at the selected pin, Space again to close.
- **Looking is not selecting**: a click opens the picture, nothing more. Press Select in the top-right of a board and every pin gets a check in its corner; tap pins to pick them, then Move or Trash them, and press Done. Ctrl+Z (⌘Z) undoes a delete or a move.
- **Links become images**: paste a pin, post, Are.na block or page URL and Stash fetches its main image (Open Graph image or a direct image link), keeping the source URL.
- **Bring in existing boards** from Pinterest, X bookmarks, Are.na or any page with the bookmarklet: it copies every large image on the page you are looking at, with its link, to your clipboard. Switch to Stash and paste.
- **A folder of images** becomes a board with the same name.
- **Honest import**: every item shows as it downloads. One that fails keeps its link, says why, and can be retried.
- **Search** across titles, source sites and board names. Multi-select, move between boards, trash (to the Recycle Bin or Trash).
- **Windows, macOS and Linux.** Shortcuts use Ctrl on Windows and Linux, ⌘ on macOS.

## Run it

```bash
pnpm install
pnpm dev          # Vite + Electron, with reload
```

```bash
pnpm build        # type-check and bundle
pnpm dist         # package for the OS you are on: an NSIS installer on Windows, dmg/zip on macOS, AppImage on Linux
```

```bash
pnpm dist:win:from-unix   # a Windows installer built from Linux or macOS, no Wine needed
```

Installers are unsigned, so Windows SmartScreen shows "Windows protected your PC" the first time: click "More info", then "Run anyway". Pushing a tag like `v0.1.1` also builds the Windows installer on GitHub Actions and attaches it, with `latest.yml`, to a release.

The installed app updates itself from those releases: it checks on launch and every few hours, downloads the new installer in the background, and installs it on the next restart. Bump `version` in package.json before tagging, or the running app will not see the release as newer.

The renderer also runs on its own in a browser at `http://localhost:5173` with an in-memory stand-in for the Electron bridge, which is handy for UI work.

## Layout

```
electron/
  main.ts        window, menu, stash:// protocol that serves library files
  preload.ts     the window.stash bridge
  ipc.ts         IPC handlers
  library.ts     boards as folders, pins, thumbnails, the JSON index
  ingest.ts      one queue for every import route: files, bytes, URLs, pages
shared/types.ts  types shared by both processes
src/
  App.tsx        shell, drag and drop, paste, keyboard
  store.ts       zustand store and selectors
  components/    Sidebar, TopBar, Grid, PinCard, Viewer, ImportView, SettingsView, dialogs
  lib/           bridge, clipboard parsing, the bookmarklet source
```

Library on disk:

```
Pictures/Stash/   (C:\Users\you\Pictures\Stash on Windows, ~/Pictures/Stash elsewhere)
  Graphic design/        one folder per board, image files inside
  Font inspo/
  .stash/index.json      boards and pins (title, source URL, size, hash, status)
  .stash/thumbs/         640px JPEG thumbnails for the grid
```

## Import routes, and why these

Import was pressure-tested by a five-advisor council (contrarian, first principles, expansionist, outsider, executor) with peer review. The verdict: import is a one-time migration of a few hundred pins, so it gets one ingest primitive with thin adapters, not a connector per platform.

- **Paste links** and **the bookmarklet** share one code path. The bookmarklet avoids a localhost server and extension stores, and nothing on the page's content-security policy can block a clipboard write.
- **Drop a folder** covers anything already downloaded.
- **Not in v1**: Pinterest and X data exports (they contain links, not images, and arrive hours or days later), fetching a board by URL (a scraper in disguise), and a background clipboard watcher. The export zips remain a possible later adapter on the same queue.

## Privacy

No account, no telemetry. The only network use is downloading an image from a link you gave Stash. Deleted pins can be undone until you quit; after that they go to the system Trash, as do deleted boards.
