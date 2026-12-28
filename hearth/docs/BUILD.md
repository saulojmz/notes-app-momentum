# Building Hearth

```
npm install --ignore-scripts
npm run build:web        # dist/                     static site
npm run build:single     # dist-single/Hearth.html   one offline file
npm run build:desktop    # release/                  macOS (Apple silicon, Intel), Windows x64 (Setup.exe and zip), Linux x64
```

`dist/`, `dist-single/`, `release/`, `.cache/` and `starter/*.pdf` are git-ignored.

## Web
`dist/` uses relative URLs only, so it runs under any sub-path. It needs no inline script and no `eval`. The CSP it needs is
`script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' data: blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:`.
Without `'wasm-unsafe-eval'` only JPEG 2000 / JBIG2 / colour-managed images in PDFs are affected.
In a frame sandboxed without `allow-same-origin`, the host must send `Access-Control-Allow-Origin`, books last for the session only, and PDFs are parsed on the main thread.
`tools/build/check-web.mjs` runs after the build and fails it on inline script, absolute URLs, a file over 32 MB or a total over 64 MB. Unusual file types are listed as notes.

## Single file
`tools/build/single-plugin.mjs` inlines the script, the CSS and all of `public/assets`. Chromium refuses module workers on `file://`, so the pdf.js worker is repacked as a classic script behind a `blob:` URL. The plugin patches three expressions in pdf.js and stops the build if an upgrade changes them.
Point pdf.js at its worker with `import url from 'pdfjs-dist/build/pdf.worker.min.mjs?url'` or `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)`; the plugin recognises those two forms.

## Desktop
- `--only darwin-arm64,linux-x64` limits the targets, `--no-starter` leaves starter PDFs out, `--keep` also leaves the unpacked apps in `release/`. Pass them after `--`: `npm run build:desktop -- --only linux-x64`.
- Electron comes from npmmirror (`ELECTRON_MIRROR` overrides it). Every zip is checked against the SHA-256 list inside the official `electron` npm package; a mismatch stops the build.
- macOS signing needs `rcodesign`: `cargo install apple-codesign --locked --no-default-features --root .cache`. `tools/build/mac-sign.mjs` signs ad hoc, then recomputes every hash itself.
- The Windows installer needs `makensis` (`apt install nsis`) and takes a few minutes to compress. `build/windows/installer.nsi` installs for the current user only, without an administrator prompt, and leaves the library in `%APPDATA%\Hearth` when uninstalled. Windows does not let an installer pin to the taskbar; the last page says how.
- PDFs in `starter/` are bundled. **Do not publish builds that contain someone's book**; use `--no-starter` for those.
- `node tools/build/smoke-linux.mjs <unpacked-app> out.png [some.pdf]` starts the Linux app under Xvfb and checks the bridge, CSP and file opening.
- Icons: edit `build/icon.svg` / `icon-small.svg`, then `node tools/build/icons.mjs`.

### Bridge
`window.hearthDesktop = { platform, starterBooks(), onOpenFiles(cb), onMenu(cb) }`. `onOpenFiles` gets `{ name, bytes }[]`, including files that arrived before it was called, so call it once the library can import.
`onMenu` gets one of `home shelf close-book next-page prev-page zoom-in zoom-out zoom-reset contents find toggle-bookmark`. File > Add Book… opens the system dialog and delivers through `onOpenFiles`.
`<html>` has `is-desktop`, plus `is-mac` and `is-fullscreen` on macOS. Outside full screen the macOS traffic lights sit over the top-left 80×44 px.

## Opening the apps
They are not signed with a paid developer certificate, so each system warns the first time.

**macOS 13 or later.** Unzip, move Hearth to Applications, open it. macOS says it can't check the app; close that message. Go to System Settings > Privacy & Security, scroll to Security, click **Open Anyway** next to Hearth, and confirm with your password. The button is there for about an hour after the failed launch. Control-click > Open no longer works around this since macOS 15. Terminal equivalent: `xattr -dr com.apple.quarantine /Applications/Hearth.app`.

**Windows 10/11.** Run `Hearth-Setup-<version>.exe` (or extract the whole zip and run `Hearth.exe`). SmartScreen shows "Windows protected your PC": click **More info**, then **Run anyway**. If Smart App Control is on, it blocks unsigned apps with no per-app exception; the web version or `Hearth.html` works there.

**Linux.** Unzip and run `./hearth`. If it complains about the SUID sandbox helper (Ubuntu 23.10+), run `./setup.sh` once.
