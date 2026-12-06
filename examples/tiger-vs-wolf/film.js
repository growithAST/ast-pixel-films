// PX02 "Fire Tiger vs Ice Wolf": a 20 s high-pace pixel fight on a frozen mountain pass at night.
// Wolf powers: frost howl, frost breath, ice spikes, ice dash, ice lance, blizzard + frost nova (freezes the tiger solid).
// Tiger powers: flame body, fire claws, fire ring, fireball, burst out of the ice, meteor dive.
// Beat map: script.md. Every frame is a pure function of t.

import { createFrame, clearFrame, painterFor, hex, mix, clamp, cycle, rng, WHITE } from "../lib/pixelfx/core/index.js";
import { flameTongue, LAYERS, smokePuff, ember } from "../lib/pixelfx/fx/fire/_lib.js";
import { noiseFor } from "../lib/pixelfx/fx/fire/_lib.js";
import { CFG } from "./config.js";
import { drawBeast } from "./beast.js";
import { PLACES, drawSky, drawGround, drawWeather } from "./wilds.js";
import { drawHit, drawRubble, drawDownwash } from "./fx.js";
import { addLight } from "./hero.js";
import { playFx } from "./play.js";
import { drawPhysics } from "./physics.js";
import { splitForFighters, mergeLayers } from "./compose.js";
import * as frostBreath from "../lib/pixelfx/fx/ice/frost-breath.js";
import * as frostNova from "../lib/pixelfx/fx/ice/frost-nova.js";
import * as iceSpikes from "../lib/pixelfx/fx/ice/ice-spikes.js";
import * as blizzard from "../lib/pixelfx/fx/ice/blizzard-vortex.js";
import * as fireRing from "../lib/pixelfx/fx/fire/fire-ring.js";
import * as claw from "../lib/pixelfx/fx/melee/claw-swipe.js";
import * as plasma from "../lib/pixelfx/fx/explosions/plasma-explosion.js";
import * as slam from "../lib/pixelfx/fx/impacts/ground-slam.js";
import * as landing from "../lib/pixelfx/fx/impacts/heavy-landing.js";

export const DURATION = 20, OUT_W = CFG.W, OUT_H = CFG.H;
const P = PLACES.snow;
const sm = (u) => u * u * (3 - 2 * u), seg = (t, a, b) => clamp((t - a) / (b - a)), lerp = (a, b, u) => a + (b - a) * u;
const EASE = { line: (u) => u, out: (u) => 1 - (1 - u) ** 3, in: (u) => u * u * u, snap: (u) => (u < 1 ? 0 : 1) };
const FIRE = ["#4a1712", "#8a1f17", "#c9281f", "#f2561d", "#ff8a2a", "#ffc23d", "#ffe26b", "#fff3a6", "#ffffff"];
const ICE = ["#0c1430", "#162c5c", "#1f4f94", "#2f7fcc", "#58b4ec", "#9bdcff", "#d8f4ff", "#ffffff"];
const STEAM = ["#2a3040", "#4a5468", "#7a8698", "#aab6c6", "#d4dee8", "#f0f6ff", "#ffffff"];
const FIRE_H = ["#ffffff", "#fff3a6", "#ffe26b", "#ffc23d", "#ff8a2a", "#f2561d", "#c9281f", "#8a1f17", "#4a1712"].map(hex);
const EMB = ["#ffe26b", "#ffb347", "#f2561d", "#8a1f17"].map(hex);
const ICEC = hex("#7ad8ff"), ICEW = hex("#e8fbff"), ORANGE = hex("#ff7a2a");

// ---- hit-stops, shakes, flashes, punch-ins
const HOLDS = [[2.88, 0.06], [4.58, 0.08], [7.6, 0.06], [8.55, 0.08], [9.3, 0.06], [12.9, 0.1], [14.45, 0.08], [15.5, 0.06], [17.0, 0.14]];
const SHAKES = [[1.45, 2], [2.88, 3], [4.58, 4], [5.2, 3], [6.45, 3], [7.6, 2], [8.55, 5], [9.3, 3], [10.9, 3], [12.9, 6], [14.45, 4], [15.25, 2], [15.5, 3], [15.62, 3], [17.0, 7], [17.3, 4]];
const PUNCH = [2.88, 4.58, 7.6, 8.55, 9.3, 12.9, 14.45, 15.5, 17.0];
const FLASHES = [[0.0, 0.5], [1.45, 0.45], [4.58, 0.5], [6.45, 0.45], [8.55, 0.9], [10.9, 0.6], [12.9, 1], [14.45, 0.4], [17.0, 1]];
export const CUES = { HOLDS, SHAKES, PUNCH };
const actionTime = (t) => { for (const [a, d] of HOLDS) if (t >= a && t < a + d) return a; return t; };
function shake(t) {
  let dx = 0, dy = 0;
  for (const [a, amp] of SHAKES) { const g = t - a; if (g < 0 || g > 0.3) continue; const k = amp * (1 - g / 0.3), n = Math.floor(g * 60); dx += Math.round(Math.sin(n * 2.4) * k); dy += Math.round(Math.cos(n * 3.7) * k * 0.7); }
  return [dx, dy];
}
function flashAt(t) {
  let k = 0;
  for (const [a, s] of FLASHES) { const g = t - a; if (g < 0 || g > 0.3) continue; k = Math.max(k, s * (g < 0.067 ? 1 : 0.5 * (1 - (g - 0.067) / 0.233))); }
  return k;
}
const faceAt = (L, t) => { let f = L[0][1]; for (const [a, v] of L) if (t >= a) f = v; return f; };
const arcAt = (J, t) => { let y = 0; for (const [a, b, h] of J) if (t > a && t < b) { const u = (t - a) / (b - a); y += 4 * u * (1 - u) * h; } return y; };
function keysAt(K, ta) {
  const out = {};
  for (const [, p] of K) for (const k in p) out[k] ??= p[k];
  for (const k in out) {
    let a = null, b = null;
    for (const key of K) { if (!(k in key[1])) continue; if (key[0] <= ta) a = key; else { b = key; break; } }
    const e = b && EASE[b[2]] ? EASE[b[2]] : sm;
    out[k] = !a ? b[1][k] : !b ? a[1][k] : lerp(a[1][k], b[1][k], e((ta - a[0]) / (b[0] - a[0])));
  }
  return out;
}

