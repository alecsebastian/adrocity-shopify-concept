# IRONBOW: concept and art direction

A concept ecommerce build by Adrocity Studios. Ironbow is a fictional small-batch hot sauce brand.
Everything here (name, identity, packaging, flavours, copy) is invented for this project.

---

## 1. The idea in one line

**Every sauce has a heat signature.**

Most hot sauce brands *tell* you how hot they are with chilli icons, skulls and flames.
Ironbow *shows* you. The whole brand is built on thermal imaging: the way an infrared camera
turns invisible heat into colour.

"Ironbow" is the real name of the colour map most thermal cameras use to display heat:
black, then violet, magenta, red, orange, amber and finally white at the hottest point.
The five sauces sit at five points on that scale. Their wax seals, labels and the colour of
the site around them all come from it. The colour system *is* the heat scale, so the
brand stays systematic instead of decorative.

### Origin story (fictional)

Ironbow started in a rented kitchen when a heating engineer pointed a thermal camera at a pan
of fermenting habaneros and saw them glowing on the screen. The camera never left the kitchen.
Every batch is still "read" before it is bottled, and each sauce is named for its reading.

---

## 2. Brand

| | |
|---|---|
| Name | **Ironbow** |
| Descriptor | Small-batch fermented hot sauce |
| Line | Every sauce has a heat signature. |
| Voice | Dry, precise, warm. Instrument language (readings, calibrate, signature) used with a cook's appetite. Short sentences. Never shouty, no flame emoji energy. |
| Copy rules | No em dashes. No invented reviews, press, awards or sales numbers. Scoville values are labelled as estimates. |

### Logo

A wordmark set in Kalnia Bold with custom spacing, where the first **O** becomes an isotherm:
five concentric rings, like a hotspot on a thermal screen. The five rings stand for the five
sauces. The rings also work alone as the brand mark (favicon, wax seal stamp, loader).

### The lineup (the Ironbow scale)

| No. | Sauce | Reading | Heat | Lead chilli | Colour (wax and label band) |
|---|---|---|---|---|---|
| 1 | **Cold Open** | 18° | 1/5 | Fermented Fresno, hibiscus, blood orange, wildflower honey | Violet `#5B2A86` |
| 2 | **Smoke Signal** | 41° | 2/5 | Chipotle morita, black garlic, cold brew coffee, molasses | Magenta `#A3246E` |
| 3 | **Red Shift** | 63° | 3/5 | Fermented red habanero, roasted tomato, garlic, cider vinegar | Ember red `#E0412B` |
| 4 | **Afterglow** | 82° | 4/5 | Scotch bonnet, charred pineapple, turmeric, toasted mustard seed | Amber `#F2A01E` |
| 5 | **White Hot** | 99° | 5/5 | Carolina Reaper, black lime, umeboshi plum, smoked salt | White `#F6F1E6` |
| Set | **The Full Spectrum** | 18° to 99° | all | All five in a gift box | Full scale |

The inversion matters: the hottest sauce is **white**, not black or red. Hotter than red is
white hot. It is the one design decision people remember.

### Packaging

- **Bottle:** 150 ml flint glass woozy (the classic hot sauce shape) with
  a thin clear base. (An embossed-ring shoulder was dropped to match the product reference shot.)
- **Seal:** every cap is hand dipped in wax the colour of its reading, with real drips.
  Wax is the small-batch tell, and it lets the lineup read as a spectrum on the shelf.
- **Label:** uncoated cream stock, letterpress-style black print, copper foil sauce number.
  The hero of each label is that sauce's **heat signature**: a contour plot (isotherms)
  generated from a seeded noise field and coloured on the ironbow scale. Each one is unique,
  so the labels are generative but systematic.
- **Neck band:** a slim band with the reading (e.g. `63°`) in mono type.

---

## 3. Art direction: "Visible / Infrared"

The site alternates between two states of the same world.

**Visible light** is the daytime kitchen: bone paper (`#EEE7DC`), warm ink (`#16110F`),
soft studio light on glass, editorial typography. Calm, premium, tactile.

**Infrared** is the same scene seen through the thermal camera: cold violet-black
(`#0B0713`), heat rendered in the ironbow scale, mono instrument readouts, contour lines,
fine sensor grain. Colour only appears where there is heat.

The switch between the two is the core motion idea. A lens reveals infrared locally, then
the lens dilates and the whole world flips.

### Typography (all SIL Open Font License, self-hosted)

- **Kalnia** (display): a high-contrast didone with extreme light and bold weights. Light for
  big statements, Bold for readings and numbers. Feels like a premium label, not a startup.
- **Martian Mono** (instrument): readings, labels, buttons, HUD. Narrow width setting.
- **Host Grotesk** (body): quiet, legible, slightly characterful.

