// The hero: pixelfx's rigged armoured character, recoloured by a LOOK (king, ninja, wizard, samurai, ranger or your own),
// with an optional cape and headgear. drawHero(frame, X, Y, pose, { look, flip, ... }) draws him with his feet at world (X + pose.x, Y + pose.y). Pure.

import { skeleton, hex, mix, DUMMY_PAL } from "../lib/pixelfx/core/index.js";
import { posed, setRigScale } from "./rigK.js"; // pixelfx rig with a detail scale (frame.z)
import { Layer, ramp, step } from "./raster.js";

const INK = hex("#0c0709");
const GOLD = ramp(["#6a4614", "#a8741e", "#e0aa30", "#ffe07a"]);
const GEM = hex("#e8304a"), CHAR = hex("#1a0c0e");
// LOOKS: rig colours -> the hero's (A..G steel/body ramp, J dark joints, m the face mark, k ink),
// cape: a 5-step ramp dark->bright or null (no cape), head: crown | wizard | band | horns | none.
export const LOOKS = {
  king: { colors: { A: "#eef0f4", B: "#bfc3cc", C: "#8a8f9c", D: "#5c6070", E: "#3a4a8a", F: "#2a3568", G: "#1c2348", J: "#22253a", m: "#ffcf5a", k: "#0c0709" },
    cape: ["#2a0a14", "#4e1020", "#7a1a2a", "#a8283a", "#cc4450"], head: "crown", hem: "#e0aa30" },
  ninja: { colors: { A: "#5a5f78", B: "#3e425a", C: "#2c2f44", D: "#1f2133", E: "#b0203a", F: "#801828", G: "#4a0e18", J: "#121320", m: "#f4f4ff", k: "#06060a" },
    cape: null, head: "band", band: "#d8263f" },
  wizard: { colors: { A: "#d9c8ff", B: "#9a7ae0", C: "#6a4fb8", D: "#46338a", E: "#2a7a6a", F: "#1c5a4e", G: "#103a32", J: "#1a1430", m: "#9ffcff", k: "#0a0612" },
    cape: ["#140a30", "#24124e", "#3a1e74", "#53309c", "#7048c4"], head: "wizard", hat: ["#24124e", "#3a1e74", "#53309c", "#ffe07a"], hem: "#ffe07a" },
  samurai: { colors: { A: "#f0e2c8", B: "#c8a878", C: "#9a3a2a", D: "#6e2418", E: "#2a2a30", F: "#1c1c22", G: "#101014", J: "#141016", m: "#ffd25a", k: "#0a0606" },
    cape: null, head: "horns", horn: "#e0aa30" },
  ranger: { colors: { A: "#ffffff", B: "#d8e4ee", C: "#9fb4c4", D: "#6a8092", E: "#e0742a", F: "#a84e18", G: "#5a2a10", J: "#22303a", m: "#4af0ff", k: "#06080c" },
    cape: null, head: "none" },
};
const swapOf = (look) => new Map(Object.entries(look.colors).map(([k, v]) => [hex(DUMMY_PAL[k]) >>> 0, hex(v)]));
const SWAPS = new Map();

const CAPES = new Map(), capeFor = (k) => { if (!CAPES.has(k)) CAPES.set(k, new Layer(120, 90, 60, 70, k)); return CAPES.get(k); };
const MARK = hex(DUMMY_PAL.m) >>> 0;

/**
 * o: { flow 0..1 (cape streaming back), t (seconds, for the cape's ripple), singe 0..1 (char on the near arm),
 * flash 0..1 (white hit flash), ghosts [{ pose, x, y, k }] (after-images as light), lightK }
 */
