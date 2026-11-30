# Ironbow: concept store

A concept ecommerce site for **Ironbow**, a fictional small-batch hot sauce brand.
Portfolio work by Adrocity Studios. Nothing is for sale; the checkout is a clearly marked demo.

- Concept and art direction: [CONCEPT.md](CONCEPT.md)
- Case study: [CASE_STUDY.md](CASE_STUDY.md)
- Fonts, libraries and licences: [CREDITS.md](CREDITS.md)
- Build log and resume notes: [PROGRESS.md](PROGRESS.md)

## Stack

Astro (static HTML for every route) + one client bundle: Three.js for the real-time 3D,
GSAP for UI motion, Lenis for smooth scrolling, and a small PJAX router so the WebGL canvas
survives page changes. No UI framework, no component library.

## Run it locally

Requires Node 22.23.4 or newer (Astro 7). Vercel: set Node 22.x or 24.x in Project Settings if the default is older.

```bash
npm install
npm run dev          # http://localhost:4321
```

Production build and preview:

```bash
npm run build        # outputs static files to dist/
npm run preview      # http://localhost:4321, serves dist/
```

Useful URL flags while testing:

| Flag | Effect |
|---|---|
| `?lite` | Force the no-WebGL fallback (pre-rendered stills, CSS motion only) |
| `?tier=low` / `?tier=high` | Force a WebGL quality tier |
| `/dev/bottle` | Bottle look-dev harness (dev server only, stripped from builds). Params: `sku`, `scale`, `rot`, `tilt`, `ir=1`, `lens=x,y,r`, `bg=hex` |

## Tooling scripts

All use Playwright with the system Chrome channel; run them while `npm run dev` (port 4321)
or `npm run preview` is serving. Set `BASE` to point at a different server.

| Command | What it does |
|---|---|
| `npm run stills` | Re-bakes product stills in `public/stills` from the live 3D scene (dev server) |
| `node scripts/og.mjs` | Rebuilds the share image `public/og/ironbow.jpg` |
| `node scripts/screens.mjs <path> <name> [--mobile] [--at=0,0.5,#id] [--cart]` | Design-review screenshots into `screens/` |
| `node scripts/flow.mjs` | End-to-end check: add to cart, filters, PJAX navigation, drawer, back button, persistence, demo checkout, 404 status |
| `node scripts/perf.mjs [--mobile] [--throttle=4]` | Frame-rate check while scrolling the home page |
| `npm run lint:copy` | Fails if any em or en dash appears in copy or built pages |
| `python scripts/build-logo.py <Kalnia-VF.ttf> <outDir>` | Regenerates the wordmark SVGs (needs `pip install fonttools`) |

## Deploy to Vercel

The site is fully static; no adapter or server functions are needed. `vercel.json` sets the
build command, output directory, trailing slashes and long-lived caching for hashed assets
and fonts. Vercel serves `dist/404.html` with a real 404 status for unknown routes.

**Option A: Git (recommended)**

1. Create a repository and push this folder (`git init`, commit, push to GitHub, GitLab or Bitbucket).
2. In Vercel, choose **Add New > Project** and import the repository.
3. Vercel detects Astro. Leave the defaults: build `npm run build`, output `dist`.
4. Deploy. Every push to the main branch redeploys; pull requests get preview URLs.

**Option B: Vercel CLI**

```bash
npm i -g vercel
vercel login
vercel            # first run links the project and makes a preview deployment
vercel --prod     # production deployment
```

After the first deploy, update `site` in `astro.config.mjs` and the `Sitemap:` line in
`public/robots.txt` to the real domain so canonical URLs, Open Graph tags and the sitemap
point at the right place, then redeploy.

## Accessibility and performance notes

- Three device tiers chosen at boot (`src/client/tier.ts`): **lite** (no WebGL; stills),
  **low** (standard materials, capped resolution) and **high** (physical materials, full-size
  labels). An FPS watchdog lowers the render resolution if frames drop below about 45 FPS.
- `prefers-reduced-motion`: native scrolling, no scroll-scrubbed camera moves, the infrared
  flip becomes a dissolve, the wax dip shows the finished seal.
- Keyboard: skip link, visible focus, focus trap in the cart drawer and mobile menu, arrow
  keys rotate the product viewer, all spectrum content is reachable without the 3D.
- Shopping is never blocked: add-to-cart works mid-animation, header and cart are always
  reachable, the loader is about a second and only on first visit.