Rules: big type is set Kalnia Light with tight leading. Numbers are always Kalnia Bold.
Anything the "camera" says is Martian Mono, uppercase, tracked. Body stays at 16 to 18 px.

### Colour

| Token | Hex | Use |
|---|---|---|
| bone | `#EEE7DC` | visible-light background |
| paper | `#F6F1E6` | cards, label stock |
| ink | `#16110F` | type in visible light |
| night | `#0B0713` | infrared background |
| ash | `#B9AFA4` | secondary text |
| ironbow LUT | black, `#1C0B3A`, `#5B2A86`, `#A3246E`, `#E0412B`, `#F2A01E`, `#FFE9A8`, white | heat only |

### Motif kit

- Isotherm contour lines (from the labels) used as section dividers and hover states.
- A crosshair reticle and reading readout (the camera HUD).
- The five rings.
- Sensor grain and a faint scanline in infrared sections only.

No stock photography. Every image on the site is either real-time 3D or rendered from the
same 3D scene.

---

## 4. 3D direction

Real-time Three.js. The bottle is the protagonist and is built properly:

- **Glass:** revolved profile measured from the reference shot, real wall thickness, a custom
  thin-glass shader (fresnel-weighted reflections over what is behind, darker silhouette edges)
  so it reads as glass even on phones without expensive transmission.
- **Sauce:** inner volume with a meniscus and air gap in the neck, seeds and flakes in the
  texture, a soft "light passing through" glow at thin edges.
- **Label:** a canvas-generated texture per sauce with matching roughness and metalness maps,
  so paper is matte, ink is slightly glossy and copper foil actually catches light.
- **Wax seal:** generated geometry with per-bottle drip patterns (seeded), glossy wax shading.
- **Lighting:** a generated studio environment (strip softboxes, a warm kicker) prefiltered
  with PMREM, so the glass shows the long highlights of a product shoot.
- **Chillies:** parametric pepper models (Fresno, morita, habanero, Scotch bonnet, Reaper)
  built from spines, lobed cross sections and wrinkle noise. No primitives.
- **Thermal shading:** every material can be read through the "camera". A heat value per
  fragment (object temperature, form, slow convection noise) mapped through the ironbow
  LUT. White Hot glows white, Cold Open stays violet.

### Signature moments

1. **The lens (home hero).** The cursor is a thermal scope. Inside it, the bottle and the room
   are in infrared with a live reading. On touch, the lens drifts and follows your finger.
2. **The flip.** Scroll and the lens dilates to fill the screen. The world turns infrared and
   the five bottles ignite along an arc in their heat colours.
3. **The dip.** A scroll-scrubbed wax seal. The bottle lowers into molten wax, lifts out and the
   drips run and set.
4. **Travelling bottles.** The same 3D bottle moves from section to section, from the shop
   grid into the product page, and into the cart when you add it.

---

## 5. Experience map

| Page | Content | 3D role |
|---|---|---|
| Home | Hero lens, the flip, the spectrum (pinned arc, add to cart inline), the dip, process, full set, footer | protagonist |
| Shop | Heat filter, sort, cards with live bottles, quick add | one bottle per card |
| Product | Viewer (drag or arrow keys), infrared toggle, size, qty, add to cart, heat scale, ingredients, pairings, heat signature, related | hero object |
| Cart | Drawer everywhere plus a full page, persists in localStorage | thumbnails rendered from the 3D |
| Checkout | Clearly labelled demo. No payment, no personal data fields. Delivery speed choice and a demo confirmation | none |
| About | The camera story, the process, the scale explained | chillies |
| 404 | "No heat signature detected." A cold, empty infrared room | searching lens |

Navigation is a custom PJAX router: pages are real static HTML (good for SEO and for no-JS
visitors), but navigating keeps the WebGL canvas alive so objects can travel between pages.

---

## 6. Non-negotiables and how they are met

- **Mid-range phones:** one canvas, capped pixel ratio, adaptive quality (FPS watchdog lowers
  resolution and effects at runtime), geometry generated once and shared, no transmission pass.
- **Weak devices:** a "lite" tier with no WebGL at all. Products show pre-rendered stills made
  from the same 3D scene. Chosen automatically (no WebGL, low memory, Save-Data, slow GPU),
  and can be forced with `?lite`.
- **Reduced motion:** native scrolling, no scrubbed camera moves, crossfades instead of travel,
  lens off by default.
- **Keyboard:** skip link, real buttons and links, visible focus, focus trap in the cart drawer,
  arrow keys rotate the product viewer, spectrum is fully navigable with buttons.
- **Shopping never blocked:** every add-to-cart works mid animation, the header and cart are
  always reachable, the loader never exceeds about a second and never runs on later pages.
- **Honesty:** no reviews, press logos or sales figures. Demo checkout says so at every step.
- **Footer:** "Concept project by Adrocity Studios".