// ---- the tiger (faces right unless TFACE says left)
const FROZEN = { x: 40, crouch: 0.4, neck: 0.6, jaw: 1, rear: 0.3, head: -0.3 };
const TK = [
  [0, { x: -92, crouch: 0.6, neck: -0.5, jaw: 0, run: 0, air: 0, stretch: 0, rear: 0, lift: 0, head: 0, tailUp: 0.2 }],
  [1.2, { x: -88, crouch: 0.85, neck: -0.7, jaw: 0.1 }],
  [1.45, { crouch: 0.1, neck: 0.6, jaw: 1, rear: 0.35, head: -0.3, tailUp: 0.8 }, "out"],
  [1.95, { x: -86, crouch: 0.4, neck: 0, jaw: 0.4, rear: 0, head: 0, run: 0, tailUp: 0.3 }],
  [2.05, { run: 1 }],
  [2.6, { x: -22, crouch: 0.2, jaw: 0.3, run: 1, air: 0, stretch: 0 }, "line"],
  [2.66, { air: 1, stretch: 1, run: 0, jaw: 1 }],
  [3.05, { air: 0.3, stretch: 0 }],
  [3.15, { x: 46, air: 0, crouch: 0.7, jaw: 0.3 }, "line"],
  [3.55, { x: 44, crouch: 0.5, neck: 0, jaw: 0.2 }],
  [3.82, { crouch: 0.95, neck: -0.3, air: 0, stretch: 0 }],
  [3.9, { air: 1, stretch: 1, jaw: 1, crouch: 0.2 }, "out"],
  [4.45, { air: 0.5, stretch: 1 }],
  [4.58, { x: -42, air: 0, crouch: 0.6, jaw: 0.8, stretch: 0 }, "line"],
  [4.9, { x: -36, crouch: 0.3, jaw: 0.3 }],
  [5.42, { x: -34, crouch: 0.4, air: 0, stretch: 0, jaw: 0.3 }],
  [5.5, { air: 1, stretch: -1, jaw: 0.8 }],
  [6.1, { air: 0.2 }],
  [6.22, { x: 52, air: 0, crouch: 0.9, stretch: 0, jaw: 0.3, rear: 0, neck: 0, head: 0 }, "out"],
  [6.4, { crouch: 0.2, rear: 0.45, neck: 0.7, jaw: 1, head: -0.4 }, "out"],
  [6.9, { rear: 0, neck: 0.2, jaw: 0.4, crouch: 0.4, head: 0 }],
  [7.5, { x: 50, crouch: 0.5, neck: 0.3, jaw: 0.6 }],
  [7.62, { x: 48, rear: 0.3, jaw: 1, neck: 0.6 }],
  [8.05, { x: 4, crouch: 0.6, rear: 0, neck: 0, jaw: 0.3 }, "out"],
  [8.18, { rear: 0.25, jaw: 1, neck: 0.3, crouch: 0.2 }, "out"],
  [8.6, { rear: 0, jaw: 0.4 }],
  [9.25, { x: 6, crouch: 0.4, neck: 0.5, jaw: 0.3 }],
  [9.32, { x: 8, crouch: 0.6, neck: -0.2 }],
  [9.7, { x: 40, crouch: 0.85, neck: -0.6, jaw: 0.8 }, "out"],
  [10.1, { x: 40, crouch: 0.3, neck: 0, jaw: 0.3 }],
  [10.6, { crouch: 0.5, neck: 0.4, jaw: 1, rear: 0.2, head: -0.2 }],
  [11.1, { ...FROZEN }],
  [12.85, { ...FROZEN }],
  [12.98, { crouch: 0, rear: 0.65, neck: 1, jaw: 1, head: -0.6 }, "out"],
  [13.38, { rear: 0, neck: 0.2, jaw: 0.6, crouch: 0.4, head: 0, run: 0 }],
  [13.45, { run: 1, x: 40 }],
  [14.35, { x: -22, run: 1, crouch: 0.2, neck: -0.2, jaw: 0.8 }, "line"],
  [14.42, { x: -26, run: 0, rear: 0.55, neck: 0.6, jaw: 1, crouch: 0 }, "out"],
  [14.86, { x: -22, rear: 0, crouch: 0.8, neck: 0.4, air: 0, stretch: 0, lift: 0 }],
  [14.95, { air: 1, stretch: 1, crouch: 0 }],
  [15.3, { stretch: 1 }],
  [15.6, { x: 22, lift: 74, stretch: -1, rear: 0.2 }, "out"],
  [16.3, { stretch: -1, rear: 0.1 }],
  [16.5, { x: 30, lift: 90, stretch: 1, rear: -0.6, jaw: 1, neck: -0.2 }],
  [17.0, { x: 40, lift: 0, rear: -0.6 }, "in"],
  [17.15, { air: 0, lift: 0, crouch: 0.95, rear: 0, stretch: 0, jaw: 0.5, neck: 0 }],
  [17.7, { crouch: 0.3 }],
  [17.95, { rear: 0.6, neck: 1, jaw: 1, head: -0.5, crouch: 0 }, "out"],
  [18.9, { rear: 0.5, neck: 0.9, jaw: 0.8 }],
  [19.4, { rear: 0.15, neck: 0.4, jaw: 0.2, head: 0 }],
];
const TFACE = [[0, false], [3.15, true], [8.1, false], [9.72, true], [14.9, false]];
const TJUMPS = [[2.62, 3.12, 30], [3.88, 4.58, 48], [5.45, 6.2, 40]];

