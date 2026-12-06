// "The King and the Dragon" v3: the 20 s promo fight. The dragon never stands still (prowls, pounces, flies, dives,
// gets knocked back), the two swap sides five times, the camera tracks both and punches in on every impact.
// Beat map: 01_Script/script_v3_promo_fight.md. Every frame is a pure function of t, so HyperFrames can seek it.

import { createFrame, clearFrame, poseAt, READY, hex, clamp } from "../lib/pixelfx/core/index.js";
import { drawBackdrop, drawPillars, drawFloor, drawAsh } from "./arena.js";
import { drawDragon } from "./dragon.js";
import { drawKing, drawCrown, addLight } from "./hero.js";
import { splitForFighters, mergeLayers } from "./compose.js";
import { CFG } from "./config.js";
import { drawBreath, drawInhale, drawHit, drawDownwash, drawSmokeBank, drawBolt, drawArcs, drawAura, drawSlashArc, drawRubble } from "./fx.js";

// Example film for ast-pixel-films: made for 20 s; runs landscape or portrait (the camera fits by width).
export const DURATION = 20, OUT_W = CFG.W, OUT_H = CFG.H;
const sm = (u) => u * u * (3 - 2 * u);
const seg = (t, a, b) => clamp((t - a) / (b - a));
const lerp = (a, b, u) => a + (b - a) * u;
const EASE = { line: (u) => u, out: (u) => 1 - (1 - u) ** 3, in: (u) => u * u * u, snap: (u) => (u < 1 ? 0 : 1) };

// ---- hit-stops, shakes, flashes, punch-ins
const HOLDS = [[3.5, 0.08], [4.5, 0.06], [6.3, 0.08], [8.5, 0.06], [17.0, 0.12]];
const SHAKES = [[1.6, 2], [3.0, 3], [3.5, 3], [4.5, 2], [6.3, 5], [8.0, 5], [8.5, 2], [9.5, 2], [10.45, 3], [12.5, 3], [13.0, 4], [15.5, 3], [17.0, 6], [17.5, 4], [18.0, 3]];
const PUNCH = [3.5, 4.5, 6.3, 8.0, 8.5, 9.5, 17.0];
export const CUES = { HOLDS, SHAKES, PUNCH };
function actionTime(t) {
  for (const [a, d] of HOLDS) if (t >= a && t < a + d) return a;
  return t;
}
function shake(t) {
  let dx = 0, dy = 0;
  for (const [a, amp] of SHAKES) {
    const g = t - a;
    if (g < 0 || g > 0.3) continue;
    const k = amp * (1 - g / 0.3), n = Math.floor(g * 60);
    dx += Math.round(Math.sin(n * 2.4) * k);
    dy += Math.round(Math.cos(n * 3.7) * k * 0.7);
  }
  return [dx, dy];
}
const STRIKES = [[0.0, -60, [-70, 0], 11], [1.6, -90, "tip", 12], [12.5, -150, "king", 13], [13.0, -60, "king", 14],
  [19.0, -60, [-50, 0], 15], [19.2, 50, [40, 0], 16], [19.5, -30, [-25, 0], 17], [19.5, 20, [14, 0], 18]];
const FLASHES = [[0.0, 1], [1.6, 0.8], [3.5, 0.6], [6.3, 0.9], [8.0, 0.4], [9.5, 0.6], [12.5, 0.9], [13.0, 1], [17.0, 1], [19.5, 0.9]];
function flashAt(t) {
  let k = 0;
  for (const [a, s] of FLASHES) {
    const g = t - a;
    if (g < 0 || g > 0.3) continue;
    k = Math.max(k, s * (g < 0.067 ? 1 : 0.5 * (1 - (g - 0.067) / 0.233)));
  }
  return k;
}
// facing timelines: [from time, faces left?]
const faceAt = (L, t) => { let f = L[0][1]; for (const [a, v] of L) if (t >= a) f = v; return f; };
const arcAt = (J, t) => { let y = 0; for (const [a, b, h] of J) if (t > a && t < b) { const u = (t - a) / (b - a); y += 4 * u * (1 - u) * h; } return y; };

