# saulo.design

Code rebuild of the Framer portfolio at https://saulo.framer.website/.

```bash
npm install
npm run dev
```

`npm run build` writes a static site to `dist/`. It is a single-page app, so the host must serve `index.html` for unknown paths.

## Where things are

| Path | What |
| --- | --- |
| `src/content/projects.ts` | Project list. Order here is the order on the home page, the projects page and "see also". |
| `src/content/cases/` | Case-study content, one file per project. |
| `src/content/about.ts` | Work history and tools. |
| `src/content/notes.ts` | Notes. Empty, as on the live site. |
| `src/styles/global.css` | Colors, spacing, breakpoints and type styles. |
| `src/lib/motion.ts` | Shared springs and tweens, copied from the Framer build. |
| `public/media/` | Images and video, grouped by page. |

## Adding a case study

1. Put its images in `public/media/<slug>/`.
2. Add an entry to `src/content/projects.ts`.
3. Add `src/content/cases/<slug>.tsx` and register it in `src/content/cases/index.ts`.
