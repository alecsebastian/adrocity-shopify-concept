# Ironbow: case study

*Concept project by Adrocity Studios. Brand, product and store are fictional.*

## The brief

Build an ecommerce concept for a small-batch hot sauce brand that could stand next to award
winners: real-time 3D at the centre of the story, a signature moment worth screen recording,
and a store that still works for someone on an old phone who just wants to buy a bottle.

## The idea

Hot sauce brands *tell* you how hot they are, with chilli icons, skulls and flames. We
wanted one that *shows* you.

Thermal cameras turn heat into colour, and most of them use the same colour map, called
**ironbow**: black, violet, magenta, red, orange, amber, white. That became the brand name and
the entire system. Five sauces sit at five points on the scale, from Cold Open (18°, violet)
to White Hot (99°, white). The wax seal, label band, page colour and the 3D rendering all come
from the same map. The hottest sauce wears white wax, because hotter than red is white.

Each label carries a **heat signature**: a contour plot generated from a seeded noise field and
coloured on the ironbow scale. The labels are generative, but every one belongs to the system.

## Signature moments

1. **The lens.** On the home page, the cursor is a thermal scope. Inside it the bottle and the
   room render in infrared, with a live reading (63.2° on Red Shift, 21.4° for the ambient room).
   On touch devices the lens drifts on its own and follows a finger.
2. **The flip.** Scroll, and the lens dilates from the bottle to fill the screen. The world
   turns thermal, the other four bottles rise glowing in their heat colours, then the lens
   closes and Red Shift resolves back into visible light at the top of the bow.
3. **The bow.** The spectrum section arranges the five bottles on an arch. The active reading
   stands at the top in visible light; the others wait on the arch as thermal ghosts.
4. **The dip.** A scroll-scrubbed wax seal. The bottle inverts, plunges into a stoneware pot of
   molten wax that ripples where it breaks the surface, lifts out and turns upright as the
   drips run.
5. **Travelling objects.** The same five bottle objects persist for the whole visit. Hover a
   shop card and its bottle turns and reads in infrared; click it and that bottle flies into
   the product page viewer, because the canvas never reloads.

## Craft details

- **The bottle is built, not modelled.** Revolved profiles in Three.js: a 150 ml woozy with real
  wall thickness, a clear base and a profile measured from a product reference shot. The wax seal is
  generated geometry with seeded drips, so no two bottles share a seal.
- **Glass without the expensive pass.** A custom shader outputs premultiplied colour: reflections
  in RGB, a fresnel term in alpha. That gives thin flint glass with dark edges and crisp studio
  strip highlights, cheap enough for phones.
- **Labels with real materials.** One canvas layout is painted twice: once in colour, once as a
  packed mask (bump, roughness, metalness). Paper reads matte, ink slightly glossy, and the copper
  foil reading actually catches the light.
- **Thermal shading in one pass.** Every material carries a heat value. A screen-space lens
  decides per pixel whether you see the lit result or the infrared reading, so the full-screen flip
  costs a few shader instructions, not a second render. In infrared, label ink reads as a
  different emissivity, so the typography stays legible, as it would on a real camera.
- **A generated studio.** The environment light is a dark room with strip softboxes, built and
  prefiltered at runtime. No HDRI download.

## Store

Home, shop (heat filter and sort), six product pages, cart drawer plus full cart page (persists in
localStorage, syncs across tabs), a three-step **demo checkout** that has no fields for personal
data and says so on every step, About, and a 404 that "reads 0°". Every route is real static HTML
for SEO and no-JS visitors; in-site navigation swaps only the page content.

## Performance and access

| Test (Intel UHD 620 laptop, headless Chrome) | Result |
|---|---|
| Desktop home scroll, auto tier | about 65 FPS |
| Phone emulation, home scroll | about 98 FPS |
| Phone emulation with 4x CPU throttle | 40 to 60 FPS |
| Lite tier JavaScript | about 45 KB gzipped (three.js never loads) |

Getting there meant removing per-frame layout thrash (the lens HUD now only writes transforms),
code-splitting WebGL out of the lite tier and precompiling shaders in idle time. Reduced motion,
keyboard navigation and a no-WebGL tier were designed alongside the 3D, not after it.

## Honesty

No reviews, press logos or sales numbers, because there are none. The footer says "Concept project
by Adrocity Studios", the labels say "Concept product. Not for sale.", and the checkout says it
is a demo before you press anything.