// ---- the king (poses are drawn facing right; KFACE mirrors him)
const GUARD = { ...READY, weapon: "sword", fx: 12, fy: -19, sa: -0.75 };
const RAISED = { crouch: 3, weapon: "sword", two: true, fx: 3, fy: -37, sa: -1.45, ffx: 6, fbx: -6, turn: 0.4 };
const LOW = { crouch: 1, weapon: "sword", fx: 8, fy: -15, sa: 1.25, ffx: 5, fbx: -5 };
const CUT = { crouch: 4, lean: 5, weapon: "sword", fx: 22, fy: -24, sa: -0.25, ffx: 13, fbx: -10, bx: 2, by: -22 };
const DOWN = { crouch: 10, lean: 12, weapon: "sword", fx: 12, fy: -6, sa: 0.1, bx: 6, by: -4, ffx: 4, fbx: -10 };
const KNEEL = { crouch: 10, lean: 6, weapon: "sword", fx: 14, fy: -6, sa: 1.35, bx: 8, by: -14, ffx: 8, fbx: -12 };
const DASH = { ...GUARD, crouch: 6, lean: 9, fx: 15, fy: -15, sa: -0.25 };
const AIR = { ...GUARD, crouch: 0, ffx: 6, ffy: -14, fbx: -4, fby: -12, fx: -4, fy: -30, sa: -2.3 };
const AIRCUT = { ...CUT, fx: 22, fy: -30, sa: 0.5, ffx: 8, ffy: -10, fbx: -8, fby: -6 };
const BLOCK = { crouch: 6, lean: 6, weapon: "sword", two: true, fx: 13, fy: -26, sa: -1.5, ffx: 10, fbx: -10 };
const JAWS = { crouch: 5, lean: -4, weapon: "sword", two: true, fx: 8, fy: -31, sa: 0, bx: 3, by: -31, ffx: 8, fbx: -10 };
const ROLL = { crouch: 10, lean: 12, weapon: "sword", fx: 8, fy: -10, sa: 0.2, ffx: 6, fbx: -6 };
const KING = [
  [0, { ...LOW, x: -70 }],
  [1.5, { ...LOW, x: -70 }],
  [1.62, { ...RAISED, x: -70 }, "out"],
  [2.4, { ...RAISED, x: -70, crouch: 5, lean: 2 }],
  [2.55, { ...DOWN, x: -62, ghost: 1 }, "out"],
  [2.92, { ...DOWN, x: -20, ghost: 1 }, "line"],
  [3.08, { ...GUARD, x: -18, crouch: 7 }, "out"],
  [3.3, { ...GUARD, x: -20, crouch: 6, lean: 6 }],
  [3.45, { ...DASH, x: -40, ghost: 1 }, "line"],
  [3.5, { ...CUT, x: -42, fy: -30, sa: -0.5 }, "snap"],
  [3.9, { ...GUARD, x: -28, crouch: 7 }, "out"],
  [4.15, { ...AIR, x: -42 }, "out"],
  [4.5, { ...AIRCUT, x: -70, ghost: 1 }, "snap"],
  [4.8, { ...GUARD, x: -64, crouch: 8 }, "in"],
  [5.15, { ...GUARD, x: -44 }, "out"],
  [5.3, { ...BLOCK, x: -44 }, "snap"],
  [6.25, { ...BLOCK, x: -42, crouch: 7, lean: 8 }],
  [6.5, { ...BLOCK, x: 6, crouch: 8, lean: 9, fy: -22, sa: -1.2 }, "out"],
  [6.75, { ...GUARD, x: 8 }, "out"],
  [7.1, { ...GUARD, x: 6, fx: 10, fy: -24, sa: -1.1 }],
  [7.55, { ...GUARD, x: 6, crouch: 7 }],
  [7.95, { ...ROLL, x: 60, ghost: 1 }, "out"],
  [8.25, { ...GUARD, x: 60, crouch: 7 }, "out"],
  [8.45, { ...DASH, x: 30, ghost: 1 }, "line"],
  [8.5, { ...CUT, x: 26, fx: 20, fy: -14, sa: 0.35 }, "snap"],
  [8.9, { ...GUARD, x: 30, crouch: 7 }, "out"],
  [9.35, { ...GUARD, x: 34, crouch: 7 }],
  [9.45, { ...JAWS, x: 34 }, "snap"],
  [9.95, { ...JAWS, x: 32, crouch: 6, lean: -6, fy: -30, by: -30, sa: 0.05 }],
  [10.25, { x: -30, lean: -10, weapon: "sword", fx: -6, fy: -30, sa: -2.4, ffx: 8, ffy: -10, fbx: -4, fby: -4, ghost: 1 }, "out"],
  [10.45, { ...DOWN, x: -100 }, "snap"],
  [11.85, { ...DOWN, x: -100 }],
  [12.05, { ...DOWN, x: -100, crouch: 9, lean: 10, fx: 14, fy: -5, bx: 14, by: -6 }],
  [12.3, { x: -100, crouch: 7, lean: 2, weapon: "sword", fx: 12, fy: -8, sa: 0.3, bx: 2, by: -36, ffx: 6, fbx: -8 }],
  [12.55, { ...GUARD, x: -100 }, "out"],
  [12.9, { ...RAISED, x: -100 }, "out"],
  [13.45, { ...RAISED, x: -100, crouch: 5 }],
  [13.6, { ...DASH, x: -98 }, "out"],
  [14.45, { ...DASH, x: -80, ghost: 1 }, "line"],
  [14.98, { ...DASH, x: -62, ghost: 1 }, "line"],
  [15.42, { ...DASH, x: 92, ghost: 1 }, "line"],
  [15.62, { ...GUARD, x: 94, crouch: 7 }, "out"],
  [15.8, { ...AIR, x: 70 }, "out"],
  [15.98, { ...GUARD, x: 50, crouch: 7 }, "in"],
  [16.4, { ...RAISED, x: 46, crouch: 7 }, "out"],
  [16.95, { ...RAISED, x: 10, crouch: 0, fx: 0, fy: -40, sa: -1.9, ffx: 6, ffy: -12, fbx: -6, fby: -6 }, "out"],
  [17.0, { ...CUT, x: 6, fx: 22, fy: -14, sa: 1.1, ffx: 8, ffy: -10, fbx: -8, fby: -6 }, "snap"],
  [17.5, { ...CUT, x: 0, crouch: 8, fx: 20, fy: -10, sa: 1.2 }, "in"],
  [18.0, { ...KNEEL, x: 0 }, "snap"],
  [18.5, { ...KNEEL, x: 0 }],
  [18.9, { ...RAISED, x: 0 }, "out"],
];
const KFACE = [[0, false], [2.95, true], [7.05, false], [8.15, true], [10.2, false], [15.55, true]];
const KJUMPS = [[4.0, 4.75, 30], [10.0, 10.45, 62], [15.66, 15.96, 16], [16.45, 17.45, 42]];
const RUNS = [[3.3, 3.45, 6], [5.0, 5.15, 6], [8.3, 8.45, 6], [13.6, 15.42, 6], [15.98, 16.35, 5]];
function kingPose(ta) {
  let q = { ...poseAt(KING, ta) };
  for (const [a, b, rate] of RUNS)
    if (ta > a && ta < b) {
      const ph = (Math.floor(ta * 24) / 24) * rate * Math.PI * 2, s = Math.sin(ph), c = Math.cos(ph);
      q = { ...q, ffx: 3 + 11 * s, fbx: 1 - 11 * s, ffy: -3 - 5 * Math.max(0, c), fby: -3 - 5 * Math.max(0, -c), y: (q.y ?? 0) - Math.abs(s) * 2 };
    }
  q.y = (q.y ?? 0) - arcAt(KJUMPS, ta);
  if (ta > 9.45 && ta < 9.95) { const j = Math.floor(ta * 20) % 2; q = { ...q, fy: q.fy + j, by: (q.by ?? 0) + j }; }
  q.flip = faceAt(KFACE, ta);
  return q;
}
function charge(ta) {
  if (ta < 1.6) return 0;
  if (ta < 10.0) return lerp(1, 0.6, seg(ta, 2.2, 3.0));
  if (ta < 12.5) return 0.08;
  if (ta < 13.0) return 0.5;
  return 1.3;
}

