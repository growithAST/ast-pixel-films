// Timed effects for the film, each a pure function of its age: fire breath that roars out and cuts off,
// spark bursts on a hit, dust kicked up by wingbeats, smoke banks, flames licking an arm.

import { createFrame, clearFrame, painterFor, resolveOptions, hex, mix, burst, cycle, rng, WHITE } from "../lib/pixelfx/core/index.js";
import * as fireBreath from "../lib/pixelfx/fx/fire/fire-breath.js";
import { firePuff, smokePuff, spark, ember, drift, soft } from "../lib/pixelfx/fx/fire/_lib.js";

const BREATH = resolveOptions(fireBreath.meta, {});
const H = [...BREATH.palette].reverse().map(hex); // hot first
const SPARKS = [hex("#ffffff"), hex("#fff3a6"), hex("#ffc23d"), hex("#c9281f")];
const EMB = ["#ffe26b", "#ffb347", "#f2561d", "#8a1f17"].map(hex);
const DUST = hex("#6b5246");
let tmp = null;

/**
 * Fire breath from `mouth` (world) toward world angle `dir`, `age` seconds after it starts, lasting `dur`.
 * It roars out from the lips (reach grows), holds, then the tail flies off as the jaws shut. k scales its size.
 */
export function drawBreath(frame, mouth, dir, age, dur, k = 1, seed = 6, opt = {}) {
  if (age < 0 || age > dur + 0.45) return;
  if (!tmp || tmp.w !== frame.w || tmp.h !== frame.h) tmp = createFrame(frame.w, frame.h, frame.ox, frame.oy);
  tmp.ox = frame.ox; tmp.oy = frame.oy;
  clearFrame(tmp);
  const p = painterFor(tmp);
  // the effect faces right; mirrored and turned so it points along dir
  const flip = Math.cos(dir) < 0, a = flip ? dir - Math.PI : dir;
  p.place(mouth[0], mouth[1], flip, a);
  p.lightK = 1;
  fireBreath.draw(p, age % fireBreath.meta.duration + 0.5, { ...BREATH, seed });
  const reach = Math.min(Math.min(1, age / 0.28) * 170 * k, opt.stop ?? Infinity), tail = age > dur ? ((age - dur) / 0.45) * 190 : 0;
  const { color: TC, light: TL, w, h } = tmp, C = frame.color, L = frame.light;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, c = TC[i], l = TL[i];
      if (!c && !l) continue;
      const d = Math.hypot(frame.ox + x - mouth[0], frame.oy + y - mouth[1]);
      if (d > reach || d < tail) continue;
      if (opt.hole && Math.hypot(frame.ox + x - opt.hole[0], frame.oy + y - opt.hole[1]) < opt.hole[2]) continue;
      if (c) {
        const ca = c >>> 24;
        if (ca === 255) C[i] = c;
        else {
          const f = ca / 255, b = C[i];
          const ch = (n) => Math.round(((c >>> n) & 255) * f + ((b >>> n) & 255) * (1 - f));
          C[i] = (255 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0);
        }
      }
      if (l) {
        const b = L[i], ch = (n) => Math.min(255, ((b >>> n) & 255) + ((l >>> n) & 255));
        L[i] = (255 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0);
      }
    }
}

/** Inhale: a hot glow gathering in the throat, motes streaking in. */
export function drawInhale(frame, at, age, dur) {
  if (age < 0 || age > dur) return;
  const p = painterFor(frame).place(0, 0), u = age / dur;
  p.glow(at[0], at[1], 6 + 18 * u, hex("#ff9a3a"), 0.25 + 0.55 * u);
  p.glow(at[0], at[1], 3 + 3 * u, hex("#fff3a6"), 0.5 * u);
  burst(14, 77, (r, i) => {
    const b = r.range(0, dur * 0.7), la = age - b, life = 0.3;
    if (la < 0 || la > life) return;
    const ang = r.range(0, 6.28), d0 = r.range(18, 34), d = d0 * (1 - la / life);
    const x = at[0] + Math.cos(ang) * d, y = at[1] + Math.sin(ang) * d;
    p.line(x, y, x + Math.cos(ang) * 3, y + Math.sin(ang) * 3, SPARKS[1]);
    p.glow(x, y, 3, SPARKS[2], 0.4);
  });
}

