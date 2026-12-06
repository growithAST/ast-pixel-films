// Four-legged beasts, our own designs drawn as code: tiger, wolf, unicorn (add more in KINDS).
// drawBeast(frame, X, Y, kind, pose, t) stamps the beast (faces right unless pose.flip, feet on y = Y) and returns world
// anchors (mouth, mouthDir, head, eye, chest, body, horn, paw, tailTip). Pure: no state between frames.
//
// Pose: lift (height off the floor), rear (-0.5 lunge .. 0.9 up on the hind legs), crouch 0..1, run 0..1 (gait size),
// step (gait phase, drive it from distance: x / stride), air 0..1 (legs leave the floor), stretch (-1 tucked .. 1 flying
// pounce), neck (-1 low .. 1 high), head (pitch), jaw 0..1, tail (phase), tailUp, eyes, flash 0..1, tint [colour, k].

import { hex, mix } from "../lib/pixelfx/core/index.js";
import { Layer, ramp, step } from "./raster.js";

const W = 220, H = 200, OX = 110, OY = 165;
const INK = hex("#0b0709");
const lerp = (a, b, u) => a + (b - a) * u;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
const dirOf = (a) => [Math.cos(a), Math.sin(a)];
const rot = ([x, y], [cx, cy], a) => { const c = Math.cos(a), s = Math.sin(a); return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]; };
const bez = (a, b, c, u) => [(1 - u) * (1 - u) * a[0] + 2 * (1 - u) * u * b[0] + u * u * c[0], (1 - u) * (1 - u) * a[1] + 2 * (1 - u) * u * b[1] + u * u * c[1]];
const lit = (u, v, bias = 0) => { const z = Math.sqrt(Math.max(0, 1 - u * u - v * v)); return 0.5 + 0.5 * (-0.35 * u - 0.75 * v + 0.55 * z - 0.35) + bias; };

export const KINDS = {
  tiger: {
    len: 30, hipH: 22, shH: 24, thigh: 12, shin: 12, arm: 11, fore: 12, torso: 11, chest: 12, haunch: 11, neckLen: 9, neckA: 0.35, headR: 8,
    fur: ramp(["#3a1406", "#6e2a0a", "#a8460e", "#d86c16", "#f29a2e", "#ffc46a"]),
    belly: ramp(["#7a6a5a", "#b8a890", "#e8dcc4", "#fff6e4"]), stripe: hex("#1a0a08"),
    eye: hex("#c8ff5a"), eyeHot: hex("#f4ffd0"), head: "cat", tail: "cat", paw: "paw", tailLen: 40,
  },
  wolf: {
    len: 30, hipH: 23, shH: 25, thigh: 12, shin: 13, arm: 12, fore: 13, torso: 9.5, chest: 11, haunch: 10, neckLen: 10, neckA: 0.55, headR: 7,
    fur: ramp(["#141a2e", "#243050", "#3a4c76", "#5c74a0", "#8aa4cc", "#c4d6f0"]),
    belly: ramp(["#5a6a88", "#9aaccc", "#d4e2f6", "#f4fbff"]), stripe: null,
    eye: hex("#5af0ff"), eyeHot: hex("#e8ffff"), head: "dog", tail: "bushy", paw: "paw", tailLen: 30,
  },
  unicorn: {
    len: 34, hipH: 32, shH: 34, thigh: 16, shin: 17, arm: 16, fore: 18, torso: 12, chest: 13, haunch: 12, neckLen: 18, neckA: 1.05, headR: 7,
    fur: ramp(["#4a3a6a", "#7a6aa0", "#a898c8", "#cfc4e8", "#ece6fa", "#ffffff"]),
    belly: ramp(["#7a6aa0", "#a898c8", "#d8d0f0", "#ffffff"]), stripe: null,
    eye: hex("#ff6ad5"), eyeHot: hex("#ffe0f6"), head: "horse", tail: "hair", paw: "hoof", tailLen: 34,
    hair: ["#ff4a6a", "#ff9a3a", "#ffe04a", "#5ae07a", "#4ab0ff", "#9a6aff"].map(hex),
  },
};