export function drawHero(frame, X, Y, q, o = {}) {
  const look = typeof o.look === "object" ? o.look : LOOKS[o.look ?? "king"];
  if (!SWAPS.has(look)) SWAPS.set(look, { swap: swapOf(look), cape: look.cape ? ramp(look.cape) : null });
  const { swap: SWAP, cape: CAPE } = SWAPS.get(look);
  const t = o.t ?? 0, flow = o.flow ?? 0.2, bx = X + Math.round(q.x ?? 0), by = Y + Math.round(q.y ?? 0), flip = !!o.flip, S = flip ? -1 : 1;
  const z = frame.z ?? 1, capeL = capeFor(z); // z: detail of the frame (fine pixels per world pixel)
  setRigScale(z);
  const mx = (lx) => (flip ? bx * z - lx - 1 : bx * z + lx);
  const J = skeleton(q).joints;
  // ---- after-images: light, not paint
  for (const g of o.ghosts ?? []) {
    const r = posed(g.pose), gx = X + Math.round(g.pose.x ?? 0), gy = Y + Math.round(g.pose.y ?? 0), c = o.ghostC ?? hex("#ffb060"), gf = g.flip ?? flip;
    for (let i = 0; i < r.n; i++) addLight(frame, gf ? gx * z - r.xs[i] - 1 : gx * z + r.xs[i], gy * z + r.ys[i], c, (o.ghostK ?? 0.1) * g.k);
  }
  if (CAPE) {
  // ---- cape: from the shoulders, hanging behind him, streaming back as he moves
  capeL.clear();
  const nk = J.neck, sN = J.shoulderN, sF = J.shoulderF, top = [nk[0] - 1, nk[1] + 1];
  const lenY = 26 - flow * 10, back = 6 + flow * 22, lift = flow * 8;
  const n = 10, edge = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, x = top[0] - 3 - back * u * u - 2, y = top[1] + lenY * u - lift * u * u;
    edge.push([x + Math.sin(t * 9 - u * 5) * (0.6 + flow * 1.8) * u, y]);
  }
  const front = [];
  for (let i = n; i >= 0; i--) {
    const u = i / n, [x, y] = edge[i];
    front.push([x + 6 + u * (2 + flow * 2), y + Math.sin(t * 9 - u * 5 + 1) * flow * 1.2]);
  }
  const pts = [[Math.min(sN[0], sF[0]) - 1, top[1]], ...edge, ...front, [Math.max(sN[0], sF[0]) - 2, top[1] + 2]];
  capeL.poly(pts, (x, y) => step(CAPE, 0.65 - (y - top[1]) / 60 + ((x + Math.floor(t * 6)) % 5 === 0 ? -0.18 : 0)));
  // gold hem along the bottom
  const hem = edge[n], hem2 = front[0];
  capeL.line(hem[0], hem[1], hem2[0], hem2[1], look.hem ? hex(look.hem) : GOLD[2]);
  capeL.outline(INK);
  capeL.stamp(frame, bx, by, flip);
  }

  // ---- the body
  const r = posed(q), F = frame.color, W = frame.w, H = frame.h, singe = o.singe ?? 0, flash = o.flash ?? 0;
  const hN = J.handN, eN = J.elbowN;
  for (let i = 0; i < r.n; i++) {
    let c = SWAP.get(r.color[i] >>> 0) ?? r.color[i];
    const lx = r.xs[i], ly = r.ys[i], wlx = lx / z, wly = ly / z;
    if (singe > 0) {
      const d = Math.min(dSeg(wlx + 0.5, wly + 0.5, eN, hN), dSeg(wlx + 0.5, wly + 0.5, J.shoulderN, eN) + 1);
      if (d < 3.2) c = mix(c, CHAR, singe * 0.75 * (1 - d / 4.5));
    }
    if (o.eye && (r.color[i] >>> 0) === MARK) c = o.eye;
    if (o.dark) c = mix(c, hex("#05040a"), o.dark);
    if (flash > 0) c = mix(c, o.flashC ?? hex("#ffffff"), flash);
    const sx = mx(lx) - frame.ox, sy = by * z + ly - frame.oy;
    if (sx >= 0 && sy >= 0 && sx < W && sy < H) F[sy * W + sx] = c;
  }
  // ---- crown on the helm
  const cr = J.crown, cx = flip ? bx - Math.round(cr[0]) - 4 : bx + Math.round(cr[0]) - 3, cy = by + Math.round(cr[1]) - 1;
  const sa = q.sa ?? 0, P = (j) => [bx + S * J[j][0], by + J[j][1]], hand = P("handN"), tip = [hand[0] + S * Math.cos(sa) * 27, hand[1] + Math.sin(sa) * 27];
  const ret = { hand, tip, elbow: P("elbowN"), head: P("head"), chest: P("chest"), toe: P("toeN"), feet: [bx, by], P, S, bx, by };
  if (o.crown === false || look.head === "none") return ret;
  if (look.head === "crown") drawCrown(frame, cx, cy, flash, o.dark);
  else drawHeadgear(frame, look, ret.head, S, flash, o.dark, o.t ?? 0);
  return ret;
}
export const drawKing = (frame, X, Y, q, o = {}) => drawHero(frame, X, Y, q, { look: "king", ...o });