// ---- the wolf
const WK = [
  [0, { x: 70, rear: 0.75, neck: 1, jaw: 1, head: -0.5, crouch: 0, run: 0, air: 0, stretch: 0, lift: 0, tailUp: 0.3, eyes: 1 }],
  [1.0, { x: 72, rear: 0.6, jaw: 0.8 }],
  [1.3, { rear: 0, neck: 0, jaw: 0.3, head: 0, crouch: 0.4 }, "out"],
  [2.0, { x: 66, crouch: 0.3, run: 0 }],
  [2.08, { run: 1 }],
  [2.6, { x: 10, run: 1, crouch: 0.2, jaw: 0.6, neck: 0 }, "line"],
  [2.85, { x: -12, crouch: 0.9, neck: -0.8, run: 0.6 }, "line"],
  [3.2, { x: -62, crouch: 0.5, run: 0, neck: 0, jaw: 0.3 }, "out"],
  [3.38, { rear: 0.6, neck: 0.8, jaw: 1, head: -0.4, crouch: 0.2 }, "out"],
  [3.52, { rear: 0.2, neck: 0.3, jaw: 1, head: 0.1 }],
  [4.3, { x: -58, rear: 0.1, neck: 0.2, jaw: 0.9 }],
  [4.5, { x: -60, rear: 0.4, neck: 0.9, jaw: 0.4, head: -0.6 }],
  [4.58, { x: -62, crouch: 0.2 }],
  [4.9, { x: -122, rear: 0, crouch: 0.75, neck: -0.3, jaw: 0.2, head: 0 }, "out"],
  [5.02, { rear: 0.65, crouch: 0, neck: 0.6, jaw: 0.8 }, "out"],
  [5.15, { rear: -0.3, crouch: 0.5, neck: -0.2, jaw: 1 }, "in"],
  [6.0, { x: -118, rear: 0, crouch: 0.3, neck: 0.2, jaw: 0.4 }],
  [6.45, { x: -128, crouch: 0.65, neck: -0.4, jaw: 0.8 }],
  [6.95, { x: -120, crouch: 0.4, run: 0 }],
  [7.05, { run: 1 }],
  [7.55, { x: 18, run: 1, crouch: 0.1, neck: 0.3, jaw: 1, air: 0, stretch: 0 }, "line"],
  [7.6, { x: 22, run: 0 }],
  [7.66, { air: 1, stretch: -0.5 }],
  [8.0, { air: 0.2 }],
  [8.06, { x: 100, air: 0, crouch: 0.6, stretch: 0 }, "line"],
  [8.2, { crouch: 0.3, rear: 0.4, jaw: 1 }, "out"],
  [8.6, { rear: 0, jaw: 0.3 }],
  [8.95, { x: 98, crouch: 0.6, air: 0, stretch: 0 }],
  [9.05, { air: 1, stretch: 1, crouch: 0 }],
  [9.5, { air: 0.2 }],
  [9.6, { x: -32, air: 0, crouch: 0.6, stretch: 0 }, "line"],
  [10.0, { x: -30, crouch: 0.2 }],
  [10.25, { rear: 0.75, neck: 1, jaw: 1, head: -0.6, crouch: 0 }, "out"],
  [11.1, { rear: 0.6 }],
  [11.3, { rear: 0, neck: 0.2, jaw: 0.3, head: 0, run: 0 }, "out"],
  [11.4, { run: 0.45 }],
  [12.5, { x: -30, run: 0.45, jaw: 0.5 }, "line"],
  [12.6, { run: 0 }],
  [12.9, { x: -28, crouch: 0.2 }],
  [13.3, { x: -52, crouch: 0.8, neck: -0.5, jaw: 0.2, rear: 0 }, "out"],
  [13.42, { rear: 0.3, crouch: 0.3, neck: 0.4, jaw: 1 }, "out"],
  [14.3, { x: -50, rear: 0.2, jaw: 1, air: 0, stretch: 0 }],
  [14.44, { rear: 0.5, neck: 0.8, jaw: 0.6 }],
  [14.5, { air: 1, stretch: -1 }],
  [15.5, { air: 0.3 }],
  [15.62, { x: 45, air: 0, crouch: 0.9, neck: -0.5, rear: 0, stretch: 0 }, "line"],
  [16.3, { x: 42, crouch: 0.4, neck: 0, jaw: 0.3, head: 0 }],
  [16.5, { neck: 1, jaw: 1, head: -0.8, rear: 0.3 }, "out"],
  [16.98, { x: 42, neck: 1, jaw: 1, lift: 0, crouch: 0.4 }],
  [17.35, { x: 104, crouch: 1, neck: -1, jaw: 0.2, rear: 0, lift: -5, eyes: 0, head: 0.3 }, "out"],
];
const WFACE = [[0, true], [3.2, false], [8.05, true], [9.62, false], [15.0, true]];
const WJUMPS = [[7.62, 8.06, 34], [9.0, 9.58, 44], [14.45, 15.62, 72]];

