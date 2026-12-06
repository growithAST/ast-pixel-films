// The dragon: our own design, drawn as code. Local space faces right, feet on y = 0, 1 unit = 1 px.
// drawDragon(frame, X, Y, flip, pose, t) stamps it into a pixelfx frame and returns world anchors
// (mouth, mouth direction, chest, eye) so fire and hits can be lined up with it.

import { hex, mix } from "../lib/pixelfx/core/index.js";
import { Layer, ramp, step } from "./raster.js";

const W = 300, H = 230, OX = 150, OY = 200; // layer size and where local (0,0) sits in it
const INK = hex("#0c0709");
const SCALE = ramp(["#0f1a1c", "#183030", "#244a43", "#356b58", "#4f8f6c", "#7fbf88"]);
const SCALE_FAR = ramp(["#0b1214", "#112224", "#1a3634", "#264c43"]);
const BELLY = ramp(["#4a2e22", "#7a5034", "#a8794a", "#d4ad6c", "#efd49a"]);
const MEMB = ramp(["#24100f", "#3e1916", "#5e241c", "#843626", "#b0532f"]);
const MEMB_FAR = ramp(["#1a0b0c", "#2b1211", "#3e1916", "#552019"]);
const BONE = ramp(["#4b4236", "#7d705a", "#b3a581", "#e8dfc0"]);
const MOUTH = ramp(["#2a0608", "#5c1012", "#9a2418"]);
const EYE = hex("#ffd84a"), EYE_HOT = hex("#fff6c8");

const LAYERS = new Map();
const layersFor = (k) => { if (!LAYERS.has(k)) LAYERS.set(k, { far: new Layer(W, H, OX, OY, k), body: new Layer(W, H, OX, OY, k), near: new Layer(W, H, OX, OY, k), top: new Layer(W, H, OX, OY, k) }); return LAYERS.get(k); };
let L = layersFor(1);