const LAYERS = new Map();
const layersFor = (k) => { if (!LAYERS.has(k)) LAYERS.set(k, { far: new Layer(W, H, OX, OY, k), body: new Layer(W, H, OX, OY, k), near: new Layer(W, H, OX, OY, k), top: new Layer(W, H, OX, OY, k) }); return LAYERS.get(k); };
let L = layersFor(1);

/** Two-bone IK: from root to target with lengths a, b; bend = +1 / -1 picks the side the middle joint goes. */
function ik(root, target, a, b, bend) {
  let dx = target[0] - root[0], dy = target[1] - root[1], d = Math.hypot(dx, dy) || 1e-6;
  const m = Math.min(d, a + b - 0.01);
  if (d > m) { target = add(root, [dx / d, dy / d], m); dx = target[0] - root[0]; dy = target[1] - root[1]; d = m; }
  const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), ang = Math.atan2(dy, dx) + bend * Math.acos(ca);
  return [add(root, dirOf(ang), a), target];
}

function drawLeg(Ly, S, root, foot, len1, len2, r, bend, R, far) {
  const [mid, end] = ik(root, foot, len1, len2, bend);
  Ly.capsule(root[0], root[1], mid[0], mid[1], r, r * 0.62, (s, d) => step(R, lit(d * 0.4, -0.2 + s * 0.3) + (far ? -0.18 : 0.04)));
  Ly.capsule(mid[0], mid[1], end[0], end[1], r * 0.55, r * 0.42, (s, d) => step(R, lit(d * 0.4, 0.15) + (far ? -0.2 : 0)));
  if (S.paw === "hoof") {
    Ly.poly([[end[0] - 2.5, end[1] - 1], [end[0] + 2.5, end[1] - 1], [end[0] + 3, end[1] + 2], [end[0] - 2.5, end[1] + 2]], far ? hex("#6a5020") : hex("#c89a3a"));
    Ly.line(end[0] - 2.5, end[1] - 2, end[0] + 2.5, end[1] - 2, far ? S.fur[2] : S.fur[5]);
  } else {
    Ly.ellipse(end[0] + 1.5, end[1] + 0.5, 3.4, 2.2, 0, (u, v) => step(R, lit(u, v) + (far ? -0.2 : 0.05)));
  }
  return end;
}

/**
 * Draw a beast. (X, Y): world spot under its middle on the floor. Returns world anchors.
 */