// ---- the dragon: per-field keys (third item: easing into that key)
const DK = [
  [0, { x: 150, lift: 0, rear: 0, neck: 0.5, head: 0, jaw: 0, wing: 0.2, spread: 0.3, tuck: 0, tailFwd: 0, eyes: 1 }],
  [1.0, { x: 100, wing: 0.2, spread: 0.3, rear: 0, jaw: 0, neck: 0.5, head: 0 }, "line"],
  [1.18, { x: 92, wing: 0.95, spread: 1, rear: 0.35, jaw: 0.5, head: -0.2, neck: 0.3 }],
  [1.55, { x: 82, rear: 0.2, jaw: 0.3, wing: 0.8, head: 0 }],
  [1.72, { x: 98, rear: 0.55, head: -0.6, jaw: 1, neck: 0.15 }, "out"],
  [2.1, { x: 94, rear: 0.3, jaw: 0.5, head: -0.2, neck: 0.3, wing: 0.7 }],
  [2.5, { x: 82, rear: -0.4, neck: 0.75, head: 0.25, jaw: 0.3, wing: 0.5, lift: -5 }],
  [2.56, { lift: 0 }],
  [3.0, { x: -118, rear: -0.2, neck: 0.8, head: 0.2, jaw: 0.5, wing: 0.4, lift: 0 }],
  [3.12, { x: -128, rear: 0.1 }, "out"],
  [3.45, { x: -94, rear: -0.4, neck: 1, head: 0.35, jaw: 1 }, "in"],
  [3.5, { x: -92 }],
  [3.62, { x: -108, neck: 0.7, head: -0.45, jaw: 0.6, rear: 0.2 }, "out"],
  [3.9, { x: -124, rear: 0, neck: 0.6, head: 0, jaw: 0.3 }],
  [4.3, { x: -118, neck: 0.7, jaw: 0.5, head: 0.1 }],
  [4.5, { x: -118, rear: 0 }],
  [4.62, { x: -134, head: -0.7, neck: 0.3, rear: 0.5, jaw: 0.8 }, "out"],
  [4.9, { x: -154, rear: 0.2, head: -0.2, jaw: 0.4, neck: 0.4, lift: 0 }],
  [5.2, { x: -148, lift: 22, rear: 0.1, neck: 0.6, jaw: 0.3 }],
  [5.35, { neck: 0.9, head: 0.3, jaw: 1, rear: 0 }],
  [6.25, { x: -146, lift: 22, neck: 0.85, head: 0.25, jaw: 0.9, rear: 0 }],
  [6.45, { x: -180, lift: 32, neck: 0.4, head: -0.5, jaw: 0.3, rear: 0.5 }, "out"],
  [6.6, { x: -172, lift: 40 }],
  [7.0, { x: -20, lift: 82, tuck: 0.4, rear: 0.2, neck: 0.5, head: 0.1, jaw: 0.3 }, "line"],
  [7.4, { x: 116, lift: 70, tuck: 0.2 }, "out"],
  [7.55, { x: 122, lift: 72, rear: 0.4, neck: 0.3, jaw: 0.7 }],
  [8.0, { x: -18, lift: 0, tuck: 0.2, rear: -0.5, neck: 0.95, head: 0.5, jaw: 1 }, "in"],
  [8.12, { x: -26, lift: -5, rear: -0.2, tuck: 0 }, "out"],
  [8.3, { x: -22, lift: 0, rear: 0, neck: 0.7, head: 0.2, jaw: 0.4 }],
  [8.5, { x: -20, rear: 0 }],
  [8.62, { x: -40, rear: 0.5, head: -0.5, jaw: 0.9, neck: 0.4 }, "out"],
  [8.95, { x: -50, rear: 0.1, neck: 0.6, head: 0, jaw: 0.4 }],
  [9.4, { x: -26, rear: -0.3, neck: 1, head: 0.7, jaw: 0.6 }, "in"],
  [9.95, { x: -22, neck: 1, head: 0.7, jaw: 0.5, rear: -0.2 }],
  [10.15, { x: -6, neck: 0.3, head: -0.7, jaw: 0.6, rear: 0.45 }, "out"],
  [10.6, { x: 14, rear: 0.1, neck: 0.5, head: 0, jaw: 0.3 }],
  [11.3, { x: -30, neck: 0.8, head: 0.2, jaw: 0.6 }],
  [11.8, { x: -6, neck: 0.5, head: -0.1, jaw: 0.3, rear: 0.2 }],
  [12.3, { x: -28, neck: 0.75, head: 0.1, jaw: 0.5, rear: 0, wing: 0.4 }],
  [12.6, { x: -4, rear: 0.45, head: -0.4, wing: 0.95, spread: 1 }, "out"],
  [13.3, { x: 18, rear: 0.2, wing: 0.6, neck: 0.5, head: 0, jaw: 0.4 }],
  [13.5, { neck: 0.95, head: 0.3, jaw: 1, rear: 0 }],
  [14.45, { x: 6, neck: 0.9, jaw: 1, rear: 0, lift: 0 }],
  [14.6, { x: 22, rear: 0.5, jaw: 0.4, neck: 0.3 }],
  [14.95, { x: 92, rear: 0, neck: 0.6, head: 0.1, jaw: 0.4, lift: 0 }, "out"],
  [15.06, { x: 96, rear: -0.4, neck: 0.8, lift: -4 }],
  [15.1, { lift: 0 }],
  [15.5, { x: -62, rear: -0.2, neck: 0.8, jaw: 0.7, lift: 0, tailFwd: 0 }],
  [15.6, { x: -68, rear: 0.1 }, "out"],
  [15.76, { tailFwd: 1 }],
  [15.98, { x: -70, tailFwd: 0, rear: 0.2, neck: 0.6 }],
  [16.35, { x: -92, rear: 0.85, wing: 1, spread: 1, neck: 0.1, head: -0.4, jaw: 0.9 }],
  [17.0, { x: -104, rear: 0.85, wing: 1, head: -0.4, neck: 0.1, lift: 0, eyes: 1, jaw: 0.9 }],
  [17.12, { x: -112, rear: 0.6, head: -0.8, jaw: 1, wing: 0.6 }, "out"],
  [17.5, { x: -118, rear: 0, lift: -12, neck: 1, head: 0.9, jaw: 0.25, wing: -1, spread: 1, eyes: 0 }],
];
const DFACE = [[0, true], [3.02, false], [7.47, true], [8.6, false], [10.6, true], [15.55, false]];
const DJUMPS = [[2.56, 3.0, 64], [14.6, 14.95, 30], [15.1, 15.5, 56]];
function keysAt(K, ta) {
  const out = {};
  for (const [, p] of K) for (const k in p) out[k] ??= p[k];
  for (const k in out) {
    let a = null, b = null;
    for (const key of K) {
      if (!(k in key[1])) continue;
      if (key[0] <= ta) a = key;
      else { b = key; break; }
    }
    const e = b && EASE[b[2]] ? EASE[b[2]] : sm;
    out[k] = !a ? b[1][k] : !b ? a[1][k] : lerp(a[1][k], b[1][k], e((ta - a[0]) / (b[0] - a[0])));
  }
  return out;
}
function dragonPose(ta) {
  const q = keysAt(DK, ta), tq = Math.floor(ta * 12) / 12;
  q.lift += arcAt(DJUMPS, ta);
  q.flip = faceAt(DFACE, ta);
  // always alive: breathing neck, a restless head, a whipping tail
  q.neck = clamp(q.neck + Math.sin(tq * 2.3) * 0.06, -1, 1);
  q.head += Math.sin(tq * 3.1 + 1) * 0.08;
  q.tail = tq * 3;
  const flying = (ta > 5.0 && ta < 7.5) || DJUMPS.some(([a, b]) => ta > a && ta < b);
  if (ta > 5.0 && ta < 7.5) { q.wing = Math.sin(tq * 3.4 * Math.PI * 2) * 0.95; q.spread = 1; }
  else if (ta >= 7.5 && ta < 8.02) { q.wing = 0.85; q.spread = 0.75; }
  else if (flying) { q.wing = 0.9; q.spread = 1; }
  else q.wing += Math.sin(tq * 3) * 0.05;
  // hovering: it drifts and bobs in the air instead of hanging still
  if (ta > 5.2 && ta < 6.3) { q.x += Math.sin(tq * 5) * 9; q.lift += Math.sin(tq * 7.5) * 5; }
  if (q.lift < 4) q.step = q.x / 22;
  q.bob = q.lift < 4 ? Math.round(Math.sin(tq * 5)) : 0;
  return q;
}