const lerp = (a, b, u) => a + (b - a) * u;
const rot = ([x, y], [cx, cy], a) => { const c = Math.cos(a), s = Math.sin(a); return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
const dirOf = (a) => [Math.cos(a), Math.sin(a)];
const norm = ([x, y]) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
const bez = (a, b, c, u) => [(1 - u) * (1 - u) * a[0] + 2 * (1 - u) * u * b[0] + u * u * c[0], (1 - u) * (1 - u) * a[1] + 2 * (1 - u) * u * b[1] + u * u * c[1]];

/** Lit roundness: u, v across a shape (-1..1) to a lightness, light from the top-left and a warm bounce below. */
const lit = (u, v, bias = 0) => {
  const z = Math.sqrt(Math.max(0, 1 - u * u - v * v));
  return 0.5 + 0.5 * (-0.35 * u - 0.75 * v + 0.55 * z - 0.35) + bias;
};

export const DRAGON_POSE = { tailFwd: 0, eyes: 1, flash: 0, step: 0, lift: 0, wing: 0, spread: 1, neck: 0, head: 0, jaw: 0, rear: 0, tuck: 0, tail: 0, breath: 0, x: 0 };

/** One wing: shoulder S, beat w (-1 down .. 1 up), spread 0..1, k size. Returns the polygon and the bones. */
function wing(S, w, spread, k) {
  const u = (w + 1) / 2;
  const aArm = lerp(2.35, 4.25, u), aFore = lerp(1.85, 4.75, u);
  const E = add(S, dirOf(aArm), 22 * k), Wr = add(E, dirOf(aFore), 24 * k * lerp(0.7, 1, spread));
  const back = norm([-1, 0.75]), fd = dirOf(aFore);
  const tips = [0.08, 0.36, 0.66, 0.98].map((f, i) => {
    const d = norm([lerp(fd[0], back[0], f), lerp(fd[1], back[1], f)]);
    return add(Wr, d, [54, 52, 46, 40][i] * k * lerp(0.4, 1, spread));
  });
  const root = add(S, [-34 * k, 14 * k]);
  const pts = [S, E, Wr, tips[0]];
  for (let i = 1; i < tips.length; i++) {
    const m = [(tips[i - 1][0] + tips[i][0]) / 2, (tips[i - 1][1] + tips[i][1]) / 2];
    pts.push([lerp(m[0], Wr[0], 0.22), lerp(m[1], Wr[1], 0.22)], tips[i]);
  }
  pts.push([lerp(tips[3][0], root[0], 0.5) + 2, lerp(tips[3][1], root[1], 0.5) - 4], root);
  return { pts, S, E, Wr, tips };
}

function drawWing(Ly, wg, membR, boneR, far) {
  const { pts, S, E, Wr, tips } = wg;
  // membrane: darker towards the scallops, a lit band along the arm
  Ly.poly(pts, (x, y) => {
    const dA = Math.abs((x - S[0]) * (E[1] - S[1]) - (y - S[1]) * (E[0] - S[0])) / (Math.hypot(E[0] - S[0], E[1] - S[1]) || 1);
    const dW = Math.hypot(x - Wr[0], y - Wr[1]);
    const l = 0.75 - dW / 120 - (dA < 4 ? -0.15 : 0) + ((Math.floor(x) * 7 + Math.floor(y) * 3) % 11 === 0 ? -0.1 : 0);
    return step(membR, l);
  });
  // the finger bones, the arm and the forearm
  for (const tp of tips) Ly.line(Wr[0], Wr[1], tp[0], tp[1], (s) => step(boneR, 0.55 - s * 0.4));
  Ly.capsule(S[0], S[1], E[0], E[1], far ? 2.5 : 3.2, far ? 1.8 : 2.4, (s, d) => step(boneR, 0.7 - d * 0.25 - s * 0.1));
  Ly.capsule(E[0], E[1], Wr[0], Wr[1], far ? 1.8 : 2.4, far ? 1.2 : 1.6, (s, d) => step(boneR, 0.65 - d * 0.25));
  // a hooked thumb claw at the wrist
  Ly.line(Wr[0], Wr[1], Wr[0] + 3, Wr[1] - 4, boneR[boneR.length - 1]);
}

function leg(Ly, hip, knee, ankle, toeDir, r, R, claws) {
  Ly.capsule(hip[0], hip[1], knee[0], knee[1], r, r * 0.7, (s, d) => step(R, lit(d * 0.3, -0.2 + s * 0.4) + 0.05));
  Ly.capsule(knee[0], knee[1], ankle[0], ankle[1], r * 0.62, r * 0.42, (s, d) => step(R, lit(d * 0.3, 0.2)));
  for (let i = 0; i < 3; i++) {
    const a = toeDir + (i - 1) * 0.32, e = add(ankle, dirOf(a), 6 + (i === 1 ? 1 : 0));
    Ly.capsule(ankle[0], ankle[1], e[0], e[1], 1.6, 1, (s) => step(R, 0.35));
    Ly.set(e[0] + Math.cos(a) * 1.5, e[1] + 1, claws);
  }
}

/**
 * Draw the dragon into a pixelfx frame. (X, Y): world position of the local origin (between the feet, on the floor).
 * flip: face left. Returns world anchors { mouth, mouthDir (radians, world), chest, eye, head }.
 */
export function drawDragon(frame, X, Y, flip, pose, t) {
  const q = { ...DRAGON_POSE, ...pose };
  L = layersFor(frame.z ?? 1); // frame.z: detail (layer pixels per world pixel)
  for (const k in L) L[k].clear();
  const lift = q.lift, rear = q.rear * 0.45;
  // body frame: hip and shoulder, the front tipping up as it rears
  const hip0 = [-16, -33 - lift], sh0 = [15, -40 - lift];
  const hip = hip0, sh = rot(sh0, hip0, -rear);
  const bodyA = Math.atan2(sh[1] - hip[1], sh[0] - hip[0]), mid = [(hip[0] + sh[0]) / 2, (hip[1] + sh[1]) / 2];
  const breathe = Math.sin(t * 2.2) * 0.8 * (1 - q.tuck);

  // ---- far side: wing, legs
  const farW = wing(add(sh, [-2, -10]), q.wing * 0.92, q.spread, 0.82);
  drawWing(L.far, farW, MEMB_FAR, SCALE_FAR, true);
  const stand = 1 - q.tuck;
  const farFoot = [lerp(-6, -14, q.tuck), lerp(0, -18 - lift * 0.0, q.tuck) + (stand > 0 ? 0 : 0)];
  const ground = (p) => [p[0], Math.min(p[1], 0)];
  const fHipKnee = add(hip, [10, 12]);
  leg(L.far, add(hip, [4, 4]), fHipKnee, ground(lift > 4 ? add(hip, [2 - q.tuck * 6, 26 - q.tuck * 6]) : [farFoot[0], -3]), lift > 4 ? 1.9 : 0.15, 6, SCALE_FAR, BONE[1]);
  leg(L.far, add(sh, [0, 6]), add(sh, [4, 18]), ground(lift > 4 ? add(sh, [6, 26 - q.tuck * 8]) : [sh[0] + 6, -3]), lift > 4 ? 1.6 : 0.1, 4, SCALE_FAR, BONE[1]);
  L.far.outline(INK);

  // ---- body: tail, torso, neck, head
  const B = L.body;
  // tail: a curve behind the hip that swishes, tapering to a spade
  const sw = Math.sin(t * 1.7 + q.tail) * 6, tc1 = add(hip, [-30 + q.tailFwd * 20, 14 + sw * 0.4 + q.tailFwd * 14]), tEnd = add(hip, [-74 + q.tailFwd * 150, 34 - lift * 0.3 + sw + q.tailFwd * 4]);
  const TN = 22;
  for (let i = TN; i >= 0; i--) {
    const u = i / TN, p = bez(add(hip, [-6, 0]), tc1, tEnd, u), r = lerp(9, 1.6, Math.pow(u, 0.8));
    B.ellipse(p[0], p[1], r, r, 0, (a, b) => step(SCALE, lit(a, b) - 0.05));
  }
  const tp = bez(add(hip, [-6, 0]), tc1, tEnd, 1), tPrev = bez(add(hip, [-6, 0]), tc1, tEnd, 0.92), td = norm([tp[0] - tPrev[0], tp[1] - tPrev[1]]);
  B.poly([add(tp, [-td[1], td[0]], 5), add(tp, td, 9), add(tp, [td[1], -td[0]], 5), add(tp, td, -2)], (x, y) => step(MEMB, 0.6));
  // torso, belly plates below
  B.ellipse(mid[0], mid[1] + breathe * 0.3, 28 + breathe * 0.4, 17 + breathe * 0.5, bodyA, (u, v, x, y) => {
    if (v > 0.32) {
      const plate = Math.floor((u + 1) * 7) % 2;
      return step(BELLY, lit(u, v, 0.1) - plate * 0.12);
    }
    return step(SCALE, lit(u, v));
  });
  // haunch over the hip
  B.ellipse(hip[0] + 1, hip[1] + 5, 13, 14, -0.3, (u, v) => step(SCALE, lit(u, v) + 0.03));
  // neck: from the shoulder up and out to the head
  const nb = add(sh, [4, -4]);
  const raised = add(nb, [12, -28]), fwd = add(nb, [32, -4]);
  const headP = [lerp(raised[0], fwd[0], q.neck), lerp(raised[1], fwd[1], q.neck)];
  const nCtl = [lerp(nb[0] + 4, nb[0] + 18, q.neck), lerp(nb[1] - 26, nb[1] - 18, q.neck)];
  const NN = 16;
  for (let i = 0; i <= NN; i++) {
    const u = i / NN, p = bez(nb, nCtl, headP, u), r = lerp(11, 6.5, u);
    const p2 = bez(nb, nCtl, headP, Math.min(1, u + 0.05)), na = Math.atan2(p2[1] - p[1], p2[0] - p[0]);
    B.ellipse(p[0], p[1], r, r, na, (a, b) => (b > 0.45 && i % 2 === 0 ? step(BELLY, lit(a, b, 0.15)) : b > 0.45 ? step(BELLY, lit(a, b, 0.05)) : step(SCALE, lit(a, b))));
  }
  // head: a long skull pointed by the neck's end and the head pitch
  const pe = bez(nb, nCtl, headP, 0.92), hA = Math.atan2(headP[1] - pe[1], headP[0] - pe[0]) * 0.35 + q.head + lerp(0.1, 0.25, q.neck);
  const hd = dirOf(hA), hn = [-hd[1], hd[0]]; // hn points down-ish (below the head)
  const skull = add(headP, hd, 3);
  B.ellipse(skull[0], skull[1], 10.5, 8, hA, (u, v) => step(SCALE, lit(u, v, 0.05)));
  // lower jaw, swung open around the hinge
  const hinge = add(add(headP, hd, 0), hn, 3), jawA = hA + q.jaw * 0.7;
  const jd = dirOf(jawA), jn = [-jd[1], jd[0]];
  const jawPts = [add(hinge, jn, -1.5), add(add(hinge, jd, 22), jn, -0.5), add(add(hinge, jd, 21), jn, 2), add(hinge, jn, 4.5)];
  // mouth inside, between the jaws
  if (q.jaw > 0.05) B.poly([hinge, add(add(headP, hd, 23), hn, 1), add(add(hinge, jd, 21), jn, -0.5)], (x, y) => step(MOUTH, 0.5 + 0.4 * Math.sin(x + y)));
  B.poly(jawPts, (x, y) => step(BELLY, 0.45));
  // upper jaw / snout
  const snoutTip = add(add(headP, hd, 25), hn, 0.5);
  B.poly([add(add(headP, hd, 2), hn, -6), add(add(headP, hd, 16), hn, -5.5), add(snoutTip, hn, -1.5), add(snoutTip, hn, 1.5), add(add(headP, hd, 2), hn, 2.5)], (x, y) => {
    const along = (x - headP[0]) * hd[0] + (y - headP[1]) * hd[1], across = (x - headP[0]) * hn[0] + (y - headP[1]) * hn[1];
    return step(SCALE, 0.62 - across * 0.08 - along * 0.006);
  });
  // spikes down the neck and back, fins of bone
  for (let i = 1; i < NN; i += 2) {
    const u = i / NN, p = bez(nb, nCtl, headP, u), p2 = bez(nb, nCtl, headP, u + 0.05), na = Math.atan2(p2[1] - p[1], p2[0] - p[0]);
    const up = [Math.sin(na), -Math.cos(na)], r = lerp(9, 5, u), base = add(p, up, r - 1), tip = add(add(base, up, lerp(5, 3, u)), dirOf(na), -2);
    B.poly([add(base, dirOf(na), -2), tip, add(base, dirOf(na), 2)], BONE[1]);
  }
  for (let i = 0; i < 6; i++) {
    const u = i / 6, p = [lerp(sh[0] - 4, hip[0] - 4, u), lerp(sh[1] - 14, hip[1] - 13, u) - Math.sin(u * Math.PI) * 2];
    B.poly([[p[0] - 2.5, p[1] + 2], [p[0] - 4, p[1] - 4], [p[0] + 2, p[1] + 2]], BONE[1]);
  }
  B.outline(INK);
  // horns sweeping back from the skull, drawn over the outline so they stay crisp
  const hornBase = add(add(headP, hd, -1), hn, -5);
  for (const [len, lean, wdt] of [[13, -0.55, 2.2], [9, -0.25, 1.6]]) {
    const ha2 = hA + Math.PI + lean, e1 = add(hornBase, dirOf(ha2), len * 0.6), e2 = add(e1, dirOf(ha2 + 0.5), len * 0.5);
    B.capsule(hornBase[0], hornBase[1], e1[0], e1[1], wdt, wdt * 0.7, (s, d) => step(BONE, 0.7 - d * 0.3));
    B.capsule(e1[0], e1[1], e2[0], e2[1], wdt * 0.7, 0.5, (s, d) => step(BONE, 0.85 - d * 0.3));
  }
  // teeth: a row of pale points along both jaws when the mouth is open
  if (q.jaw > 0.15)
    for (let i = 0; i < 4; i++) {
      const a = add(add(headP, hd, 9 + i * 3), hn, 2), b = add(add(hinge, jd, 8 + i * 3), jn, -1);
      B.set(a[0], a[1], BONE[3]); B.set(b[0], b[1], BONE[3]);
    }
  // nostril and brow
  const nos = add(add(headP, hd, 22), hn, -1.5), eye = add(add(headP, hd, 6), hn, -3);
  B.set(nos[0], nos[1], INK);
  B.line(eye[0] - 3 * hd[0] - 1, eye[1] - 2, eye[0] + 3 * hd[0], eye[1] - 1.5, SCALE[0]);
  if (q.eyes > 0) { B.set(eye[0], eye[1], EYE); B.set(eye[0] + hd[0], eye[1] + hd[1], EYE_HOT); } else B.set(eye[0], eye[1], SCALE[0]);

  // ---- near side: legs and wing
  const N = L.near;
  if (lift > 4) {
    leg(N, add(hip, [0, 6]), add(hip, [12, 18 - q.tuck * 4]), add(hip, [6 - q.tuck * 6, 30 - q.tuck * 8]), 1.7, 7.5, SCALE, BONE[2]);
    leg(N, add(sh, [-2, 8]), add(sh, [6, 18]), add(sh, [10, 25 - q.tuck * 6]), 1.4, 5, SCALE, BONE[2]);
  } else {
    const st = q.step, s1 = Math.sin(st * Math.PI * 2), s2 = Math.sin(st * Math.PI * 2 + Math.PI);
    const up1 = st ? Math.max(0, Math.cos(st * Math.PI * 2)) * 3 : 0, up2 = st ? Math.max(0, -Math.cos(st * Math.PI * 2)) * 3 : 0;
    leg(N, add(hip, [0, 6]), add(hip, [12, 16]), [hip[0] - 2 + s1 * 5, -3 - up1], 0.05, 8, SCALE, BONE[2]);
    leg(N, add(sh, [-2, 8]), add(sh, [-4, 22]), [sh[0] + 4 + s2 * 5, -3 - up2], 0.05, 5.5, SCALE, BONE[2]);
  }
  N.outline(INK);
  const nearW = wing(add(sh, [-6, -12]), q.wing, q.spread, 1);
  const T = L.top;
  drawWing(T, nearW, MEMB, SCALE, false);
  T.outline(INK);

  // stamp back to front
  const WHITE_ = hex("#ffffff"), tint = q.flash > 0 ? (c) => mix(c, WHITE_, q.flash) : null;
  L.far.stamp(frame, X, Y, flip, tint);
  B.stamp(frame, X, Y, flip, tint);
  N.stamp(frame, X, Y, flip, tint);
  T.stamp(frame, X, Y, flip, tint);

  const s = flip ? -1 : 1, W2 = (p) => [X + s * p[0], Y + p[1]];
  const mouth = add(add(headP, hd, 23), hn, 3);
  const mDir = hA + q.jaw * 0.3;
  return {
    mouth: W2(mouth), mouthDir: flip ? Math.PI - mDir : mDir,
    chest: W2(add(sh, [6, 8])), belly: W2(add(mid, [6, 12])), eye: W2(eye), head: W2(headP),
    wingTip: W2(nearW.tips[0]), body: W2(mid),
  };
}