/** Headgear for the non-crown looks, at the head joint, facing S (1 right, -1 left). */
function drawHeadgear(frame, look, hd, S, flash, dark, t) {
  const F = frame.color, W = frame.w, H = frame.h;
  const put = (x, y, c) => {
    if (dark) c = mix(c, hex("#05040a"), dark);
    if (flash > 0) c = mix(c, hex("#ffffff"), flash);
    block(frame, Math.round(x), Math.round(y), c);
  };
  const [hx, hy] = hd;
  if (look.head === "wizard") {
    const C = look.hat.map(hex);
    for (let j = 0; j < 12; j++) {
      const half = Math.max(0, Math.round((12 - j) / 2.2)), lean = Math.round((j * j) / 40) * -S;
      for (let i = -half; i <= half; i++) put(hx + i + lean, hy - 5 - j, i === -half || i === half ? INK : C[Math.min(2, (i + half) % 3)]);
    }
    for (let i = -7; i <= 7; i++) { put(hx + i, hy - 5, C[0]); put(hx + i, hy - 4, INK); }
    put(hx - S, hy - 10, C[3]); put(hx, hy - 9, C[3]);
  } else if (look.head === "band") {
    const c = hex(look.band);
    for (let i = -4; i <= 4; i++) put(hx + i, hy - 3, c);
    for (let k = 1; k <= 7; k++) put(hx - S * (4 + k), hy - 3 + Math.round(k / 3 + Math.sin(t * 14 + k) * 1.2), c);
  } else if (look.head === "horns") {
    const c = hex(look.horn);
    for (let k = 0; k < 6; k++) { put(hx - 3 - Math.round(k / 2), hy - 3 - k, c); put(hx + 3 + Math.round(k / 2), hy - 3 - k, c); }
    put(hx, hy - 4, hex("#ffffff"));
  }
}

/** The crown alone, its top-left at (cx, cy - 3). */
export function drawCrown(frame, cx, cy, flash = 0, dark = 0) {
  const F = frame.color, W = frame.w, H = frame.h;
  const crown = [
    "k.k.k.k",
    "kgkgkgk",
    "kgGgGgk",
    "kGGrGGk",
    "kgggggk",
  ];
  const cc = { k: INK, g: GOLD[2], G: GOLD[3], r: GEM };
  crown.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === ".") return;
    let c = cc[ch];
    if (ch === "k" && j === 0) c = GOLD[3];
    if (dark) c = mix(c, hex("#05040a"), dark);
    if (flash > 0) c = mix(c, hex("#ffffff"), flash);
    block(frame, cx + i, cy + j - 3, c);
  }));
  const z = frame.z ?? 1;
  addLight(frame, (cx + 3) * z, (cy - 1) * z, GOLD[3], 0.25);
}

/** One world pixel at (x, y): a z x z block on a detail frame (frame.z), one pixel otherwise. */
function block(frame, x, y, c) {
  const z = frame.z ?? 1, F = frame.color, W = frame.w, H = frame.h;
  for (let b = 0; b < z; b++) for (let a = 0; a < z; a++) {
    const sx = x * z + a - frame.ox, sy = y * z + b - frame.oy;
    if (sx >= 0 && sy >= 0 && sx < W && sy < H) F[sy * W + sx] = c;
  }
}

function dSeg(x, y, a, b) {
  const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy || 1, u = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / L));
  return Math.hypot(x - a[0] - vx * u, y - a[1] - vy * u);
}

export function addLight(frame, x, y, c, k) {
  const sx = Math.floor(x) - frame.ox, sy = Math.floor(y) - frame.oy;
  if (sx < 0 || sy < 0 || sx >= frame.w || sy >= frame.h || k <= 0) return;
  const i = sy * frame.w + sx, d = frame.light[i];
  const r = Math.min(255, (d & 255) + (c & 255) * k) | 0, g = Math.min(255, ((d >>> 8) & 255) + ((c >>> 8) & 255) * k) | 0, b = Math.min(255, ((d >>> 16) & 255) + ((c >>> 16) & 255) * k) | 0;
  frame.light[i] = (255 << 24) | (b << 16) | (g << 8) | r;
}
