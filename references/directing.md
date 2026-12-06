# Directing a pixel action film (what made the PX01 promo work)

These came from real notes on the King vs Dragon promo: v1 was "too slow", v2 had "the dragon barely moving",
v3 got approved. Apply them from the first draft.

## Pace
- **Something changes every beat**: fast = every 0.5 s, middle = every 1 s, slow = every 2 s. A change is a hit,
  a pose change, a camera jump, a flash, a new effect or a side swap. No beat holds longer than its slot.
- **Big-to-small rhythm**: wide, wide, close on the impact, wide again. Wide shots carry the movement, close shots carry
  the hits.
- End on the hero image (pose, light, title space) for the last ~1 s, so the clip can loop or cut to a logo.

## Movement
- **Every character moves the whole time.** Bodies travel (step, lunge, pounce, fly, dive, get knocked back and skid),
  and even "standing" characters keep their head, neck, tail, cape and wings alive (small sin wobbles quantised to
  12 fps: `tq = Math.floor(t * 12) / 12`). `tools/motion_check.mjs` flags any half second under 25 px of travel.
- **Feet must match travel**: when a walker moves, drive its step phase from distance (`step = x / 22`), not from time,
  or the feet slide.
- **Swap sides 3-5 times** in a fight (pounce over, slide under, fly across, roll under, throw over). Flip the facing
  on the frame where the bodies cross, and hide the flip with dust, a flash, a shake or a punch-in.
- **Knockback on every hit**: the one who is hit travels 15-40 px away and skids; the hitter recoils a little.
- **Jumps are arcs**, added on top of the keys: `lift += 4u(1-u) * height` (see `arcAt` in the example). Keep x easing
  smooth through the jump so the body does not stop in mid-air.
- Pose keys snap on the release frame (`"snap"`), ease out of wind-ups (`"out"`), run linear through dashes (`"line"`).

## Impact
- **Hit-stop**: hold the action 0.06-0.12 s on each big contact (HOLDS), while the camera shakes (SHAKES).
- **Punch-in**: scale the camera x1.45 for ~5 frames on each impact.
- **White flash** of the hit body for 2-3 frames (`flash: 1`), a 1-2 frame screen flash only on the biggest moments.
- Sparks (`drawHit`), rubble (`drawRubble`) and dust (`drawDownwash`) at the contact point and at every landing.
- After-images (`ghosts`) on dashes, in the hero's energy colour.

## Camera
- Track the midpoint of the fighters and zoom so both fit (`s = OUT_W / (distance * 1.3 + 200)`, clamped). Smooth by
  averaging their positions at t, t-0.08, t-0.16.
- Set framings (SHOTS) only for story moments: the reveal, a close-up of the eyes, the power-up, the ending.
- **Portrait 9:16**: zoom about 1.2x tighter than landscape and keep the floor in the lower third. Check portrait
  stills specially: fighters spread wide fall off the sides, so move them closer or zoom out on those beats.

## Light
- A dark scene with ambient light (0.6-0.8) and strong additive light from effects reads best. Lightning flashes lift
  the whole frame for 1-2 frames. The ending can go black with the hero lit only by his own light.

## Sound (cues.json)
- Every hit on screen = a sound on that exact time. Whooshes start 0.05 s before the move.
- Fast films: drums double up over the last third (`build: true`) and cut dead on the last big moment (`cut`).
- Voice-over lines land between hits, not on them; the beat ducks under the voice automatically.

## Checks before showing anyone
1. Stills sheet of 12-16 moments: is every hit readable, is anything cut off, does the fire point the right way?
2. `node tools/motion_check.mjs`: travel, swaps, in-view.
3. `npx hyperframes check`.
4. Under ~60 ms per frame in `stills.mjs` output, so the live preview stays smooth.