/** Where everyone is: used by the camera and by tools/motion_check.mjs. */
export function track(ta) {
  const k = kingPose(ta), d = dragonPose(ta);
  return { kx: k.x ?? 0, ky: k.y ?? 0, kflip: k.flip, dx: d.x, lift: d.lift, dflip: d.flip, dcx: d.x + (d.flip ? -22 : 22),
    actors: [{ name: "king", x: k.x ?? 0, y: k.y ?? 0 }, { name: "dragon", x: d.x + (d.flip ? -22 : 22), y: -d.lift }] };
}

// ---- the camera: tracks the midpoint of both fighters, zooms to fit them, with set framings and punch-ins
function trackCam(ta) {
  let mx = 0, dist = 0, lift = 0;
  for (const dt of [0, 0.08, 0.16]) {
    const p = track(Math.max(0, ta - dt));
    mx += (p.kx + p.dcx) / 6; dist += Math.abs(p.kx - p.dcx) / 3; lift += Math.max(0, p.lift) / 3;
  }
  const s = clamp(OUT_W / (dist * 1.3 + 200), OUT_W / 370, OUT_W / 226);
  return { x: mx, y: -52 - lift * 0.55, s };
}
const SHOTS = [ // [from, to, fn(ta, tracked cam, positions) -> cam]
  [0.0, 1.0, (ta, c) => ({ x: lerp(-10, c.x, seg(ta, 0, 1)), y: -60, s: lerp(5.4, 5.8, seg(ta, 0, 1)) })],
  [1.0, 1.5, (ta, c, p) => ({ x: p.dx - 40, y: -66, s: lerp(10, 11, seg(ta, 1, 1.5)) })],
  [1.5, 2.0, (ta, c, p) => ({ x: p.kx + 8, y: -40, s: lerp(9, 9.6, seg(ta, 1.5, 2)) })],
  [2.0, 2.5, (ta, c, p) => ({ x: lerp(p.kx + 40, c.x, seg(ta, 2, 2.5)), y: -50, s: lerp(8, 6.5, seg(ta, 2, 2.5)) })],
  [11.0, 12.0, (ta, c, p) => ({ x: p.kx + 18, y: -22, s: 9.5 + seg(ta, 11, 12) })],
  [12.0, 12.5, (ta, c, p) => ({ x: p.kx + 6, y: -28, s: 11 })],
  [12.5, 13.0, (ta, c, p) => ({ x: p.kx + 2, y: -34, s: lerp(13, 14, seg(ta, 12.5, 13)) })],
  [13.0, 13.5, (ta, c) => ({ x: c.x, y: lerp(-110, -66, sm(seg(ta, 13, 13.5))), s: 5.6 })],
  [18.0, 18.5, (ta, c, p) => ({ x: p.kx + 4, y: -22, s: 10.5 })],
  [18.5, 20.0, (ta, c, p) => ({ x: p.kx + 2, y: -36, s: lerp(8, 11.5, seg(ta, 18.5, 20)) })],
];
function camera(t, ta) {
  const c = trackCam(ta), p = track(ta);
  const shot = SHOTS.find((q) => t >= q[0] && t < q[1]);
  let cam = shot ? shot[2](ta, c, p) : c;
  if (shot) cam = { ...cam, s: cam.s * OUT_W / 1920 };
  if (OUT_H > OUT_W) cam = { ...cam, s: cam.s * 1.2, y: cam.y - (OUT_H / cam.s / 1.2) * 0.05 }; // portrait: floor in the lower third, action mid-frame
  for (const a of PUNCH) {
    const g = t - a;
    if (g >= -0.02 && g < 0.16) cam = { x: cam.x, y: cam.y + 8, s: cam.s * 1.45 };
  }
  return cam;
}

