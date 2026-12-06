// Play ANY pixelfx effect inside a film as a pure function of its age (so HyperFrames can seek anywhere).
// playFx(frame, mod, x, y, age, { flip, angle, seed, palette, light, scale, key, ...the effect's options })
//   mod: an effect module, e.g.  import * as frostNova from "../lib/pixelfx/fx/ice/frost-nova.js";
//   age: seconds since the effect started (negative or past its end draws nothing, except loops).
// Pure effects (draw(p,t,o)) are drawn at their age directly. Simulated ones (create(o)) are replayed from 0 at 120 Hz
// (cached per `key`, rebuilt when the film seeks backwards), so they stay deterministic.
import { painterFor, resolveOptions } from "../lib/pixelfx/core/index.js";

const sims = new Map();
export function playFx(frame, mod, x, y, age, o = {}) {
  const meta = mod.meta ?? {}, D = meta.duration ?? 1;
  if (age < 0 || (!meta.loop && age > D)) return false;
  const opts = resolveOptions(meta, o);
  let impl = mod, tt = meta.loop ? age % D : Math.min(age, D);
  if (mod.create) {
    const key = o.key ?? mod;
    let s = sims.get(key);
    if (!s || s.t > age + 1e-6) { s = { impl: mod.create(opts), t: 0 }; sims.set(key, s); }
    while (s.t < age - 1e-6) { const dt = Math.min(1 / 120, age - s.t); s.impl.update?.(dt, opts); s.t += dt; }
    impl = s.impl;
  }
  const p = painterFor(frame);
  p.place(x, y, !!o.flip, o.angle ?? 0);
  p.lightK = o.light ?? 1;
  if (impl.drawBack) { p.layer = "back"; impl.drawBack(p, tt, opts); }
  p.layer = "front";
  impl.draw(p, tt, opts);
  return true;
}
