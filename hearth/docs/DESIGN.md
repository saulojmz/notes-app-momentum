# Hearth — design & build contract

A fireside reading room. You drop in PDFs, they become physical books in a built-in bookcase, you pull one out,
it flies to you, opens, takes most of the screen and you turn real curling paper pages while the fire burns, softly blurred, behind it.

Bar: "a small studio's shipped, art-directed product", not a three.js demo. Path-traced baked GI, real scanned PBR materials,
believable fire, legible text. Mood: late winter night, 1900K firelight against a little blue snow-light. Dark but readable; never muddy, never orange soup.
Deep soot blacks, honey oak, brass glints, oxblood/forest leather, one cold blue accent (window).
References viewed: soot-dark brick firebox with near-white fire core, separate licking tongues tipped orange, charred logs on an iron grate,
bricks lit hot near the flame and falling off fast to black.

## Hard rules
- Everything works OFFLINE. No CDN, no remote fonts/fetch at runtime. Assets under `public/assets/` referenced RELATIVELY (`assets/...`) through `assetUrl()` in `src/core/assets.ts`.
- Must work from: vite dev, a static server under any sub-path, a sandboxed iframe with strict CSP (no eval, no remote fetch, no alert/confirm/prompt, no <a download>, storage may throw), Electron, and a single-file HTML on file://.
- Only CC0 assets (Poly Haven / ambientCG) or our own work or public domain. Log every one in `docs/CREDITS.md` (append your own section).
- Total `public/assets` budget 26 MB. Room ≤ 20 MB, fire ≤ 2 MB, everything else ≤ 4 MB together. WebP/JPEG textures.
- The user's own book PDF must NEVER be copied into the repo, `public/`, or logs. Test with it from its path only (read-only).
- three r180 WebGLRenderer (WebGL2), TypeScript strict. No React. GLSL via ShaderMaterial/onBeforeCompile.
- Stay in your own directories. Need a contract change? Message `main`, don't edit `src/core`. Don't touch files outside `hearth/`. Don't git commit/stash/checkout — main commits.
- Target: 60 fps on an M1/integrated GPU at 1440p-ish (adaptive DPR), no per-frame allocations, dispose what you create.
- `ctx.reducedMotion` must be honoured (no camera sway, quick fades instead of flights, calmer fire).
- Comments: only where the why is non-obvious.

## World space (metres, Y up, back wall at z=0, room extends to +Z, camera looks toward −Z)
Room x −3.2…3.2, z 0…5.2, ceiling y 2.7 with oak beams.
- **Chimney breast** x −1.75…0.25, z 0…0.45, floor to ceiling. **Firebox opening** x −1.25…−0.25, y 0.12…0.90, interior depth from z 0.45 back to z −0.10, sides splayed slightly.
- **Raised hearth slab** x −1.95…0.45, z 0…0.95, y 0…0.12. **Oak mantel beam** x −1.8…0.3, y 1.22…1.36, z 0.45…0.72.
- **Fire centre** (−0.75, 0.32, 0.17). Grate top y 0.22. Fire volume box: x ±0.42, y 0.18…0.88, z −0.05…0.38 around it.
- **Bookcase** (built-in, right of chimney) outer x 0.40…2.30, y 0…2.45, depth z 0…0.36. Cabinet below y 0.90. Inner x 0.46…2.24.
  Four user rows, board TOP surfaces at y = 0.94, 1.31, 1.68, 2.05; clear height 0.335 each; book spines sit flush at z ≈ 0.31. Rows are left EMPTY by the room (filled at runtime by user books). Small brass picture-light over the bookcase.
- **Window** in back wall x −2.95…−1.95, y 0.95…2.25, deep sill, mullions, heavy curtains, snowy blue night outside. 
- **Armchair** at (−2.05, 0, 1.75) turned toward the fire; side table at (−1.35?,0,1.95) with tea + oil lamp — must not hide the fire from the home camera. Rug centred (−0.4, 0, 2.0). Log basket on the floor right of hearth. Mantel: clock, brass candleholders with 2–3 lit candles, small vase; painting above.
- **Cameras** (vertical FOV 38): home pos (0.35,1.38,4.35) → target (0.05,1.12,0). shelf pos (1.35,1.55,1.75) → target (1.35,1.50,0.2). On portrait/narrow aspect the app pulls back/pans.

## Rendering model
- `roomScene`: static room (baked), fire, shelf books, ambience. `overlayScene`: the open/flying book only. SAME camera & world coordinates for both. Overlay is drawn on top after the room is blurred.
- Room diffuse = baked lightmaps: `fireLM * ctx.fire.intensity * ctx.fire.color + ambientLM`. Realtime lights contribute SPECULAR ONLY on baked materials (avoid double lighting). Dynamic objects (shelf books, open book) use normal realtime lighting + `ctx.envMap`.
- Fire publishes `FireState`; everyone's flicker derives from it so the entire room breathes together.
- Everything renders to HalfFloat linear; tonemapping only in post.
- Physical-ish units don't matter; exposure is 1.0, mid-lit wall near the hearth ≈ 0.3–0.5 linear, fire core 4–12, far corners 0.01–0.03.

## Systems (see `src/core/contracts.ts` for exact types)
| dir | factory | owner |
|---|---|---|
| room | `createRoom(ctx)` | room |
| fire | `createFire(ctx)` | fire |
| ambience | `createAmbience(ctx)` in `src/ambience/` ; audio `createAudio()` in `src/audio/` | ambience |
| book | `createReader(ctx)` | book |
| shelf | `createShelf(ctx)` | shelf |
| library | `createLibrary()` | library |
| post | `createPipeline(ctx)` | post |
| ui | `createUI(actions)` | ui |
| electron, tools/build | packaging | desktop |
| core, main.ts | app orchestration | main |

## Dev harness
Each system has `dev/<name>.html` + `dev/<name>.ts` that shows it alone (with simple stand-ins for the rest) and sets `window.__ready = true` when settled.
Run your own server with your own port/cache: `HEARTH_CACHE=.cache/<name> npx vite --port <port> --strictPort` and screenshot with
`node tools/shot.mjs http://localhost:<port>/dev/<name>.html out.png [--w 960 --h 540 --dsf 1 --wait 1500 --eval "js" --timeout 60000]`.
There is NO GPU: Chromium uses SwiftShader (slow, correct). Keep shots ≤ 960×540 mostly. Machine has 4 cores shared by ~9 agents:
wrap heavy work (Cycles bakes, big renders) in `flock $SCRATCH/cpu.lock nice -n 10 …`. LOOK at your screenshots with Read and iterate like an art director. Don't judge fps in SwiftShader; reason about GPU cost instead.
Blender 5.3 as python module: `$SCRATCH/bvenv/bin/python` (`import bpy`, also PIL, numpy). SCRATCH=/tmp/claude-0/s/230501759648/scratchpad