function ambient(t) {
  if (t < 0.5) return 0.06;
  if (t < 1.0) return 0.22;
  if (t < 1.5) return 0.4;
  if (t < 12.9) return 0.8;
  if (t < 18.5) return 0.62;
  return lerp(0.62, 0.0, seg(t, 18.5, 19.0));
}

const BREATHS = [[5.35, 0.95, 1, 6], [13.5, 1.0, 1.3, 9]];
const frames = new Map();
function frameFor(w, h) {
  const k = w + "x" + h;
  if (!frames.has(k)) frames.set(k, createFrame(w, h));
  return frames.get(k);
}
let dummy = null;
const scratch = () => dummy ?? (dummy = createFrame(1, 1));
const mirA = (a, left) => (left ? Math.PI - a : a);

export function renderFrame(t) {
  const ta = actionTime(t), kq = kingPose(ta), kx = kq.x ?? 0, kL = kq.flip, kS = kL ? -1 : 1;
  const cam = camera(t, ta), [sx, sy] = shake(t);
  cam.s *= CFG.PIXEL ?? 0.75; // pixel size: 1 chunky, 0.75 medium (default), 0.5 fine
  const w = Math.round(OUT_W / cam.s), h = Math.round(OUT_H / cam.s), back = frameFor(w, h);
  clearFrame(back);
  back.ox = Math.round(cam.x - w / 2) + sx;
  back.oy = Math.round(cam.y - h / 2) + sy;
  // world into back, fighters into g (CFG.DETAIL x finer pixels), every effect into f (in front)
  const S = splitForFighters(back, CFG.DETAIL ?? 1), g = S.detail;
  let f = S.front;
  const end = t >= 19.0, storm = clamp((t - 12.4) / 0.4);

  let D = null;
  const dq = dragonPose(ta);
  if (!end) {
    const scorch = [];
    if (ta > 5.6) scorch.push({ x: -100, r: 22, k: clamp((ta - 5.6) * 3), heat: clamp(1 - (ta - 6.4) / 3) });
    if (ta > 8.0) scorch.push({ x: -26, r: 18, k: 0.8, heat: clamp(1 - (ta - 8.0) / 1.5) });
    if (ta > 13.7) scorch.push({ x: -80, r: 30, k: clamp((ta - 13.7) * 3), heat: clamp(1 - (ta - 15) / 2) });
    drawBackdrop(back, t, cam, storm);
    drawPillars(back, t, cam);
    drawFloor(back, t, cam, scorch);
    drawSmokeBank(back, t, -230, 170, ta > 6.4 ? clamp((ta - 6.4) / 0.6) * 0.7 : 0, 0);
    const hit = (a, d) => ta - a >= 0 && ta - a < d;
    dq.flash = hit(17.0, 0.12) || hit(3.5, 0.08) || hit(4.5, 0.08) || hit(8.5, 0.08) || hit(9.5, 0.05) ? 1 : 0;
    D = drawDragon(g, Math.round(dq.x), dq.bob, dq.flip, dq, t);
    if (dq.eyes > 0.5) {
      addLight(f, D.eye[0], D.eye[1], hex("#ffd84a"), t > 1.0 && t < 1.5 ? 1.5 : 0.6);
      if (t > 1.0 && t < 1.5) drawAura(f, D.eye, t, 0.8, 8);
    }
  }

  // the king: aura behind, blue after-images, the body, arcs over him
  const ch = charge(ta);
  const ghosts = [];
  if (kq.ghost) for (const [dt, k] of [[0.04, 1], [0.08, 0.7], [0.12, 0.45], [0.16, 0.25]]) { const g = kingPose(ta - dt); ghosts.push({ pose: g, k, flip: g.flip }); }
  const flow = clamp(0.3 + ch * 0.6 + (kq.ghost ? 0.5 : 0));
  const crownOn = !(ta >= 10.05 && ta < 12.3);
  const blueEye = ta > 12.5 || (ta > 1.62 && ta < 10.05) ? hex("#bff0ff") : null;
  const pre = drawKing(scratch(), 0, 0, kq, { flip: kL });
  drawAura(f, pre.chest, t, ch, 18 + ch * 10);
  const K = drawKing(g, 0, 0, kq, { t, flow, ghosts, ghostC: hex("#7fd0ff"), ghostK: 0.22, crown: crownOn, eye: blueEye, flip: kL });
  if (ch > 0.05) {
    const P = K.P, mid = [(K.hand[0] + K.tip[0]) / 2, (K.hand[1] + K.tip[1]) / 2];
    drawArcs(f, [P("handN"), P("elbowN"), P("shoulderN"), P("head"), P("chest"), P("pelvis"), P("kneeN"), P("ankleN"), P("handF"), K.tip, mid], t, Math.min(1, ch), Math.round(1 + ch * 3), 3);
    drawArcs(f, [K.hand, K.tip, mid], t + 0.03, Math.min(1, ch * 1.2), 2, 7);
  }
  if (blueEye) addLight(f, K.head[0] + 3 * kS, K.head[1] - 1, hex("#9fe4ff"), ta > 12.5 && ta < 13.0 ? 1.5 : 0.6);
  // the crown flies off in the throw, bounces, rolls, and goes back on his head
  if (!crownOn) {
    let cx, cy;
    if (ta < 10.5) { const u = seg(ta, 10.05, 10.5); cx = lerp(30, -74, u); cy = lerp(-42, 0, u) - Math.sin(u * Math.PI) * 30; }
    else if (ta < 12.05) { const u = seg(ta, 10.5, 10.9); cx = lerp(-74, -80, sm(u)); cy = -Math.abs(Math.sin(u * 9)) * 4 * (1 - u); }
    else { const u = sm(seg(ta, 12.05, 12.3)); cx = lerp(-80, K.head[0] - 3, u); cy = lerp(0, K.head[1] - 2, u); }
    drawCrown(g, Math.round(cx), Math.round(cy), 0, 0);
  }

  if (!end) {
    // fire: the first stops on his blade, the second parts round him as he charges through it
    for (const [s0, d, k, seed] of BREATHS) {
      const age = ta - s0;
      if (age < -0.4 || age > d + 0.5) continue;
      if (age < 0) { drawInhale(f, D.mouth, age + 0.4, 0.4); continue; }
      const tgt = [pre.chest[0], pre.chest[1] + 4];
      const dir = Math.atan2(tgt[1] - D.mouth[1], tgt[0] - D.mouth[0]);
      const blade = [(K.tip[0] + K.hand[0]) / 2, (K.tip[1] + K.hand[1]) / 2];
      const opt = s0 < 10 ? { stop: Math.hypot(blade[0] - D.mouth[0], blade[1] - D.mouth[1]) } : ta > 13.6 ? { hole: [K.chest[0], K.chest[1], 18] } : {};
      drawBreath(f, D.mouth, dir, age, d, k, seed, opt);
      if (opt.stop) drawAura(f, blade, t, 1.2, 26);
    }
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    drawHit(f, mid(K.tip, D.head), ta - 3.5, mirA(0.3, kL), 3, 1.1);
    drawHit(f, [D.head[0], D.head[1] + 4], ta - 4.5, mirA(0.6, kL), 4, 1);
    drawHit(f, mid(K.tip, D.mouth), ta - 6.3, mirA(3.4, kL), 6, 1.7);
    drawHit(f, D.body, ta - 8.5, mirA(0.2, kL), 7, 1);
    drawHit(f, D.mouth, ta - 9.5, mirA(-0.4, kL), 9, 0.7);
    drawHit(f, [D.head[0], D.head[1]], ta - 17.0, mirA(1.2, kL), 8, 2);
    // dust and rocks wherever the dragon lands
    drawRubble(f, -118, ta - 3.0, 16, 20, 1.1);
    drawDownwash(f, -118, ta - 2.98, 0.4, 1);
    drawRubble(f, -20, ta - 8.0, 20, 21, 1.3);
    drawDownwash(f, -20, ta - 7.98, 0.45, 1.3);
    drawRubble(f, -100, ta - 10.45, 10, 22, 0.8);
    drawRubble(f, 92, ta - 14.95, 10, 25, 0.8);
    drawRubble(f, -62, ta - 15.5, 16, 26, 1.1);
    drawDownwash(f, -62, ta - 15.48, 0.4, 1);
    if (ta > 5.0 && ta < 6.7) drawDownwash(f, dq.x, (ta - 5.0) % 0.5, 0.5, 0.8);
    drawDownwash(f, -180, ta - 6.5, 0.5, 1.1);
    // the giant lightning slash, mirrored to his facing
    drawSlashArc(f, kx + 8 * kS, -44, 36, mirA(-2.2, kL), mirA(1.3, kL), ta - 16.97, 0.42);
    drawRubble(f, -118, ta - 17.45, 22, 23, 1.3);
    drawRubble(f, 0, ta - 18.0, 12, 24, 0.9);
    // lightning from his blade into the dragon's mouth
    if (ta >= 9.5 && ta < 10.0) {
      drawBolt(f, K.tip[0], K.tip[1], D.mouth[0], D.mouth[1], 40 + Math.floor(t * 15), 1, 0.9);
      drawBolt(f, K.hand[0], K.hand[1], D.head[0], D.head[1], 60 + Math.floor(t * 15), 0.8, 0.7);
    }
    if (ta >= 18.0) for (let i = 0; i < 6; i++) drawBolt(f, 0, -1, (i - 2.5) * 22, 2 + (i % 2) * 3, 90 + i, clamp(1 - (ta - 18.0) / 1.2) * 0.8, 0.6, false, 0);
    drawSmokeBank(f, t, -230, 170, ta > 6.4 ? 0.45 : 0, 1);
    drawAsh(f, t, cam, 1, 1.6);
  }

  for (const [a, x0, to, seed] of STRIKES) {
    const g = t - a;
    if (g < 0 || g > 0.35) continue;
    const k = g < 0.1 ? 1 : Math.floor(g * 30) % 3 === 0 ? 0.9 : 1 - (g - 0.1) / 0.25;
    const e = to === "tip" ? K.tip : to === "king" ? K.head : to;
    drawBolt(f, x0, f.oy - 10, e[0], e[1], seed + Math.floor(g * 10), k, 1.3, g < 0.07);
  }
  if (end) for (let i = 0; i < 3; i++) {
    const g = (t * 2.3 + i * 0.37) % 1;
    if (g < 0.22) drawBolt(f, (i - 1) * 50 + Math.sin(i * 7) * 20, f.oy - 10, (i - 1) * 44, 0, 200 + i * 13 + Math.floor(t * 2.3), 1 - g / 0.22, 1, false);
  }
  return { frame: f, back, detail: g, cam, amb: ambient(t), flash: flashAt(t), end };
}

/** Composite into RGBA at the frame's own size: colour by the storm's light, plus glow, plus flashes. */
export function rgbaAt(t, out) {
  const r = renderFrame(t), f = mergeLayers(r), n = f.w * f.h, C = f.color, L = f.light;
  if (!out || out.length !== n * 4) out = new Uint8ClampedArray(n * 4);
  const amb = r.amb, fl = r.flash;
  for (let i = 0; i < n; i++) {
    const c = C[i], l = L[i];
    const a = (c >>> 24) / 255, k = r.end ? (c ? 0.85 : 0) : amb;
    let R = (c & 255) * a * k * 0.92, G = ((c >>> 8) & 255) * a * k * 0.95, B = ((c >>> 16) & 255) * a * k * 1.05;
    R += l & 255; G += (l >>> 8) & 255; B += (l >>> 16) & 255;
    if (fl > 0) { R += (210 + R * 0.6) * fl; G += (225 + G * 0.6) * fl; B += (255 + B * 0.6) * fl; }
    const j = i * 4;
    out[j] = R; out[j + 1] = G; out[j + 2] = B; out[j + 3] = 255;
  }
  return { rgba: out, w: f.w, h: f.h };
}