/** A hit: a white star and ring, sparks flung away from `dir`, embers falling. */
export function drawHit(frame, at, age, dir = 0, seed = 3, big = 1) {
  if (age < 0 || age > 1.2) return;
  const p = painterFor(frame).place(0, 0);
  if (age < 0.09) {
    const s = (1 - age / 0.09) * 11 * big;
    p.line(at[0] - s, at[1], at[0] + s, at[1], WHITE);
    p.line(at[0], at[1] - s * 0.8, at[0], at[1] + s * 0.8, WHITE);
    p.circle(at[0], at[1], 3 * big, WHITE);
    p.glow(at[0], at[1], 40 * big, hex("#ffd27a"), 1.1);
  }
  if (age < 0.3) p.ring(at[0], at[1], 4 + age * 90 * big, 1.2, mix(WHITE, SPARKS[2], age / 0.3), 1 - age / 0.3);
  p.glow(at[0], at[1], 24 * big, hex("#ff8a2a"), 0.5 * Math.max(0, 1 - age / 0.5));
  burst(Math.round(26 * big), seed, (r) => {
    const life = r.range(0.25, 0.7);
    if (age > life) return;
    const a = dir + r.range(-1.1, 1.1), v = r.range(120, 300);
    const [x, y, vx, vy] = drift(at[0], at[1], Math.cos(a) * v, Math.sin(a) * v - 40, age, 0, 427, 2.2, 2.2);
    spark(p, x, y, vx, vy, 1 - age / life, SPARKS);
  });
  burst(8, seed + 1, (r) => {
    const life = r.range(0.6, 1.1);
    if (age > life) return;
    const [x, y] = drift(at[0], at[1], r.range(-60, 60), r.range(-80, -20), age, 0, 160, 1.5, 1.5);
    ember(p, x, Math.min(y, -1), 1 - age / life, r.chance(0.3) ? 2 : 1, EMB, age * 30);
  });
}

/** Dust blown out along the floor from under beating wings, centred at x. */
export function drawDownwash(frame, x, age, dur, k = 1) {
  if (age < 0 || age > dur + 1.2) return;
  const p = painterFor(frame).place(0, 0);
  for (let i = 0; i < 26; i++) {
    const r = rng(91, i), born = r.range(0, dur), la = age - born, life = r.range(0.6, 1.1);
    if (la < 0 || la > life) continue;
    const side = i % 2 ? 1 : -1, [px, py] = drift(x + side * r.range(0, 10), -2, side * r.range(60, 140), -r.range(4, 24), la, 0, -8, 2, 2);
    smokePuff(p, px, py, 1 - la / life, r.range(3, 6) * k, DUST, false, 0.9);
  }
}

/** Banks of smoke left by the fire: soft, rolling, slowly drifting. layer: 0 behind the fighters, 1 in front. */
export function drawSmokeBank(frame, t, x0, x1, density, layer) {
  if (density <= 0) return;
  const p = painterFor(frame).place(0, 0);
  const n = layer ? 10 : 16;
  for (let i = 0; i < n; i++) {
    const r = rng(500 + layer, i), bx = x0 + (x1 - x0) * r.next(), by = layer ? r.range(-22, -2) : r.range(-50, -6);
    const sz = (layer ? r.range(10, 18) : r.range(12, 24)), drx = Math.sin(t * 0.4 + i) * 6 + t * r.range(2, 6), dry = Math.sin(t * 0.7 + i * 2) * 2;
    const c = layer ? hex("#3a2e34") : mix(hex("#4a3a3c"), hex("#7a4a30"), r.next() * 0.4);
    for (let j = 0; j < 4; j++) soft(p, bx + drx + (j - 1.5) * sz * 0.45, by + dry + Math.sin(i + j) * 3, sz * (0.7 + 0.15 * (j % 2)), c, 0.1 * density * (layer ? 0.8 : 1));
    soft(p, bx + drx - sz * 0.3, by + dry - sz * 0.25, sz * 0.6, mix(c, hex("#8a5a40"), 0.3), 0.08 * density);
  }
}

