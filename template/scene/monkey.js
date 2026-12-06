// The thunder monkey: pixelfx's rigged fighter in brown fur, with round ears, a pale face, a curling tail and a
// fighting staff (a weapon added to the rig here). drawMonkey(frame, X, Y, pose, o) -> the hero anchors + tail tip.

import { skeleton, hex } from "../lib/pixelfx/core/index.js";
import { WEAPONS } from "../lib/pixelfx/core/rig.js";
import { WEAPONS as WEAPONS_K } from "./rigK.js";
import { drawHero, addLight } from "./hero.js";
import { Layer } from "./raster.js";

const C = (h) => hex(h) >>> 0;
const WOOD = C("#8a5a2a"), WOODD = C("#5a3818"), GOLD = C("#ffd84a"), GOLDD = C("#b8862a"), RED = C("#d8303a");
// staff: long both ways from the fist; gold bands at each end. q.wl (0..2) stretches it (the magic growing staff).
WEAPONS.staff = { two: -9, draw(T, q) {
  const k = q.staffK ?? 1, a = -16 * k, b = 30 * k;
  for (let i = a; i <= b; i += 0.4) for (let j = -0.8; j <= 0.81; j += 0.4) T(i, j, j > 0.1 ? WOODD : WOOD);
  for (const e of [a, b]) for (let i = 0; i <= 3.2; i += 0.4) for (let j = -1.2; j <= 1.21; j += 0.4) T(e + (e < 0 ? i : -i), j, i < 1.2 ? GOLDD : GOLD);
  for (let j = -1; j <= 1.01; j += 0.4) T(b - 4.4, j, RED);
} };
WEAPONS_K.staff = WEAPONS.staff; // the detail rig (rigK.js) draws the same staff

export const MONKEY = {
  colors: { A: "#e8c08a", B: "#b07a48", C: "#8a5a32", D: "#6a4224", E: "#c84a2a", F: "#8a2a1a", G: "#4a1a10", J: "#2a1a10", m: "#ffe04a", k: "#0c0709" },
  cape: null, head: "none",
};
const FUR = [hex("#4a2c16"), hex("#6a4224"), hex("#8a5a32"), hex("#b07a48")], FACE = hex("#f0c898"), INK = hex("#0c0709");

// tail, ears and face are drawn on detail layers (local (0,0) at the monkey's feet), so they get as many pixels as the body
const PARTS = new Map();
const partsFor = (k) => { if (!PARTS.has(k)) PARTS.set(k, { tail: new Layer(90, 100, 45, 80, k), ears: new Layer(90, 100, 45, 80, k), face: new Layer(90, 100, 45, 80, k) }); return PARTS.get(k); };

export function drawMonkey(frame, X, Y, q, o = {}) {
  const J = skeleton(q).joints, flip = !!o.flip, S = flip ? -1 : 1, bx = X + Math.round(q.x ?? 0), by = Y + Math.round(q.y ?? 0);
  const z = frame.z ?? 1, P = partsFor(z), fl = o.flash ?? 0, t = o.t ?? 0;
  const col = (c) => (fl > 0 ? hex("#ffffff") : c);
  for (const k in P) P[k].clear();
  // tail behind: an S-curve up from the pelvis, swaying (layer space: x forward, mirrored on stamp)
  const pel = [J.pelvis[0], J.pelvis[1]];
  let prev = pel, tip = pel;
  for (let i = 1; i <= 14; i++) {
    const u = i / 14, x = pel[0] - (u * 16 + Math.sin(u * 4) * 2), y = pel[1] - u * u * 16 + Math.sin(t * 5 + u * 5) * 2 * u;
    P.tail.capsule(prev[0], prev[1] - 0.5, x, y - 0.5, 1.15, 1.0, (s, d) => col(d < -0.3 ? FUR[2] : FUR[1]));
    prev = [x, y]; tip = prev;
  }
  P.tail.ellipse(tip[0] - 1, tip[1] - 1, 1.7, 1.7, 0, (u, v) => col(u + v < -0.6 ? FUR[1] : FUR[0]));
  P.tail.outline(col(INK));
  P.tail.stamp(frame, bx, by, flip);
  const R = drawHero(frame, X, Y, q, { ...o, look: MONKEY, crown: false });
  // ears and face over the head
  const hd = [J.head[0], J.head[1]], ex = hd[0] - 1;
  for (const [dx, c] of [[-4, FUR[0]], [4, FUR[2]]]) {
    P.ears.ellipse(ex + dx, hd[1] - 1, 1.7, 1.7, 0, (u, v) => col(u * u + v * v < 0.3 ? FACE : c));
  }
  P.ears.outline(col(INK));
  P.ears.stamp(frame, bx, by, flip);
  P.face.ellipse(hd[0] + 1.5, hd[1] + 1, 2.6, 2.4, 0, (u, v) => col(v > 0.55 && Math.abs(u) < 0.5 ? hex("#d8a070") : FACE));
  P.face.ellipse(hd[0] + 2, hd[1] + 0.3, 0.75, 0.9, 0, col(INK));          // eye
  P.face.ellipse(hd[0] + 3.6, hd[1] + 2.1, 0.7, 0.5, 0, col(INK));         // nose
  P.face.stamp(frame, bx, by, flip);
  const eyeW = [bx + S * (hd[0] + 2), by + hd[1] + 0.3];
  if (o.eye) addLight(frame, eyeW[0] * z, eyeW[1] * z, o.eye, 0.8);
  // the tail tip in world space (layer x is mirrored when flip)
  return { ...R, tailTip: [bx + S * (tip[0] - 1), by + tip[1] - 1] };
}
