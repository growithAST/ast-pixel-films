// Plays back the physics baked by scripts/physics_bake.mjs (Rapier 2D): rocks, ice, wood, snow, embers, sparks,
// petals and stars that flew, bounced, rolled, hit the fighters and settled. Pure function of t, so any frame can be
// drawn on its own. Draw it after the fighters (debris in front) or before them (debris behind): drawPhysics(f, t).
import { painterFor, hex, mix } from "../lib/pixelfx/core/index.js";
import { BAKE } from "./baked/physics.js";

/** Colours per kind: [dark, mid, light], plus a glow colour for the hot ones. Override with setPhysicsLook. */
const LOOK = {
  rock: [["#2a1f1f", "#4a3832", "#6e5648"], ["#24221f", "#45403a", "#6d655a"], ["#30241d", "#56402f", "#7d6247"], ["#1e1c22", "#3a3740", "#5e5a66"]],
  ice: [["#4a7cf0", "#9bdcff", "#f2fbff"], ["#3a64c8", "#7ac4f4", "#e4f6ff"]],
  wood: [["#3a2414", "#6a4424", "#9a6a3a"]],
  snow: ["#dfeeff", "#ffffff"],
  ember: ["#ff8a2a", "#ffe26b", "#ff6a1a"],
  spark: ["#7ad8ff", "#ffffff", "#7ad8ff"],
  star: ["#ffe26b", "#ffffff", "#ffd23d"],
  petal: ["#ff7ac8", "#ffd1ec", "#c94ca0"],
};
export function setPhysicsLook(kind, cols) { LOOK[kind] = cols; }

let bodies = null;
function decode() {
  if (bodies || !BAKE) return bodies;
  bodies = BAKE.bodies.map((b) => {
    const bin = atob(b.d), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return { ...b, f: new Int16Array(u8.buffer) };
  });
  return bodies;
}

/** Where body b is at time t: [x, y, angle] or null before it exists. */
function at(b, t, rec) {
  const u = t * rec - b.f0;
  if (u < 0) return null;
  const n = b.f.length / 3, i = Math.min(n - 1, Math.floor(u)), j = Math.min(n - 1, i + 1), k = Math.min(1, u - i);
  const F = b.f, l = (o) => F[i * 3 + o] + (F[j * 3 + o] - F[i * 3 + o]) * k;
  return [l(0) / 4, l(1) / 4, l(2) / 1000];
}

/** Draw every baked body alive at t. only: a kind or list of kinds to draw (to split layers). */
export function drawPhysics(frame, t, only = null) {
  const B = decode();
  if (!B) return;
  const p = painterFor(frame).place(0, 0), rec = BAKE.rec;
  const want = only ? new Set([].concat(only)) : null;
  for (const b of B) {
    if (want && !want.has(b.k)) continue;
    const q = at(b, t, rec);
    if (!q) continue;
    const age = t - b.f0 / rec;
    let a = 1;
    if (b.l) { if (age > b.l) continue; a = Math.min(1, (b.l - age) / Math.min(0.4, b.l * 0.5)); }
    const [x, y, ang] = q;
    if (b.v) {
      const set = LOOK[b.k] ?? LOOK.rock, c = Array.isArray(set[0]) ? set[b.h % set.length] : set;
      const cs = Math.cos(ang), sn = Math.sin(ang);
      const pts = b.v.map(([vx, vy]) => [x + vx * cs - vy * sn, y + vx * sn + vy * cs]);
      p.poly(pts, hex(c[0]), a);
      // lit from the top left: a smaller lighter shape pushed up-left, a highlight on the top edge
      p.poly(pts.map(([px, py]) => [x + (px - x) * 0.6 - 0.4, y + (py - y) * 0.6 - 0.5]), hex(c[1]), a);
      const top = pts.reduce((m, v) => (v[1] < m[1] ? v : m), pts[0]);
      p.dot(top[0], top[1] + 0.5, hex(c[2]), a);
      if (b.k === "ice") p.light(x, y, hex(c[1]), 0.25 * a);
    } else {
      const c = LOOK[b.k] ?? LOOK.snow, s = b.s;
      if (b.k === "snow") { s > 2.2 ? p.disc(x, y, s / 2, hex(c[0]), a) : p.dot(x, y, hex(c[s > 1.4 ? 1 : 0]), a); continue; }
      const heat = b.k === "ember" ? Math.max(0, 1 - age / (b.l ?? 1.5)) : 1;
      p.dot(x, y, hex(heat > 0.5 ? c[1] : c[0]), a);
      if (s > 2) p.dot(x + 1, y, hex(c[0]), a);
      p.light(x, y, hex(c[2]), 0.6 * a * heat);
      if (b.k === "star" && s > 2) p.glow(x, y, 5, hex(c[2]), 0.3 * a);
    }
  }
}