/** Flames licking along a limb from a to b (world), strength k 0..1; smoke rising off as it dies. */
export function drawLimbFire(frame, a, b, t, k) {
  if (k <= 0.01) return;
  const p = painterFor(frame).place(0, 0);
  cycle(t, 0.5, 9, 12, 0.45, (age, life, r) => {
    const u = r.next(), x = a[0] + (b[0] - a[0]) * u + r.range(-1, 1), y = a[1] + (b[1] - a[1]) * u;
    if (r.next() > k) return;
    firePuff(p, x + age * 4, y - age * 26, 1 - age / life, r.range(1.6, 3) * (0.5 + k * 0.5), r.next(), H, 0.25);
  });
  p.glow((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 16, hex("#ff8a2a"), 0.45 * k);
}

/** Smoke puffing off a limb as the flames are shaken out. */
export function drawPuffs(frame, at, age, n = 6, seed = 8) {
  if (age < 0 || age > 1.6) return;
  const p = painterFor(frame).place(0, 0);
  burst(n, seed, (r) => {
    const b = r.range(0, 0.5), la = age - b, life = r.range(0.7, 1.1);
    if (la < 0 || la > life) return;
    const [x, y] = drift(at[0] + r.range(-4, 4), at[1] + r.range(-3, 3), r.range(-20, 20), r.range(-40, -15), la, 0, -16, 1.6, 1.2);
    smokePuff(p, x, y, 1 - la / life, r.range(2.5, 4.5));
  });
}

/** Nostril smoke: two thin curls rising from the snout. */
export function drawNostrilSmoke(frame, at, t, k = 1) {
  const p = painterFor(frame).place(0, 0);
  cycle(t, 1.6, 6, 33, 1.4, (age, life, r) => {
    const [x, y] = drift(at[0], at[1], r.range(-10, 4), r.range(-18, -8), age, 0, -10, 1.4, 1.4);
    smokePuff(p, x + Math.sin(age * 3) * 2, y, 1 - age / life, r.range(1.6, 3), 0, false, 0.8 * k);
  });
}

// ---- lightning (pixelfx lightning/_lib: zigzag bolts, stroked with a halo, body and white core)
import { zigzag, stroke, crackle, VOLT } from "../lib/pixelfx/fx/lightning/_lib.js";
import { fit, Rng } from "../lib/pixelfx/core/index.js";
const VC = fit(VOLT, 8).map((c) => (typeof c === "number" ? c : hex(c)));
/** A bolt from (x0,y0) to (x1,y1), k brightness 0..1, s thickness; the same shape for the same seed. */
export function drawBolt(frame, x0, y0, x1, y1, seed, k = 1, s = 1, hero = false, forks = 0.5) {
  if (k <= 0.02) return;
  const p = painterFor(frame).place(0, 0), b = zigzag(new Rng(seed), x0, y0, x1, y1, 0.3, forks);
  stroke(p, b, k, VC, s, { hero, light: 0.6 });
}
/** Short crackling arcs between points (world), reshuffled 15 times a second. */
export function drawArcs(frame, pts, t, k = 1, n = 3, seed = 1) {
  if (k <= 0.02 || pts.length < 2) return;
  const p = painterFor(frame).place(0, 0), f = Math.floor(t * 15);
  for (let i = 0; i < n; i++) {
    const r = new Rng(seed * 977 + f * 31 + i * 7);
    const a = pts[Math.floor(r.next() * pts.length)], b = pts[Math.floor(r.next() * pts.length)];
    if (a === b) continue;
    crackle(p, zigzag(r, a[0], a[1], b[0] + r.range(-3, 3), b[1] + r.range(-3, 3), 0.35, 0.3), k * r.range(0.5, 1), VC, 0.5);
  }
}
/** A blue aura and spark spits around a body point. */
export function drawAura(frame, at, t, k = 1, r = 22) {
  if (k <= 0.02) return;
  const p = painterFor(frame).place(0, 0);
  p.glow(at[0], at[1], r, VC[4], 0.35 * k * (0.85 + 0.15 * Math.sin(t * 40)));
  p.glow(at[0], at[1], r * 0.4, VC[6], 0.25 * k);
}
/** A big lightning slash: a thick arc of white-blue swept from a0 to a1 around (cx, cy). age in seconds. */
export function drawSlashArc(frame, cx, cy, R, a0, a1, age, dur = 0.35) {
  if (age < 0 || age > dur) return;
  const p = painterFor(frame).place(0, 0), u = age / dur, sweep = Math.min(1, age / 0.06);
  for (let i = 0; i <= 40; i++) {
    const v = i / 40;
    if (v > sweep) break;
    const a = a0 + (a1 - a0) * v, w = (1 - Math.abs(v - 0.55) * 1.6) * 6 * (1 - u);
    const x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
    if (w > 0.5) p.beam(x, y, cx + Math.cos(a) * (R - w), cy + Math.sin(a) * (R - w), 1.2, u < 0.3 ? WHITE : VC[6]);
    p.glow(x, y, 10, VC[4], 0.5 * (1 - u));
  }
  const r = new Rng(91);
  const b = zigzag(r, cx + Math.cos(a0) * R, cy + Math.sin(a0) * R, cx + Math.cos(a1) * R, cy + Math.sin(a1) * R, 0.15, 0.6);
  crackle(p, b, 1 - u, VC, 0.6);
}
/** Rocks and grit thrown up off the floor at x. */
export function drawRubble(frame, x, age, n = 14, seed = 21, k = 1) {
  if (age < 0 || age > 1.4) return;
  const p = painterFor(frame).place(0, 0);
  burst(n, seed, (r) => {
    const life = r.range(0.6, 1.2);
    if (age > life) return;
    const vx = r.range(-140, 140) * k, vy = -r.range(90, 230) * k;
    let px = x + vx * age, py = -2 + vy * age + 0.5 * 600 * age * age;
    if (py > -1) py = -1;
    const c = r.chance(0.5) ? hex("#3e2c2c") : hex("#6a5040"), s = r.chance(0.4) ? 2 : 1;
    p.rect(px, py, s + 1, s, c);
  });
  drawDownwash(frame, x, age, 0.15, 1.2 * k);
}
