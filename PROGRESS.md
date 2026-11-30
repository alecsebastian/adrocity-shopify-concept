# PROGRESS

Resume notes for the Ironbow concept build.

## Status (2026-11-28)

| Area | State |
|---|---|
| Research: 4 reference sites screenshotted and reviewed | done |
| `./references` recordings | **not available**: the folder did not exist in this project |
| CONCEPT.md | done |
| Brand: wordmark + isotherm mark (`scripts/build-logo.py`) | done |
| 3D bottle: glass, sauce, label + band maps, wax seal, shadow | done |
| Thermal shading, IR backdrop, lens, per-object IR | done |
| Site shell: layout, header, menu, footer, router, cart store + drawer | done |
| Home: hero lens, flip, spectrum bow, wax dip, process, full set | done |
| Shop, 6 product pages, cart, demo checkout, about, 404 | done |
| Lite tier (stills), reduced motion, keyboard | done |
| SEO: static HTML, canonical, OG image, sitemap, robots | done |
| Vercel config | done |
| Docs: README, CASE_STUDY, CREDITS | done |
| Tests: `scripts/flow.mjs` (13 checks pass), perf, copy lint | passing |

## Bottle polish (2026-11-29)

Goal: get the real-time hero bottle as close as possible to `references/bottle/red-shift-front.png` (master).

- Blender 5.3 installed (winget). `study/bottle/bottle.py` builds the bottle in Cycles; 5 rounds run
  (renders + side-by-sides in `study/bottle/renders/`). The user judged Blender not clearly better, so the
  site stays real-time. Blender stays as a measuring and look-dev tool only.
- Real-time bottle rebuilt from the master's measured profile (`src/client/gl/bottle/geometry.ts`):
  silhouette, wax cap/skirt profile, the master's drips for Red Shift (seeded drips for others),
  thin walls, a thin clear base (sauce shows below the label, as on the master), 300 degree label, neck band.
- Shoulder rings removed (not on the master). Copy that mentioned them was updated.
- New per-sauce `wax` colour in `products.ts` (the seal); `colour` stays the brand/UI colour.
- Label and band artwork matched to the master layout (`label.ts`), real type, soft heat signature.
- Sauce shader: matte puree, irregular orange flakes, dark seeds (`thermal.ts`).
- Calibration tools: `study/bottle/rt-shot.mjs` (real-time at master framing, `/dev/bottle?fit=master`),
  `study/bottle/compare.mjs` (side by side + silhouette widths + sampled colours), `study/bottle/detail.mjs`.
- Final numbers vs master: silhouette within 1.2 px on cap and shoulder; wax 180,82,66 vs 181,84,63;
  label paper 196,184,168 vs 197,188,168; sauce 126,43,38 vs 120,30,21.
- Lens: collapses within ~100 ms over the header and stays hidden in gaps between nav links.

## Scale, mobile and designer pass (2026-11-29)

- **Fluid scale:** every size is rem; the root tracks the viewport (`global.css`, "Fluid scale"). Desktop is designed at
  1440 x 800 = 16px and follows the tighter of width and height, so 13" laptops and 27" monitors show the same
  composition. Phones keep a near-fixed root. `--header-h` is rem, so scripts measure `.site-header` instead.
- **Hero:** headline owns columns 1-8, the bottle owns 9-12 (its own lane). Headline size = min(column fit, height fit);
  the widest line ("Every sauce") measures 5.75em. Mobile stacks headline, bottle, intro.
- **Mobile chrome:** top bar is the wordmark only; Shop / Scale / Infrared / Menu / Cart live in a floating bottom dock
  (`.header-tools` restyled under 820px, same elements, so all JS bindings are unchanged). Cart is a bottom sheet.
  `--dock-space` reserves room for the dock. Scrolled header is frosted (blur on `::before` only: a backdrop-filter on
  the header itself would capture the fixed dock).
- **Lens:** rests on the bottle's shoulder, radius clamped to the bottle's lane and the screen; scans down the bottle on
  arrival. Readout tag flips left near the screen edge.
