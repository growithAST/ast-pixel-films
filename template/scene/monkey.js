// The thunder monkey: pixelfx's rigged fighter in brown fur, with round ears, a pale face, a curling tail and a
// fighting staff (a weapon added to the rig here). drawMonkey(frame, X, Y, pose, o) -> the hero anchors + tail tip.

import { skeleton, hex, painterFor } from "../lib/pixelfx/core/index.js";
import { WEAPONS } from "../lib/pixelfx/core/rig.js";
import { drawHero } from "./hero.js";

const C = (h) => hex(h) >>> 0;
const WOOD = C("#8a5a2a"), WOODD = C("#5a3818"), GOLD = C("#ffd84a"), GOLDD = C("#b8862a"), RED = C("#d8303a");
// staff: long both ways from the fist; gold bands at each end. q.wl (0..2) stretches it (the magic growing staff).
WEAPONS.staff = { two: -9, draw(T, q) {
  const k = q.staffK ?? 1, a = -16 * k, b = 30 * k;
  for (let i = a; i <= b; i += 0.4) for (let j = -0.8; j <= 0.81; j += 0.4) T(i, j, j > 0.1 ? WOODD : WOOD);
  for (const e of [a, b]) for (let i = 0; i <= 3.2; i += 0.4) for (let j = -1.2; j <= 1.21; j += 0.4) T(e + (e < 0 ? i : -i), j, i < 1.2 ? GOLDD : GOLD);
  for (let j = -1; j <= 1.01; j += 0.4) T(b - 4.4, j, RED);
} };

export const MONKEY = {
  colors: { A: "#e8c08a", B: "#b07a48", C: "#8a5a32", D: "#6a4224", E: "#c84a2a", F: "#8a2a1a", G: "#4a1a10", J: "#2a1a10", m: "#ffe04a", k: "#0c0709" },
  cape: null, head: "none",
};
const FUR = [hex("#4a2c16"), hex("#6a4224"), hex("#8a5a32"), hex("#b07a48")], FACE = hex("#f0c898"), INK = hex("#0c0709");

export function drawMonkey(frame, X, Y, q, o = {}) {
  const J = skeleton(q).joints, S = o.flip ? -1 : 1, bx = X + Math.round(q.x ?? 0), by = Y + Math.round(q.y ?? 0);
  const W = (p) => [bx + S * p[0], by + p[1]];
  const p = painterFor(frame).place(0, 0);
  const dark = o.dark ?? 0, fl = o.flash ?? 0;
  const col = (c) => (fl > 0 ? hex("#ffffff") : c);
  // tail behind: an S-curve up from the pelvis, swaying
  const pel = W(J.pelvis), t = o.t ?? 0;
  let prev = pel, tip = pel;
  for (let i = 1; i <= 14; i++) {
    const u = i / 14, x = pel[0] - S * (u * 16 + Math.sin(u * 4) * 2), y = pel[1] - u * u * 16 + Math.sin(t * 5 + u * 5) * 2 * u;
    p.line(prev[0], prev[1], x, y, col(INK)); p.line(prev[0], prev[1] - 1, x, y - 1, col(FUR[1]));
    prev = [x, y]; tip = prev;
  }
  p.disc(tip[0] - S * 1, tip[1] - 1, 1.6, col(FUR[0]), 1);
  const R = drawHero(frame, X, Y, q, { ...o, look: MONKEY, crown: false });
  // ears and face over the head
  const hd = R.head, ex = hd[0] - S * 1;
  for (const [dx, c] of [[-4, FUR[0]], [4, FUR[2]]]) { p.disc(ex + dx, hd[1] - 1, 2.4, col(INK), 1); p.disc(ex + dx, hd[1] - 1, 1.6, col(c), 1); p.dot(ex + dx, hd[1] - 1, col(FACE)); }
  p.disc(hd[0] + S * 1.5, hd[1] + 1, 2.6, col(FACE), 1);
  p.dot(hd[0] + S * 2, hd[1], col(INK)); p.dot(hd[0] + S * 3.5, hd[1] + 2, col(INK));
  if (o.eye) p.light(hd[0] + S * 2, hd[1], o.eye, 0.8);
  void dark;
  return { ...R, tailTip: tip };
}