export function drawBeast(frame, X, Y, kind, pose, t) {
  const S = typeof kind === "string" ? KINDS[kind] : kind;
  const q = { lift: 0, rear: 0, crouch: 0, run: 0, step: 0, air: 0, stretch: 0, neck: 0, head: 0, jaw: 0, tail: 0, tailUp: 0, eyes: 1, flash: 0, ...pose };
  L = layersFor(frame.z ?? 1); // frame.z: detail (layer pixels per world pixel)
  for (const k in L) L[k].clear();
  const R = S.fur, B = S.belly;
  const cr = q.crouch, air = clamp(q.air), run = clamp(q.run);
  const ph = q.step * Math.PI * 2, bounce = run * (1 - air) * Math.abs(Math.sin(ph)) * 1.5;
  const hip0 = [-S.len / 2, -S.hipH + cr * 8 - bounce], sh0 = [S.len / 2, -S.shH + cr * 7 - bounce];
  const rr = q.rear * 0.9 + (air ? q.stretch * 0.15 * air : 0);
  const hip = hip0, sh = rot(sh0, hip0, -rr);
  const mid = [(hip[0] + sh[0]) / 2, (hip[1] + sh[1]) / 2], bodyA = Math.atan2(sh[1] - hip[1], sh[0] - hip[0]);
  const breathe = Math.sin(t * 2.6) * 0.5;

  // ---- feet targets
  const ground = (root, off, phase, len) => {
    const p = ph + phase, stride = run * (S.len * 0.45);
    const fx = root[0] + off - Math.cos(p) * stride, fy = -Math.max(0, Math.sin(p)) * run * 6;
    // in the air: hind legs back, front legs forward (pounce) or all tucked (stretch < 0)
    const st = q.stretch;
    const airT = st >= 0 ? add(root, [off * 0.2 + (off > 0 ? 1 : -1) * 0, 0]) : root;
    const fly = st >= 0 ? (len === "hind" ? add(root, [-12 - st * 6, len === "hind" ? 14 - st * 4 : 10]) : add(root, [12 + st * 8, 10 - st * 6]))
      : add(root, [len === "hind" ? 4 : -4, 9]);
    const g = [fx, Math.min(0, fy) - (q.lift > 0 ? q.lift : 0)];
    let tgt = [lerp(g[0], fly[0], air), lerp(g[1], fly[1], air)];
    if (len === "front" && q.rear > 0.25) { const k = clamp((q.rear - 0.25) * 2); tgt = [lerp(tgt[0], root[0] + 9, k), lerp(tgt[1], root[1] + 10 - Math.sin(t * 14) * 2, k)]; }
    void airT;
    return tgt;
  };
  const yl = q.lift; // the whole body is stamped lifted; feet targets are in body space, so un-lift the ground
  const gfix = (p) => [p[0], p[1] + (air < 1 ? yl * (1 - air) : 0)];

  // ---- far legs
  const F = L.far;
  const hipF = add(hip, [2, 3]), shF = add(sh, [-1, 4]);
  drawLeg(F, S, hipF, gfix(ground(hipF, 1, Math.PI * 0.85, "hind")), S.thigh, S.shin, S.haunch * 0.55, 1, R, true);
  drawLeg(F, S, shF, gfix(ground(shF, 2, Math.PI * 1.45, "front")), S.arm, S.fore, S.chest * 0.42, -1, R, true);
  F.outline(INK);

  // ---- body: tail, torso, neck, head
  const Bd = L.body;
  const tl = S.tailLen, sw = Math.sin(t * 2.2 + q.tail) * 5, up = q.tailUp;
  const t0 = add(hip, [-5, -2]), tc = add(hip, [-tl * 0.55, -4 - up * 18 + sw * 0.3]), te = add(hip, [-tl + up * 8, (S.tail === "hair" ? 18 : 6) - up * 30 + sw]);
  if (S.tail === "cat") {
    const N = 26;
    for (let i = N; i >= 0; i--) {
      const u = i / N, p = bez(t0, tc, add(te, [0, -6 * u * u]), u), r = lerp(3, 2.2, u);
      const ring = Math.floor(u * 9) % 2 === 1 && u < 0.92;
      Bd.ellipse(p[0], p[1], r, r, 0, (a, b) => (ring ? S.stripe : u > 0.92 ? S.stripe : step(R, lit(a, b))));
    }
  } else if (S.tail === "bushy") {
    const N = 20;
    for (let i = N; i >= 0; i--) {
      const u = i / N, p = bez(t0, tc, te, u), r = lerp(3.5, 5.5, Math.sin(u * Math.PI * 0.8));
      Bd.ellipse(p[0], p[1], r * 1.2, r, Math.atan2(te[1] - t0[1], te[0] - t0[0]), (a, b) => (u > 0.82 ? B[3] : step(R, lit(a, b) - 0.05)));
    }
  } else if (S.tail === "hair") {
    for (let s = 0; s < 6; s++) {
      const off = (s - 2.5) * 1.6, N = 22;
      for (let i = 0; i <= N; i++) {
        const u = i / N, p = bez(t0, add(tc, [0, off]), add(te, [Math.sin(t * 5 + s + u * 4) * 3 * u, off * 2 + Math.sin(t * 4 + s) * 2 * u]), u);
        Bd.ellipse(p[0], p[1], 1.8, 1.8, 0, S.hair[s]);
      }
    }
  }
  // torso
  Bd.ellipse(mid[0], mid[1] + breathe * 0.3, S.len / 2 + 9, S.torso + breathe * 0.3, bodyA, (u, v, x, y) => {
    if (v > 0.45) return step(B, lit(u, v, 0.15));
    if (S.stripe) { const sx = x - OX, sy = y - OY; const f = ((sx * 0.9 + sy * 0.35 + Math.sin(sy * 0.5) * 1.5) % 7 + 7) % 7; if (f < 1.6 && v < 0.35 && Math.abs(u) < 0.92) return S.stripe; }
    return step(R, lit(u, v));
  });
  Bd.ellipse(hip[0] + 1, hip[1] + 2, S.haunch, S.haunch * 1.05, -0.3, (u, v, x, y) => {
    if (S.stripe) { const f = (((x - OX) * 0.8 - (y - OY) * 0.5) % 6 + 6) % 6; if (f < 1.3 && u < 0.6 && v < 0.6) return S.stripe; }
    return step(R, lit(u, v, 0.04));
  });
  Bd.ellipse(sh[0] - 1, sh[1] + 3, S.chest * 0.9, S.chest, 0.2, (u, v) => (u > 0.2 && v > -0.1 ? step(B, lit(u, v, 0.2)) : step(R, lit(u, v, 0.05))));
  // neck to head
  const nA = S.neckA + q.neck * 0.55 + rr * 0.6, nb = add(sh, [3, -3]);
  const headP = add(nb, [Math.cos(nA) * S.neckLen, -Math.sin(nA) * S.neckLen]);
  const nr = S.head === "horse" ? 5.5 : S.chest * 0.62;
  Bd.capsule(nb[0], nb[1], headP[0], headP[1], nr * 1.2, nr * 0.85, (s, d) => (d > 0.35 ? step(B, lit(d, 0.2, 0.1)) : step(R, lit(-d * 0.5, -0.3) + 0.05)));
  const hA = q.head + (S.head === "horse" ? 1.0 - q.neck * 0.25 : 0.1 - q.neck * 0.1) - rr * 0.35;
  const hd = dirOf(hA), hn = [-hd[1], hd[0]];
  let mouth, eye, horn = null;
  const jawA = hA + q.jaw * 0.75, jd = dirOf(jawA), jn = [-jd[1], jd[0]];
  if (S.head === "cat") {
    const r = S.headR;
    // ears
    for (const s of [-1, 1]) {
      const eb = add(add(headP, hd, -2 + s * 2.5), hn, -r + 1.5), et = add(add(eb, hn, -4.5), hd, -1.5);
      Bd.poly([add(eb, hd, -2.5), et, add(eb, hd, 2.5)], (x, y) => step(R, 0.55));
    }
    Bd.ellipse(headP[0], headP[1], r, r * 0.92, hA, (u, v, x, y) => {
      if (u > 0.2 && v > 0.15) return step(B, lit(u, v, 0.25));
      const sx = x - OX; if (S.stripe && v < -0.2 && Math.abs(u + 0.1) < 0.5 && Math.floor(((sx % 3) + 3) % 3) === 0) return S.stripe;
      return step(R, lit(u, v, 0.05));
    });
    const hinge = add(add(headP, hd, 2), hn, 3);
    if (q.jaw > 0.05) Bd.poly([hinge, add(add(headP, hd, r + 5), hn, 1.5), add(add(hinge, jd, r + 2), jn, 0)], hex("#5a0e10"));
    Bd.poly([add(hinge, jn, -1), add(add(hinge, jd, r + 2), jn, -1), add(add(hinge, jd, r + 1), jn, 2), add(hinge, jn, 3)], (x, y) => step(B, 0.6));
    Bd.ellipse(...add(add(headP, hd, r * 0.75), hn, 1.2), r * 0.62, r * 0.5, hA, (u, v) => step(B, lit(u, v, 0.25)));
    const nose = add(add(headP, hd, r + 2.2), hn, -0.5);
    Bd.set(nose[0], nose[1], hex("#5a2020")); Bd.set(nose[0] - hd[0], nose[1], hex("#5a2020"));
    if (q.jaw > 0.2) { const a = add(add(headP, hd, r + 1), hn, 2.6), b = add(add(hinge, jd, r), jn, -1.2); Bd.set(a[0], a[1], B[3]); Bd.set(b[0], b[1], B[3]); }
    mouth = add(add(headP, hd, r + 3), hn, 2.5); eye = add(add(headP, hd, 2.5), hn, -2.5);
  } else if (S.head === "dog") {
    const r = S.headR;
    for (const s of [-1, 1]) {
      const eb = add(add(headP, hd, -3 + s * 2), hn, -r + 2), et = add(add(eb, hn, -7), hd, -2.5);
      Bd.poly([add(eb, hd, -2.2), et, add(eb, hd, 2.2)], (x, y) => step(R, 0.5));
    }
    Bd.ellipse(headP[0], headP[1], r, r * 0.85, hA, (u, v) => (v > 0.3 && u > 0 ? step(B, lit(u, v, 0.2)) : step(R, lit(u, v, 0.05))));
    const hinge = add(add(headP, hd, 1), hn, 2.5);
    if (q.jaw > 0.05) Bd.poly([hinge, add(add(headP, hd, r + 9), hn, 0.5), add(add(hinge, jd, r + 6), jn, 0)], hex("#4a0c14"));
    Bd.poly([add(hinge, jn, -1), add(add(hinge, jd, r + 6), jn, -0.5), add(add(hinge, jd, r + 5), jn, 1.6), add(hinge, jn, 3)], (x, y) => step(B, 0.5));
    Bd.poly([add(add(headP, hd, 2), hn, -4), add(add(headP, hd, r + 9), hn, -1.2), add(add(headP, hd, r + 9.5), hn, 1.2), add(add(headP, hd, 2), hn, 3)], (x, y) => {
      const ac = (x - OX - headP[0]) * hn[0] + (y - OY - headP[1]) * hn[1];
      return ac > 1 ? step(B, 0.55) : step(R, 0.62 - ac * 0.05);
    });
    const nose = add(add(headP, hd, r + 9), hn, -1);
    Bd.set(nose[0], nose[1], INK); Bd.set(nose[0] - hd[0], nose[1] - hd[1], INK);
    if (q.jaw > 0.2) for (let i = 0; i < 3; i++) { const a = add(add(headP, hd, r + 3 + i * 2), hn, 1.6), b = add(add(hinge, jd, r + 1 + i * 2), jn, -0.8); Bd.set(a[0], a[1], B[3]); Bd.set(b[0], b[1], B[3]); }
    mouth = add(add(headP, hd, r + 9), hn, 2); eye = add(add(headP, hd, 2), hn, -2.2);
  } else {
    // horse: the poll at headP, the face runs down-forward along hd
    const len = 17;
    for (const s of [-1, 1]) {
      const eb = add(headP, hn, s * 1.5 - 1), et = add(add(eb, hn, -3), hd, -5);
      Bd.poly([add(eb, hn, -1.5), et, add(eb, hn, 1.5)], (x, y) => step(R, 0.7));
    }
    Bd.capsule(headP[0], headP[1], ...add(headP, hd, len), 5.2, 3.6, (s, d) => step(R, lit(d * 0.5, -0.2) + 0.12 - s * 0.05));
    const hinge = add(add(headP, hd, 9), hn, 3);
    if (q.jaw > 0.05) Bd.poly([hinge, add(add(headP, hd, len + 2), hn, 1), add(add(hinge, jd, 9), jn, 0)], hex("#5a1a3a"));
    Bd.capsule(hinge[0], hinge[1], ...add(hinge, jd, 8), 2.2, 2.2, (s, d) => step(R, 0.62));
    const nose = add(add(headP, hd, len + 1), hn, -1.5);
    Bd.set(nose[0], nose[1], R[1]);
    mouth = add(add(headP, hd, len + 2), hn, 2); eye = add(add(headP, hd, 5), hn, -2);
    horn = add(add(headP, hd, 1), hn, -5.5);
  }
  Bd.outline(INK);
  // eye after the outline, so it stays readable
  const S2 = (p, c) => Bd.set(p[0], p[1], c);
  if (q.eyes > 0) { S2(eye, S.eye); S2(add(eye, hd), S.eyeHot); } else S2(eye, INK);

  // ---- near legs
  const N = L.near;
  const hipN = add(hip, [0, 5]), shN = add(sh, [-2, 6]);
  const paw = drawLeg(N, S, shN, gfix(ground(shN, 3, Math.PI * 0.95, "front")), S.arm, S.fore, S.chest * 0.5, -1, R, false);
  const hpaw = drawLeg(N, S, hipN, gfix(ground(hipN, 0, 0, "hind")), S.thigh, S.shin, S.haunch * 0.65, 1, R, false);
  if (S.stripe) for (let i = 0; i < 3; i++) { const p = add(hipN, [-2 - i * 2.5, 3 + i * 1.5]); N.line(p[0], p[1], p[0] + 2, p[1] - 1, S.stripe); }
  N.outline(INK);

  // ---- top: mane and horn (unicorn), drawn over the near side
  const T = L.top;
  if (S.head === "horse") {
    // mane: rainbow locks down the back of the neck, streaming with t
    const back = [-Math.cos(nA), Math.sin(nA)];
    for (let i = 0; i < 9; i++) {
      const u = i / 8, base = [lerp(headP[0], nb[0], u) - 1.5, lerp(headP[1], nb[1], u) - 2];
      const flow = add(add(base, back, 5 + u * 3), [Math.sin(t * 7 + i) * 1.5 - 3 - q.run * 3, 2 + Math.sin(t * 6 + i * 1.3) * 1.5]);
      T.capsule(base[0], base[1], flow[0], flow[1], 2, 1, S.hair[i % 6]);
    }
    const fl = add(headP, hd, 3);
    T.capsule(headP[0], headP[1] - 1, fl[0] + 1, fl[1] + 1, 1.5, 1, S.hair[2]);
    T.outline(INK);
    // the horn: gold spiral, pointing forward-up from the brow
    const ha = hA - 1.75 + q.jaw * 0.1, hdv = dirOf(ha), tip = add(horn, hdv, 13);
    T.capsule(horn[0], horn[1], tip[0], tip[1], 2.2, 0.5, (s, d) => ((s * 13 + d * 1.5) % 3 < 1 ? hex("#c8902a") : s > 0.7 ? hex("#fff6c8") : hex("#ffd86a")));
    horn = tip;
  }

  // ---- stamp back to front, lifted
  const WHITE = hex("#ffffff"), tc0 = q.tint;
  const tint = q.flash > 0 || tc0 ? (c) => { let o = c; if (tc0) o = mix(o, tc0[0], tc0[1]); if (q.flash > 0) o = mix(o, WHITE, q.flash); return o; } : null;
  const Yl = Y - Math.round(q.lift);
  for (const k of ["far", "body", "near", "top"]) L[k].stamp(frame, X, Yl, !!q.flip, tint);

  const s = q.flip ? -1 : 1, Wp = (p) => [X + s * p[0], Yl + p[1]];
  return {
    mouth: Wp(mouth), mouthDir: q.flip ? Math.PI - (hA + q.jaw * 0.3) : hA + q.jaw * 0.3,
    head: Wp(headP), eye: Wp(eye), chest: Wp(add(sh, [4, 4])), body: Wp(mid), horn: horn ? Wp(horn) : null,
    paw: Wp(paw), hindPaw: Wp(hpaw), tailTip: Wp(te), hip: Wp(hip), sh: Wp(sh),
  };
}