- **Numerals:** temperatures `.temp` (Martian Mono light), prices `.num` (Host Grotesk, tabular). Kalnia figures were
  hard to read. Small text colours lifted to AA; mono labels 12px.
- **Infrared:** two paths in `thermal.ts`. Inside the lens (and the flip) = full thermal replacement. Per-object IR
  (spectrum ghosts, header toggle) = graded: ramp(heat) x lit luminance, so labels, sauce and glass detail survive.
  Both pass through `irKnee` so nothing clips to white.
- **Wax drips:** were wound inside-out (looked like hollow ribbons). Now outward, start inside the skirt, monotonic fillet.
- **Ingredients** (`gl/ingredients/`): procedural models of every sauce's lead ingredients from one sweep generator;
  `swarm.ts` eases them to per-section targets (that easing is the travel), plus drift, spin and cursor push. Targets
  are always clamped to the bottle's lane / stage, never over copy. Lookbook: `/dev/ingredients`.
- **Liquid moment** (`gl/splash.ts`): a Scotch bonnet drops into a dish of sauce in the process section; crown, cavity,
  Worthington jet and droplets, scrubbed by scroll. Height field in the vertex shader with analytic normals.
- `stage.awake`: pages register reasons to keep rendering when no bottle is moving (ingredients, splash).
- Review tools: `scripts/sizes.mjs` (9 viewports, `--ir`, `.sel@offset`), `scripts/sheet.mjs`, `scripts/flow-mobile.mjs`.

## Designer round 2 (2026-11-30)

- **Rule: no 3D object over text, at any scroll position.** Enforced by `scripts/overlap-audit.mjs`: per scroll step it
  renders only the 3D objects (backdrop and contact shadows hidden), reads the pixels back and tests them against the
  real line boxes of every visible text node (occluded text skipped). `--moving` also samples 160 ms after each jump.
  Run it after any choreography change.
- **Motion model that makes the rule hold:** objects inherit their target's frame-to-frame motion exactly (director,
  swarm, lens), so nothing trails a scrolling box; easing only smooths real layout changes. Sections claim bottles
  through zones (`director.enter`): no bottle or ingredient ever travels visibly from one section's layout to another;
  it shrinks quickly where it is and grows in at the new spot. The flip on desktop is the one adopted journey.
- **Flavour section = shelf + stage.** Each bottle stands small on its own temperature-bar segment; the active one rises
  into the stage with four large ingredients in a composed still life (`COMP` in `home.ts`). One bottle moves at a time
  (`liftOf`). Phones: no shelf, the others fold into their segment.
- **After 99°:** White Hot returns to its slot, the shelf folds into the bar hottest first, Afterglow re-appears in the
  dip (zone hand-off). Replaces the old scatter.
- **Dip:** one phase table (invert < 0.18 < dip < 0.46 < lift and run < 0.8 < set) drives bottle, pot, wax and the step
  list from the same eased progress (`dipView`).
- **Lens:** scans down the bottle at full size, then rests beside it (edge just clear of the glass), readout below the
  ring reading "Move to read" / "Drag to read". Closes when the bottle's box is mostly off screen.
- **Labels face forward** at rest in the shop, line-ups and product views; turning only on hover / drag, easing back.
  Product page big reading moved from behind the bottle into the info column (`.pdp__reading`).
- **Sauce:** opaque purée shader (colour drift, flakes, pale seeds, low glow) shared by bottles, splash pool and drops.

## Heat response (2026-11-30), live

The pour prototype was built, reviewed and then **removed at the client's request** (pour.ts, /dev/pour and the stage
wash are gone). Heat response is part of the site, no flag. Prototype page: `/dev/heat` (18 / 63 / 99; `?deg=NN`).