function tigerPose(ta) {
  const q = keysAt(TK, ta), tq = Math.floor(ta * 12) / 12;
  q.lift += arcAt(TJUMPS, ta);
  q.flip = faceAt(TFACE, ta);
  const frozen = ta > 11.1 && ta < 12.9;
  if (!frozen) { q.neck += Math.sin(tq * 2.7) * 0.06; q.head += Math.sin(tq * 3.3 + 1) * 0.06; q.tail = tq * 3; }
  else q.tail = 11.1 * 3;
  q.step = q.x / 22 * (q.flip ? -1 : 1);
  return q;
}
function wolfPose(ta) {
  const q = keysAt(WK, ta), tq = Math.floor(ta * 12) / 12;
  q.lift += arcAt(WJUMPS, ta);
  q.flip = faceAt(WFACE, ta);
  if (ta < 17.3) { q.neck += Math.sin(tq * 2.5 + 2) * 0.06; q.head += Math.sin(tq * 3.7) * 0.06; }
  q.tail = tq * 3.4;
  q.step = q.x / 24 * (q.flip ? -1 : 1);
  return q;
}
const cx = (q, kind) => q.x; // beasts are centred on their x

/** Positions for the camera and tools/motion_check.mjs. */
export function track(ta) {
  const a = tigerPose(ta), b = wolfPose(ta);
  return { ax: a.x, ay: -a.lift, bx: b.x, by: -b.lift, lift: Math.max(a.lift, b.lift),
    actors: [{ name: "tiger", x: cx(a), y: -a.lift }, { name: "wolf", x: cx(b), y: -b.lift }] };
}

// ---- camera
function trackCam(ta) {
  let mx = 0, dist = 0, lift = 0;
  for (const dt of [0, 0.08, 0.16]) {
    const p = track(Math.max(0, ta - dt));
    mx += (p.ax + p.bx) / 6; dist += Math.hypot(p.ax - p.bx, (p.ay - p.by) * 0.6) / 3; lift += Math.max(0, p.lift) / 3;
  }
  const s = clamp(OUT_W / (dist * 1.25 + 170), OUT_W / 330, OUT_W / 200);
  return { x: mx, y: -40 - lift * 0.55, s };
}
const SHOTS = [
  [0.0, 1.2, (ta, c, p) => ({ x: p.bx - 6, y: lerp(-62, -50, seg(ta, 0, 1.2)), s: lerp(8.5, 9.5, seg(ta, 0, 1.2)) })],
  [1.2, 2.0, (ta, c, p) => ({ x: p.ax + 8, y: -34, s: lerp(9, 10.5, seg(ta, 1.2, 2)) })],
  [2.0, 2.4, (ta, c, p) => ({ x: lerp(p.ax + 30, c.x, sm(seg(ta, 2, 2.4))), y: -40, s: lerp(8, c.s, sm(seg(ta, 2, 2.4))) })],
  [10.9, 12.6, (ta, c, p) => ({ x: lerp(c.x, p.ax - 14, sm(seg(ta, 10.9, 12.6))), y: -38, s: lerp(c.s, 9.5, sm(seg(ta, 10.9, 12.6))) })],
  [12.6, 12.9, (ta, c, p) => ({ x: p.ax - 18, y: -44, s: 12.5 })],
  [16.35, 17.0, (ta, c, p) => ({ x: lerp(p.bx, p.ax, 0.5), y: -78, s: 5.6 })],
  [18.6, 20.0, (ta, c, p) => ({ x: p.ax - 4, y: -40, s: lerp(8, 10, seg(ta, 18.6, 20)) })],
];
function camera(t, ta) {
  const c = trackCam(ta), p = track(ta), shot = SHOTS.find((q) => t >= q[0] && t < q[1]);
  let cam = shot ? shot[2](ta, c, p) : c;
  if (shot) cam = { ...cam, s: cam.s * OUT_W / 1920 };
  if (OUT_H > OUT_W) cam = { ...cam, s: cam.s * 1.2, y: cam.y - (OUT_H / cam.s / 1.2) * 0.05 };
  for (const a of PUNCH) { const g = t - a; if (g >= -0.02 && g < 0.16) cam = { x: cam.x, y: cam.y + 6, s: cam.s * 1.45 }; }
  return cam;
}
function ambient(t) {
  if (t < 0.3) return lerp(0.1, 0.8, t / 0.3);
  if (t < 18.6) return 0.85;
  return lerp(0.85, 0.4, seg(t, 18.6, 19.4));
}

