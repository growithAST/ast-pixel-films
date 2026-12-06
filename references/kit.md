# The kit (template/scene + lib/pixelfx)

World coordinates: x to the right, y up is negative, the floor is y = 0. A frame (`createFrame(w, h)`) has `ox, oy`
(its top-left in world pixels), `color` (ABGR uint32) and `light` (additive). `renderFrame(t)` sets `ox/oy` from the
camera; everything draws in world pixels.

## hero.js
`drawHero(frame, X, Y, pose, o)` -> anchors `{ hand, tip, elbow, head, chest, toe, feet, P(jointName), S }`
- `o.look`: `"king" | "ninja" | "wizard" | "samurai" | "ranger"` or your own object (same shape as `LOOKS` entries:
  `colors` for rig letters A-G, J, m, k; `cape` ramp or null; `head` crown | wizard | band | horns | none).
- `o.flip` faces left. `o.t` (cape ripple, headband), `o.flow` 0..1 (cape streams back), `o.ghosts`
  `[{ pose, k, flip }]` + `o.ghostC`, `o.ghostK` (after-images as light), `o.flash`, `o.dark`, `o.eye` (visor colour),
  `o.crown: false` (no headgear), `o.singe` (char on the arm).
- Pose fields (pixelfx rig): `x, y, crouch, lean, turn, fx, fy` (front hand), `bx, by` (back hand), `ffx, ffy, fbx, fby`
  (feet), `weapon` ("sword" | none), `sa` (blade angle), `two` (two-handed), `ghost` (our flag for after-images).
  Presets in the example: GUARD, RAISED, LOW, CUT, DOWN, KNEEL, DASH, AIR, AIRCUT, BLOCK, JAWS, ROLL.
- `poseAt(keys, t)` interpolates `[time, pose, ease]` keys on 12 fps steps; ease: "snap" | "out" | "in" | "line".
- `drawCrown(frame, x, y)` draws the crown alone (knocked off, rolling). `addLight(frame, x, y, colour, k)`.

## dragon.js (our own design)
`drawDragon(frame, X, Y, flip, pose, t)` -> `{ mouth, mouthDir, chest, belly, eye, head, wingTip, body }`
Pose (`DRAGON_POSE`): `lift` (height, negative = slumped), `rear` (-0.5 lunge .. 0.85 rear up), `neck`, `head`, `jaw`
0..1, `wing` -1..1 (beat angle), `spread`, `tuck` (legs in), `tail` (phase), `tailFwd` (tail sweep), `step` (walk phase),
`eyes` 0/1, `flash`. About 90 px long; faces right unless `flip`.
To make a new creature, copy dragon.js: a few `Layer`s (far limbs, body, near limbs, top), shapes with ramps, outline,
stamp back to front, return anchors.

## arena.js (storm arena at night)
`drawBackdrop(frame, t, cam, storm 0..1)`, `drawPillars(frame, t, cam)` (burning pillars),
`drawFloor(frame, t, cam, scorches [{ x, r, k, heat }])`, `drawAsh(frame, t, cam, density, wind)`.
For other places write a new backdrop file in the same way (parallax = world x times 0.3-0.6), or use pixelfx
`backdrop(kind, w, h, groundY)` (dark | ground | sky | light | black) as a quick base.

## fx.js (fight effects, all pure functions of age)
`drawBreath(frame, mouth, dir, age, dur, k, seed, { stop, hole })` fire breath (stops at a distance / parts round a hole),
`drawInhale`, `drawHit(frame, at, age, dir, seed, big)` sparks + ring, `drawDownwash(frame, x, age, dur, k)` dust sheet,
`drawSmokeBank`, `drawLimbFire`, `drawPuffs`, `drawNostrilSmoke`, `drawBolt(frame, x0, y0, x1, y1, seed, k, s, hero, forks)`,
`drawArcs(frame, points, t, k, n, seed)` crackle between body points, `drawAura(frame, at, t, k, r)`,
`drawSlashArc(frame, cx, cy, R, a0, a1, age, dur)`, `drawRubble(frame, x, age, n, seed, k)`.
Facing left: mirror angles with `Math.PI - a`.