- `gl/fx/heat.ts`: `hazeFor` / `embersFor` map a reading to strength: 0 at 18, subtle by 63, full at 99 (embers only
  above ~85). High tier: refractive haze (copies the finished frame's region via `stage.post`). Other tiers: the same
  plume as light in the main scene (no copy, no extra render call). Embers: up to 12 additive points from the neck
  and cap, killed at the stage's ceiling and sides. Lite tier (no WebGL): static CSS glow behind each still, by reading.
- Reduced motion: still haze, no embers. `FxGuard` (`gl/fx/guard.ts`) drops the haze to embers only when frames run
  slow (mean > 25 ms or p90 > 38 ms over 48 frames). State in `window.__ironbow.fx`.
- Cost (`scripts/fx-perf.mjs`, 390x844 DPR 3, 4x CPU throttle): 58.3 fps without heat vs 59.3 with, i.e. within
  run-to-run noise (about +/- 5 fps on this machine). `scripts/fx-check.mjs` checks 99 / 18 / reduced motion.

## Smoothing + splatter (2026-11-30)

- Flavour section motion: transitions span `smooth(0.12, 0.88)` of the scroll between flavours (was 0.25-0.75), and
  the 3D side follows `av`, the flavour index eased in time (k 3.2); text highlighting still uses the raw `a`.
  `scripts/fx-smooth.mjs` (real wheel notches): rise 16 -> 33 frames, largest one-frame jump 8.8% -> 3.6%.
- Splatter marks (`client/ui/splatter.ts`): procedural SVG splats placed on the page around the dish and on the
  corners of the step numerals, appearing in step with the 3D splash's progress (reversible). Always on (part of the
  approved splash). `scripts/splat-check.mjs` checks no mark touches text other than the numerals.

## How to resume

1. `npm install`
2. `npm run dev` (http://localhost:4321). Look-dev harness at `/dev/bottle`.
3. `npm run build && npm run preview` for production checks.
4. Review loop: `node scripts/screens.mjs / home --at=0,0.1,0.3 [--mobile]`, then `node scripts/flow.mjs`.
   In Git Bash, prefix with `MSYS_NO_PATHCONV=1` so `/` is not rewritten to a Windows path.

## Architecture map

- `src/data/products.ts`: the catalogue (single source of truth for pages, cart and 3D labels)
- `src/pages/*`: static routes. `src/layouts/Base.astro` holds the persistent chrome and the canvas.
- `src/client/main.ts`: boot, tiering, code-split WebGL, router hooks
- `src/client/gl/stage.ts`: one renderer for the whole visit. `director.ts`: bottles ease to targets set by page rigs.
- `src/client/gl/bottle/*`: geometry, labels (canvas), materials. `thermal.ts`: IR patch for any material.
- `src/client/pages/*`: one module per page (DOM behaviour + its 3D rig)
- `src/client/lens.ts`: thermal lens + HUD. `src/client/cart/*`: store + drawer UI.

## Decisions log

- **Stack:** Astro static + persistent client bundle (Three.js, GSAP, Lenis) + custom PJAX router.
- **No Blender installed.** All 3D is procedural (revolved profiles, generated wax geometry, canvas labels).
  Blender would only add an offline Cycles still pass; the stills are baked from the real-time scene instead.
- **Glass without transmission:** premultiplied output (reflection + fresnel alpha). Never set
  `material.premultipliedAlpha` on it: three multiplies RGB by alpha again and kills reflections.
- **Studio env is generated** (`env.ts`): dark room + strip softboxes. A bright room made glass read as chrome.
- **IR backdrop renders in the opaque pass** (renderOrder -1000, transparent false) so objects draw over it.
- **Layering:** canvas (z 1) sits above page content; `.above` lifts IR sections' text over it.
  The spectrum section uses `isolation: isolate` so its sticky mobile stage can mask scrolling steps.
- **`[hidden]` is forced to `display: none !important`** globally; component `display: grid` rules were overriding it.
- **Perf:** no per-frame layout reads after DOM writes (lens HUD writes transforms only, readout text at ~7 Hz),
  shader precompile in idle time after all bottles exist, adaptive pixel ratio.
- **Python edits on Windows must pass `encoding='utf-8'`** (one file was once written as cp1252 and broke the build).

## Ideas for a next pass

- Wax seal: fatter teardrop tips and a stamped mark on the top.
- Parametric chilli models (Fresno, morita, habanero, bonnet, Reaper) orbiting the active bottle in the spectrum.
- In infrared, the empty neck above the sauce can read slightly dark on some bottles.
- Optional Cycles pass for print-quality stills if Blender is installed.