// ---- powers drawn by hand
const NL = noiseFor(4);
function tigerPower(ta) {
  if (ta < 1.45) return 0;
  if (ta < 10.7) return 0.6;
  if (ta < 12.9) return lerp(0.6, 0, seg(ta, 10.7, 11.1));
  return 1.3;
}
const wolfPower = (ta) => (ta > 17.1 ? 0 : ta > 10.25 && ta < 11.3 ? 1.3 : 0.6);
function fireBody(f, B, t, k, flip) {
  if (k <= 0) return;
  const p = painterFor(f).place(0, 0), N = (rate, seed = 0) => NL(t, rate, seed);
  p.glow(B.body[0], B.body[1], 30 + 10 * k, ORANGE, 0.22 * k);
  const n = Math.round(4 + k * 4);
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), x = lerp(B.hip[0], B.sh[0], u), y = lerp(B.hip[1], B.sh[1], u) - 9;
    flameTongue(p, x, y, (6 + 7 * k) * (0.7 + 0.5 * N(3, i)), 3, (flip ? 1 : -1) * 2, N, i * 7 + 3, FIRE_H, LAYERS);
  }
  flameTongue(p, B.tailTip[0], B.tailTip[1] - 1, 6 + 4 * k, 2.5, 0, N, 91, FIRE_H, LAYERS);
  cycle(t, 1.2, Math.round(10 * k), 17, 1.2, (age, life, r) => {
    const x = lerp(B.hip[0], B.sh[0], r.next()) + Math.sin(age * 5) * 3, y = B.body[1] - 10 - age * 40;
    ember(p, x, y, 1 - age / life, r.chance(0.3) ? 2 : 1, EMB, age * 30);
  });
}
function iceBody(f, B, t, k) {
  if (k <= 0) return;
  const p = painterFor(f).place(0, 0);
  p.glow(B.body[0], B.body[1], 26 + 12 * k, ICEC, 0.18 * k);
  cycle(t, 1.6, Math.round(14 * k), 23, 1.6, (age, life, r) => {
    const x = lerp(B.hip[0], B.sh[0], r.next()) + r.range(-6, 6) + Math.sin(age * 4) * 2, y = B.body[1] + r.range(-12, 4) - age * 22;
    const a = Math.sin((age / life) * Math.PI);
    p.dot(x, y, r.chance(0.4) ? ICEW : ICEC, a);
    if (r.chance(0.25)) p.light(x, y, ICEC, 0.5 * a);
  });
  // frosty breath puffs from the mouth
  cycle(t, 0.9, 4, 29, 0.9, (age, life, r) => smokePuff(p, B.mouth[0] + age * 10 * Math.cos(B.mouthDir), B.mouth[1] - age * 6, 1 - age / life, 2 + r.range(0, 2), hex("#c8e0f8"), false, 0.5));
}
/** A glowing projectile with a trail: fire orb or ice shard. */
function orb(f, x, y, dir, kind, t) {
  const p = painterFor(f).place(0, 0), c = kind === "fire" ? ORANGE : ICEC, hot = kind === "fire" ? hex("#fff3a6") : ICEW;
  for (let i = 0; i < 12; i++) { const k = 1 - i / 12; p.disc(x - dir * i * 2.2, y + Math.sin(t * 30 + i) * k, 4 * k + 1, mix(c, hot, k * 0.5), 0.8 * k); }
  if (kind === "fire") { p.disc(x, y, 5, c, 1); p.disc(x + dir, y - 1, 3, hot, 1); }
  else { p.poly([[x + dir * 9, y], [x - dir * 2, y - 3], [x - dir * 5, y], [x - dir * 2, y + 3]], ICEW, 1); }
  p.glow(x, y, 22, c, 0.6);
}
/** The ice block around the frozen tiger, with cracks that glow orange before it bursts. */
function iceBlock(f, B, ta) {
  const k = seg(ta, 10.95, 11.15);
  if (k <= 0 || ta >= 12.9) return;
  const p = painterFor(f).place(0, 0), [x0, y0] = [B.body[0], 0];
  const pts = [[x0 - 40, y0], [x0 - 42, y0 - 30], [x0 - 26, y0 - 52], [x0 - 4, y0 - 60], [x0 + 22, y0 - 56], [x0 + 40, y0 - 34], [x0 + 38, y0]];
  const grow = (pt) => [x0 + (pt[0] - x0) * k, y0 + (pt[1] - y0) * k];
  // see-through ice (a real blend, not dither, so the fine tiger shows through cleanly)
  const gp = pts.map(grow), inside = (x, y) => { let c = false; for (let i = 0, j = gp.length - 1; i < gp.length; j = i++) { const [xi, yi] = gp[i], [xj, yj] = gp[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const xs = gp.map((q) => q[0]), ys = gp.map((q) => q[1]);
  p.each(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y, sx, sy) => { if (inside(x + 0.5, y + 0.5)) p.blendPx(sx, sy, hex("#9bdcff"), 0.28 - 0.1 * ((y - y0) / -60)); });
  for (let i = 0; i < pts.length - 1; i++) { const a = grow(pts[i]), b = grow(pts[i + 1]); p.line(a[0], a[1], b[0], b[1], ICEW, 0.9); }
  p.line(x0 - 26 * k, y0 - 52 * k, x0 - 10 * k, y0 - 8 * k, ICEW, 0.5);
  p.line(x0 + 22 * k, y0 - 56 * k, x0 + 8 * k, y0 - 4 * k, ICEW, 0.4);
  const tw = Math.floor(ta * 8) % 5; p.glow(x0 - 20 + tw * 8, y0 - 40 + tw * 3, 4, ICEW, 0.6);
  // cracks
  const c = seg(ta, 12.3, 12.88);
  if (c > 0) {
    const r = rng(77, 1);
    for (let i = 0; i < 5; i++) {
      let x = x0 + r.range(-10, 10), y = y0 - 30 + r.range(-10, 10);
      const n = Math.round(c * 8);
      for (let j = 0; j < n; j++) { const nx = x + r.range(-7, 7), ny = y + r.range(-7, 7); p.line(x, y, nx, ny, hex("#ffd27a"), 1); p.glow(nx, ny, 4, ORANGE, 0.4 * c); x = nx; y = ny; }
    }
  }
}
/** Ice shards flying out when the block bursts. */
function shards(f, at, age) {
  if (age < 0 || age > 1.2) return;
  const p = painterFor(f).place(0, 0);
  for (let i = 0; i < 26; i++) {
    const r = rng(311, i), a = r.range(-Math.PI, 0), v = r.range(90, 230), x = at[0] + Math.cos(a) * v * age, y = Math.min(-1, at[1] + Math.sin(a) * v * age + 300 * age * age);
    const s = r.range(1.5, 3.5), k = 1 - age / 1.2;
    p.poly([[x, y - s], [x + s * 0.6, y], [x, y + s], [x - s * 0.6, y]], r.chance(0.5) ? ICEW : ICEC, k);
  }
}

const frames = new Map();
const frameFor = (w, h) => { const k = w + "x" + h; if (!frames.has(k)) frames.set(k, createFrame(w, h)); return frames.get(k); };
const ghostFrames = new Map();
/** After-images: the beast drawn at earlier times, laid down as coloured light. */
function ghosts(f, kind, poseFn, ta, col, k) {
  const key = f.w + "x" + f.h; if (!ghostFrames.has(key)) ghostFrames.set(key, createFrame(f.w, f.h));
  const g = ghostFrames.get(key);
  for (const [dt, kk] of [[0.05, 0.9], [0.1, 0.6], [0.15, 0.35]]) {
    clearFrame(g); g.ox = f.ox; g.oy = f.oy;
    const q = poseFn(ta - dt);
    drawBeast(g, Math.round(q.x), 0, kind, q, ta - dt);
    for (let i = 0; i < g.color.length; i += 1) if (g.color[i] && (i & 1) === 0) addLight(f, (i % g.w) + f.ox, Math.floor(i / g.w) + f.oy, col, 0.28 * k * kk);
  }
}

export function renderFrame(t) {
  const ta = actionTime(t);
  const cam = camera(t, ta), [sx, sy] = shake(t);
  cam.s *= CFG.PIXEL ?? 0.75;
  const w = Math.round(OUT_W / cam.s), h = Math.round(OUT_H / cam.s);
  let f = frameFor(w, h);
  clearFrame(f);
  f.ox = Math.round(cam.x - w / 2) + sx;
  f.oy = Math.round(cam.y - h / 2) + sy;
  const tq = tigerPose(ta), wq = wolfPose(ta);

  // ---- place
  const marks = [];
  if (ta > 5.15) marks.push({ x: -40, r: 70, c: hex("#cfeeff"), k: 0.5 * clamp(1 - (ta - 6.45) / 0.6) + (ta < 6.45 ? 0 : 0) });
  if (ta > 6.45) marks.push({ x: 52, r: 40, c: hex("#2a1410"), k: 0.6 });
  if (ta > 11.0) marks.push({ x: 40, r: 50, c: hex("#e8fbff"), k: ta < 12.9 ? 0.6 : 0 });
  if (ta > 17.0) marks.push({ x: 40, r: 60, c: hex("#140806"), k: 0.85 });
  drawSky(f, t, cam, P, 1);
  drawGround(f, t, cam, P, marks);

  // ---- behind the fighters
  playFx(f, fireRing, tq.x, 0, ta - 1.45, { seed: 2, key: "ring1", reach: 55 });
  playFx(f, frostNova, wq.x, -2, ta - 0.05, { seed: 4, key: "nova0", reach: 70, light: 0.35 });
  playFx(f, blizzard, 40, 0, ta > 10.45 && ta < 11.5 ? ta - 10.45 : -1, { seed: 5 });
  // the fighters go on a detail frame (CFG.DETAIL x finer pixels); everything after them in front
  const back = f, S = splitForFighters(back, CFG.DETAIL ?? 1), g = S.detail;
  f = S.front;

  // ---- fighters
  const tFlash = [2.88, 4.58, 9.3, 15.25, 15.5].some((a) => ta - a >= -0.01 && ta - a < 0.08), wFlash = [7.6, 14.45, 17.0].some((a) => ta - a >= -0.01 && ta - a < 0.08);
  // (who flashes: the one that is hit)
  const wHit = [2.88, 4.58, 12.9, 14.45, 15.25, 15.5, 17.0].some((a) => ta - a >= -0.01 && ta - a < 0.08);
  const tHit = [5.45, 7.6, 9.3].some((a) => ta - a >= -0.01 && ta - a < 0.08);
  void tFlash; void wFlash;
  const iceK = Math.max(clamp(1 - (ta - 5.45) / 0.8) * (ta > 5.45 ? 0.55 : 0), ta > 10.6 && ta < 12.9 ? 0.6 * seg(ta, 10.6, 11.1) : 0);
  tq.tint = iceK > 0 ? [hex("#9bdcff"), iceK] : null;
  tq.flash = tHit ? 1 : 0;
  tq.eyes = ta > 11.1 && ta < 12.55 ? 0 : 1;
  wq.flash = wHit ? 1 : 0;
  if (ta > 17.1) wq.tint = [hex("#1a1420"), 0.45];
  if (ta > 7.05 && ta < 7.6) ghosts(f, "wolf", wolfPose, ta, ICEC, 1);
  if (ta > 14.9 && ta < 17.0) ghosts(f, "tiger", tigerPose, ta, ORANGE, 1);
  const Wb = drawBeast(g, Math.round(wq.x), 0, "wolf", wq, ta);
  const Tb = drawBeast(g, Math.round(tq.x), 0, "tiger", tq, ta);
  iceBody(f, Wb, t, wolfPower(ta));
  fireBody(f, Tb, t, tigerPower(ta), tq.flip);
  if (tq.eyes) addLight(f, Tb.eye[0], Tb.eye[1], hex("#ffd84a"), (ta > 12.5 && ta < 13.2) || ta > 18.4 ? 1.6 : 0.5);
  if (ta > 18.4) painterFor(f).place(0, 0).glow(Tb.body[0], Tb.body[1] - 6, 46, ORANGE, 0.35);
  if (wq.eyes > 0.5) addLight(f, Wb.eye[0], Wb.eye[1], ICEC, 0.6);
  iceBlock(f, Tb, ta);

  // ---- powers in front
  const wd = wq.flip ? -1 : 1, td = tq.flip ? -1 : 1;
  // wolf: howl mist, frost breaths
  const breath = (s0, d, ang, key) => { const age = ta - s0; if (age >= 0 && age < d) playFx(f, frostBreath, Wb.mouth[0], Wb.mouth[1], age, { flip: wq.flip, angle: ang, seed: 11, power: age < 0.1 ? age / 0.1 : 1, key }); };
  breath(0.05, 1.0, -0.9, "howl");
  breath(3.5, 0.8, 0.1, "b1");
  breath(13.45, 0.88, 0.05, "b2");
  breath(16.5, 0.48, -1.1, "b3");
  playFx(f, iceSpikes, Wb.paw[0] + 4 * wd, 0, ta - 5.15, { flip: wq.flip, seed: 6, key: "spikes" });
  drawHit(f, [40, -24], ta - 10.9, -1.57, 7, 1.4);
  // tiger: fire claws, fire ring, fire orb, burst, meteor dive
  const clawAt = (a, at, flip, pal, key, angle = 0) => playFx(f, claw, at[0], at[1] + 8, ta - a + 0.1, { flip, palette: pal, seed: 3, key, angle });
  clawAt(2.88, Wb.body, tq.flip, FIRE, "c1", -0.3);
  clawAt(9.3, Tb.body, wq.flip, ICE, "c2");
  clawAt(14.45, Wb.chest, tq.flip, FIRE, "c3", -0.8);
  clawAt(15.25, Wb.body, tq.flip, FIRE, "c4", 0.3);
  clawAt(15.5, Wb.body, !tq.flip, FIRE, "c5", -0.4);
  playFx(f, fireRing, tq.x, 0, ta - 6.45, { seed: 8, key: "ring2" });
  playFx(f, plasma, Wb.head[0], Wb.head[1], ta - 4.58, { seed: 9, key: "pl1", palette: FIRE.slice(1, 8), accent: ["#ffe26b", "#ff8a2a", "#c9281f", "#8a1f17", "#4a1712"] });
  // fire orb vs ice lance, meeting in steam
  if (ta > 8.2 && ta < 8.55) {
    const u = seg(ta, 8.2, 8.55), tm = [Tb.mouth[0], Tb.mouth[1]], wm = [Wb.mouth[0], Wb.mouth[1]], mid = [(tm[0] + wm[0]) / 2, (tm[1] + wm[1]) / 2 - 4];
    orb(f, lerp(tm[0], mid[0], u), lerp(tm[1], mid[1], u), td, "fire", t);
    orb(f, lerp(wm[0], mid[0], u), lerp(wm[1], mid[1], u), wd, "ice", t);
  }
  const steamAt = [(4 + 100) / 2 + 4, -26];
  playFx(f, plasma, steamAt[0], steamAt[1], ta - 8.55, { seed: 12, key: "steam", palette: STEAM, accent: ["#ffffff", "#ffc23d", "#7ad8ff", "#4a7cf0", "#2a3040"] });
  playFx(f, plasma, 40, -20, ta - 12.9, { seed: 13, key: "burst", palette: FIRE.slice(1, 8), accent: ["#ffffff", "#ffe26b", "#ff8a2a", "#c9281f", "#4a1712"] });
  playFx(f, fireRing, 40, 0, ta - 12.95, { seed: 14, key: "ring3" });
  // meteor dive trail
  if (ta > 16.5 && ta < 17.0) {
    const p = painterFor(f).place(0, 0);
    for (let i = 0; i < 10; i++) { const tt = ta - i * 0.03, q = tigerPose(tt); p.glow(q.x, -q.lift - 22, 22 - i, ORANGE, 0.35 * (1 - i / 10)); p.disc(q.x, -q.lift - 22, 9 - i * 0.7, mix(hex("#fff3a6"), ORANGE, i / 10), 0.5 * (1 - i / 10)); }
  }
  playFx(f, landing, Wb.body[0], 0, ta - 15.62, { seed: 15, key: "land" });
  playFx(f, plasma, 40, -14, ta - 17.0, { seed: 16, key: "boom", palette: FIRE.slice(1, 8), accent: ["#ffffff", "#ffe26b", "#ff8a2a", "#c9281f", "#4a1712"] });
  playFx(f, fireRing, 40, 0, ta - 17.02, { seed: 19, key: "ring5", reach: 120 });
  playFx(f, slam, 40, 0, ta - 17.0, { seed: 17, key: "slam" });
  playFx(f, fireRing, Tb.body[0], 0, ta - 17.95, { seed: 18, key: "ring4", reach: 50 });

  // hits, dust
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  drawHit(f, Wb.body, ta - 2.88, td < 0 ? Math.PI : 0, 3, 1);
  drawHit(f, Wb.head, ta - 4.58, td < 0 ? Math.PI - 0.4 : 0.4, 4, 1.3);
  drawHit(f, mid(Tb.chest, Wb.mouth), ta - 7.6, wd < 0 ? Math.PI : 0, 5, 1);
  drawHit(f, Tb.body, ta - 9.3, wd < 0 ? Math.PI + 0.5 : -0.5, 6, 1);
  drawHit(f, Wb.chest, ta - 14.45, -1.2, 7, 1.3);
  drawHit(f, Wb.body, ta - 15.5, 0.6, 8, 1.1);
  drawHit(f, Tb.body, ta - 5.45, -1.4, 10, 0.9);
  // real debris: rocks, ice, embers and snow simulated with Rapier (PHYSICS below, baked into scene/baked/physics.js)
  drawPhysics(f, ta);
  drawDownwash(f, Wb.body[0], ta - 4.6, 0.15, 1.2);
  drawDownwash(f, Tb.body[0], ta - 6.22, 0.15, 1);
  drawDownwash(f, Wb.body[0], ta - 15.62, 0.15, 1.3);
  drawDownwash(f, 40, ta - 17.0, 0.15, 1.8);
  drawDownwash(f, -60, ta - 3.2, 0.3, 0.8);
  drawDownwash(f, 100, ta - 8.06, 0.3, 0.8);
  drawDownwash(f, -32, ta - 9.6, 0.3, 0.8);
  drawDownwash(f, -52, ta - 13.3, 0.3, 0.9);
  drawWeather(f, t, cam, "snow", ta > 10.4 && ta < 12.9 ? 2.2 : 1, ta > 10.4 && ta < 12.9 ? 4 : 1);
  return { frame: f, back, detail: g, amb: ambient(t), flash: flashAt(t) };
}

export function rgbaAt(t, out) {
  const r = renderFrame(t), f = mergeLayers(r), n = f.w * f.h, C = f.color, L = f.light;
  if (!out || out.length !== n * 4) out = new Uint8ClampedArray(n * 4);
  const amb = r.amb, fl = r.flash;
  for (let i = 0; i < n; i++) {
    const c = C[i], l = L[i], a = (c >>> 24) / 255;
    let R = (c & 255) * a * amb * 0.95 + (l & 255), G = ((c >>> 8) & 255) * a * amb * 0.97 + ((l >>> 8) & 255), B = ((c >>> 16) & 255) * a * amb * 1.03 + ((l >>> 16) & 255);
    if (fl > 0) { R += (210 + R * 0.6) * fl; G += (225 + G * 0.6) * fl; B += (255 + B * 0.6) * fl; }
    const j = i * 4; out[j] = R; out[j + 1] = G; out[j + 2] = B; out[j + 3] = 255;
  }
  return { rgba: out, w: f.w, h: f.h };
}

// ---- real physics (Rapier 2D, baked by the skill's scripts/physics_bake.mjs; times are action time)
const UP = -Math.PI / 2, wx = (ta) => wolfPose(ta).x, tx = (ta) => tigerPose(ta).x, face = (q) => (q.flip ? -1 : 1);
const headOf = (q) => q.x + face(q) * 24;
export const PHYSICS = {
  gravity: 620,
  actors: { tiger: { w: 50, h: 24, up: 10 }, wolf: { w: 48, h: 24, up: 10 } },
  spawns: [
    { t: 0.05, kind: "ice", n: 8, x: wx(0.05), y: -6, spread: 30, size: [1.2, 2.6], speed: [40, 120], angle: [UP - 1.1, UP + 1.1], seed: 1 },
    { t: 1.45, kind: "ember", n: 22, x: tx(1.45), y: -8, spread: 40, size: [1, 2.6], speed: [60, 170], angle: [UP - 0.9, UP + 0.9], life: 1.3, seed: 2 },
    { t: 4.58, kind: "ember", n: 18, x: headOf(wolfPose(4.58)), y: -26, spread: 8, size: [1, 3], speed: [80, 220], angle: [UP - 1.6, UP + 1.6], life: 1.2, seed: 3 },
    { t: 4.6, kind: "rock", n: 14, x: wx(4.6), y: -3, spread: 14, size: [1.4, 3.6], speed: [90, 240], angle: [UP - 1.2, UP + 1.2], seed: 4 },
    { t: 5.45, kind: "ice", n: 12, x: tx(5.45), y: -14, spread: 20, size: [1.4, 3.4], speed: [70, 190], angle: [UP - 1.3, UP + 1.3], seed: 5 },
    { t: 6.22, kind: "rock", n: 10, x: tx(6.22), y: -3, spread: 12, size: [1.4, 3.2], speed: [80, 200], angle: [UP - 1.1, UP + 1.1], seed: 6 },
    { t: 8.55, kind: "ice", n: 8, x: 56, y: -26, spread: 6, size: [1.2, 2.6], speed: [80, 200], angle: [-Math.PI, 0], seed: 7 },
    { t: 8.55, kind: "ember", n: 14, x: 56, y: -26, spread: 6, size: [1, 2.4], speed: [80, 220], angle: [-Math.PI, 0], life: 1.0, seed: 8 },
    { t: 9.3, kind: "ice", n: 7, x: tx(9.3), y: -18, spread: 12, size: [1.2, 2.6], speed: [60, 160], angle: [UP - 1.2, UP + 1.2], seed: 9 },
    { t: 12.9, kind: "ice", n: 34, x: 40, y: -30, spread: 34, size: [1.6, 4.2], speed: [100, 280], angle: [-Math.PI, 0], ghost: 0.2, seed: 10 },
    { t: 12.9, kind: "ember", n: 20, x: 40, y: -24, spread: 20, size: [1, 2.6], speed: [80, 220], angle: [-Math.PI, 0], life: 1.4, seed: 11 },
    { t: 14.45, kind: "ember", n: 14, x: wx(14.45), y: -20, spread: 10, size: [1, 2.4], speed: [70, 190], angle: [UP - 1.3, UP + 1.3], life: 1.0, seed: 12 },
    { t: 15.62, kind: "rock", n: 16, x: wx(15.62), y: -3, spread: 20, size: [1.4, 3.6], speed: [90, 230], angle: [UP - 1.2, UP + 1.2], seed: 13 },
    { t: 15.62, kind: "snow", n: 26, x: wx(15.62), y: -3, spread: 30, size: [1, 3], speed: [40, 140], angle: [UP - 1.3, UP + 1.3], life: 1.4, seed: 14 },
    { t: 17.0, kind: "rock", n: 28, x: 40, y: -4, spread: 30, size: [1.6, 4.4], speed: [120, 320], angle: [UP - 1.25, UP + 1.25], seed: 15 },
    { t: 17.0, kind: "ember", n: 34, x: 40, y: -10, spread: 30, size: [1, 3], speed: [100, 300], angle: [-Math.PI, 0], life: 1.6, seed: 16 },
    { t: 17.0, kind: "snow", n: 40, x: 40, y: -3, spread: 60, size: [1, 3], speed: [60, 200], angle: [UP - 1.3, UP + 1.3], life: 1.6, seed: 17 },
    { t: 17.95, kind: "ember", n: 14, x: tx(17.95), y: -6, spread: 30, size: [1, 2.2], speed: [40, 120], angle: [UP - 0.8, UP + 0.8], life: 1.2, seed: 18 },
  ],
  blasts: [
    { t: 12.9, x: 40, y: 0, power: 260, radius: 110 },
    { t: 17.0, x: 40, y: 0, power: 380, radius: 140 },
  ],
};
