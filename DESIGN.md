# Stash design

The category standard for a dark image tool, played straight. The user chose this over three expressive directions on 2026-12-04; the craft bar is Pinterest's board grid, Eagle and Are.na. Everything below is in `src/styles/index.css` and `tailwind.config.js`.

## Surfaces (graphite ramp)

| Role | Value |
| --- | --- |
| Rail (sidebar) | `#0f0f10` |
| Page | `#141415` |
| Card | `#19191b` |
| Raised (active row, input, button) | `#232325` |
| Hover | primary text at 6% |
| Hairline | primary text at 8%, strong 14% |

Text: `#ededed` primary, `#a1a1a6` secondary, `#85858b` muted (meta, counts). Accent `#9dc1ff` for selection rings, focus, the caret and one link-coloured action; never for surfaces. Danger `#e5484d`, positive `#4cc38a`, both only where they mean something.

Depth comes from surface steps and hairlines. Floating things (menus, dialogs, toasts, the viewer image) carry one soft neutral shadow. No glows, no gradients except the hover caption fade over an image.

## Type

System sans (SF Pro on macOS, otherwise Inter or Segoe UI), 13px/20px body. Sizes 11, 12, 13, 15, 22. Weights 400 and 500 only. Counts, sizes, dates and paths in the system mono at 11 to 12px with tabular figures. Sentence case everywhere, no trailing periods on labels.

## Spacing and shape

4px grid. Sidebar 240, header 56, rows 32, buttons and fields 32, grid gap 12, page padding 24, content pages capped at 720. Radii: controls 8, cards and menus 12, dialogs 16, keycaps 4.

## Vocabulary

`.row` for navigation and menu items, `.btn` (+ `-primary`, `-ghost`, `-icon`, `-danger`) for every button, `.field` for inputs, `.kbd` for shortcuts. Icons are lucide at 16px, stroke 1.5, in the text's colour. One easing curve `cubic-bezier(0.22, 1, 0.36, 1)`; hover 150ms, entrances 220ms rising 6px, image fade-in 300ms.

## States that must exist

Pin: ready, pending (skeleton), failed (reason, source, retry). Board: empty. Library: first run. Search: no results. Selection: 2px accent ring, selection bar in the header. Drag over window: dashed accent inset with a label naming the target board. Clipboard offer bar when the bookmarklet payload is on the clipboard.