## play.js: any of the 244 pixelfx effects
```js
import { playFx } from "./play.js";
import * as frostNova from "../lib/pixelfx/fx/ice/frost-nova.js";
playFx(frame, frostNova, x, y, t - startTime, { seed: 3, flip, angle, palette: [...], light: 0.8, key: "nova1" });
```
Find effects with `ls lib/pixelfx/fx/<category>` (arcane critters explosions fire holy ice impacts lightning melee moves
nature pickups projectiles scifi shadow spawn status transitions ui water weather) and read the top of the file for its
`meta.options`, `duration` and `loop`. Directional effects face right and stand on y = 0. Give simulated effects a
unique `key` per use.

## raster.js (drawing new things)
`new Layer(w, h, ox, oy)`: `clear()`, `set/get`, `ellipse(cx, cy, rx, ry, ang, fn(u, v, x, y))`, `poly(points, fn)`,
`capsule(x0, y0, x1, y1, r0, r1, fn(s, d))`, `line`, `outline(ink)`, `stamp(frame, X, Y, flip, tint)`.
Colours: `ramp([...hex])` + `step(ramp, level)` for hard light steps, `bayer` for dithering.

## Composite (rgbaAt)
colour x ambient + light + flash, written into an RGBA array at the frame's own size; index.html scales it up with
`image-rendering: pixelated`. Keep `renderFrame` free of randomness that is not seeded and of state carried between frames.

## Pixel size
`CFG.PIXEL` in `scene/config.js` (set by `new_film.mjs --pixel`): 1 = chunky, 0.75 = medium (default), 0.5 = fine.
`renderFrame` multiplies the camera scale by it, so every shot keeps its framing logic; smaller pixels show more world
and make characters smaller on screen. Fine (0.5) roughly doubles the work per frame.

## Fine fighters (CFG.DETAIL, default 3)
The world and every effect are drawn at the pixel size above; the fighters are drawn on their own detail frame with
`CFG.DETAIL` x more pixels each way, so they look smooth and crisp at the same size on screen. In `renderFrame`:
draw the sky, ground and behind-effects into the frame, then `const S = splitForFighters(f, CFG.DETAIL)`, draw fighters
into `S.detail` (drawHero, drawBeast, drawDragon, drawMonkey, drawCrown all read `frame.z`), and keep drawing effects into
`S.front`. Return `{ frame: S.front, back: f, detail: S.detail, ... }`; in `rgbaAt` start from `mergeLayers(r)` (see
`scene/compose.js`). Anchors (hands, mouth, horn...) stay in world units, so every effect still lands right.
- `Layer` (raster.js) takes a detail k: shapes take world coordinates, callbacks get world x, y, `set` paints a k x k
  block, outlines are `round(k / 2)` pixels (change with `setOutline`).
- The hero is drawn by `scene/rigK.js`, a copy of pixelfx's rig with a detail scale (the vendored lib stays unchanged).
- See-through effects in front (smoke, dust) are blended over the fighters by `mergeLayers`. Draw your own see-through
  shapes with `p.blendPx` (a real blend), not with a faded `poly` (a dither pattern looks like a mesh over fine pixels).
- Cost: 3x is about 1.3-2x the time per frame of 1x (a big dragon is the slowest); renders stay around a minute.

## physics.js (real debris, baked with Rapier)
`drawPhysics(frame, ta, only?)` draws every body baked by `scripts/physics_bake.mjs` into `scene/baked/physics.js`:
rocks / ice / wood as lit, rotating pixel polygons that settle on the floor; snow, embers, sparks, petals and stars as
glowing points that fade by `life`. `only` takes a kind or a list, to draw some kinds behind the fighters and the rest
in front. `setPhysicsLook(kind, colours)` recolours a kind ([dark, mid, light] per variant).
Fighter colliders follow `track(t).actors` (`hidden: true` removes one); `up` leaves room for legs so debris rolls
under bellies. Heavy pieces pass through fighters for `ghost` seconds (0.12) so a burst from inside a body does not
explode. Keep it to ~350 bodies per film (about 350 KB baked).

## beast.js, monkey.js, wilds.js
`drawBeast(frame, X, Y, kind, pose, t)`: tiger, wolf, unicorn on IK legs (pose: lift rear crouch run step air stretch
neck head jaw tail tailUp eyes flash tint flip); returns anchors (mouth head eye chest body horn paw hip sh tailTip).
`drawMonkey(frame, X, Y, q, o)`: the hero rig as a monkey with ears, tail and `WEAPONS.staff` (`q.staffK` = length).
`wilds.js`: `PLACES.snow` / `PLACES.dusk`, `drawSky`, `drawGround`, `drawWeather(frame, t, cam, kind, density, wind)`.
