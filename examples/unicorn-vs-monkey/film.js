// PX03 "Rainbow Unicorn vs Thunder Monkey": a 20 s high-pace pixel fight in an enchanted valley at dusk.
// Unicorn powers: rainbow gallop, rainbow horn beam, star-fall, holy shield, horn charge + mega beam.
// Monkey powers: staff vault and strikes, spinning-staff block, quake slam, lightning call + chain lightning,
// clone trick (twice), riding the unicorn, lightning beam, giant growing staff. The trickster wins.
// Beat map: script.md. Every frame is a pure function of t.

import { createFrame, clearFrame, painterFor, poseAt, READY, hex, mix, clamp, cycle, rng } from "../lib/pixelfx/core/index.js";
import { CFG } from "./config.js";
import { drawBeast } from "./beast.js";
import { drawMonkey } from "./monkey.js";
import { PLACES, drawSky, drawGround, drawWeather } from "./wilds.js";
import { drawHit, drawRubble, drawDownwash, drawBolt, drawArcs, drawAura } from "./fx.js";
import { addLight } from "./hero.js";
import { playFx } from "./play.js";
import { drawPhysics, setPhysicsLook } from "./physics.js";
import { splitForFighters, mergeLayers } from "./compose.js";
import * as beam from "../lib/pixelfx/fx/arcane/arcane-beam.js";
import * as starFall from "../lib/pixelfx/fx/arcane/star-fall.js";
import * as charge from "../lib/pixelfx/fx/arcane/spell-charge.js";
import * as sunburst from "../lib/pixelfx/fx/holy/sunburst.js";
import * as shield from "../lib/pixelfx/fx/holy/divine-shield.js";
import * as quake from "../lib/pixelfx/fx/nature/quake.js";
import * as thunderclap from "../lib/pixelfx/fx/lightning/thunderclap.js";
import * as chain from "../lib/pixelfx/fx/lightning/chain-lightning.js";
import * as chargeUp from "../lib/pixelfx/fx/lightning/charge-up.js";
import * as poof from "../lib/pixelfx/fx/spawn/poof.js";
import * as plasma from "../lib/pixelfx/fx/explosions/plasma-explosion.js";
import * as slam from "../lib/pixelfx/fx/impacts/ground-slam.js";
import * as landing from "../lib/pixelfx/fx/impacts/heavy-landing.js";
import * as crit from "../lib/pixelfx/fx/impacts/crit-hit.js";
import * as parry from "../lib/pixelfx/fx/impacts/parry.js";
import * as firework from "../lib/pixelfx/fx/explosions/firework-burst.js";

export const DURATION = 20, OUT_W = CFG.W, OUT_H = CFG.H;
const PL = PLACES.dusk;
const sm = (u) => u * u * (3 - 2 * u), seg = (t, a, b) => clamp((t - a) / (b - a)), lerp = (a, b, u) => a + (b - a) * u;
const EASE = { line: (u) => u, out: (u) => 1 - (1 - u) ** 3, in: (u) => u * u * u, snap: (u) => (u < 1 ? 0 : 1) };
const RAINBOW = ["#ff4a6a", "#ff9a3a", "#ffe04a", "#5ae07a", "#4ab0ff", "#9a6aff"].map(hex);
const CANDY = ["#3a1a5a", "#7a6cff", "#3cc8ff", "#5ad84a", "#ffe03c", "#ff9a2a", "#ff4a5a", "#ffffff"];
const PINK = hex("#ff8ad8"), BLUE = hex("#7fd0ff"), WHITE = hex("#ffffff");

// ---- hit-stops, shakes, flashes, punch-ins
const HOLDS = [[2.75, 0.06], [6.6, 0.08], [7.6, 0.12], [10.1, 0.06], [13.8, 0.1], [16.05, 0.14], [17.3, 0.1]];
const SHAKES = [[1.3, 3], [2.75, 2], [4.15, 4], [5.3, 2], [6.3, 4], [6.6, 3], [7.6, 6], [10.1, 3], [10.6, 2], [11.0, 2], [13.8, 6], [14.35, 2], [16.05, 8], [17.3, 5]];
const PUNCH = [2.75, 6.6, 7.6, 10.1, 13.8, 16.05, 17.3];
const FLASHES = [[0.0, 0.4], [6.3, 0.9], [7.6, 0.45], [12.85, 0.5], [13.8, 1], [14.5, 0.7], [16.05, 0.6], [17.3, 0.35]];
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

// ---- the unicorn
const UK = [
  [0, { x: 80, rear: 0.8, neck: 0.6, jaw: 0.3, head: -0.2, crouch: 0, run: 0, air: 0, stretch: 0, lift: 0, tailUp: 0.4, eyes: 1 }],
  [0.9, { x: 82, rear: 0.7 }],
  [1.2, { rear: 0, neck: 0, jaw: 0, crouch: 0.3, head: 0 }, "out"],
  [1.75, { x: 78, crouch: 0.4, neck: -0.3, run: 0 }],
  [1.82, { run: 1 }],
  [2.45, { x: -40, run: 1, crouch: 0.1, neck: -0.5 }, "line"],
  [2.75, { x: -60, run: 0.8 }, "line"],
  [3.0, { x: -112, run: 0, crouch: 0.6, neck: 0 }, "out"],
  [3.15, { rear: 0.3, neck: 0.3, crouch: 0.2, head: -0.3 }, "out"],
  [3.9, { x: -108, rear: 0.2, neck: 0.2, head: 0 }],
  [4.3, { x: -100, crouch: 0.6, rear: 0, air: 0, stretch: 0 }],
  [4.4, { air: 1, stretch: 1, crouch: 0 }],
  [4.85, { air: 0.3 }],
  [4.95, { x: -60, air: 0, crouch: 0.5, stretch: 0 }, "line"],
  [5.1, { rear: 0.75, neck: 0.8, jaw: 0.4, crouch: 0 }, "out"],
  [5.7, { rear: 0.3 }],
  [6.0, { rear: 0, neck: 0, x: -62, jaw: 0.2 }],
  [6.6, { x: -64, crouch: 0.1 }],
  [6.95, { x: -104, crouch: 0.8, neck: -0.5, jaw: 0.8 }, "out"],
  [7.05, { crouch: 0.4, neck: -0.4, run: 0, jaw: 0.3 }],
  [7.1, { run: 1 }],
  [7.6, { x: -10, run: 1, neck: -0.6, crouch: 0.1 }, "line"],
  [8.0, { x: 40, run: 0.7 }, "line"],
  [8.3, { x: 56, run: 0, crouch: 0.5 }, "out"],
  [9.0, { x: 52, neck: 0.3, crouch: 0.2 }],
  [9.3, { neck: 0.5, head: -0.3 }],
  [9.55, { rear: 0.3, neck: 0.1, jaw: 0.4, head: 0 }],
  [9.9, { rear: 0.85, x: 44 }, "out"],
  [10.1, { rear: -0.3, x: 34, crouch: 0.4 }, "in"],
  [10.3, { rear: 0, crouch: 0.2, x: 30 }],
  [10.6, { rear: 0.7, x: 22 }, "out"],
  [10.8, { rear: -0.4, x: 14 }, "in"],
  [11.0, { rear: 0.8, x: 6 }, "out"],
  [11.2, { rear: -0.4, x: 0 }, "in"],
  [11.4, { rear: 0.65, x: -4 }, "out"],
  [11.7, { rear: 0, x: -10, crouch: 0.3 }],
  [12.0, { rear: 0.4, neck: 0.6, jaw: 0.3 }, "out"],
  [12.8, { rear: 0.1, neck: 0, crouch: 0.3, head: 0.2, x: -12 }],
  [13.8, { x: -14, crouch: 0.4 }],
  [14.0, { x: -30, crouch: 0.6, run: 0 }, "out"],
  [14.05, { run: 1 }],
  [14.35, { x: 40, run: 1, neck: -0.6, crouch: 0.1 }, "line"],
  [14.7, { x: 70, run: 0.6 }, "line"],
  [15.0, { x: 78, run: 0, crouch: 0.3, neck: 0.3 }, "out"],
  [15.4, { neck: 1, head: -0.6, jaw: 0.8, rear: 0.3 }, "out"],
  [16.04, { x: 78, crouch: 0.2, rear: 0.3 }],
  [16.12, { crouch: 1, neck: -0.8, jaw: 1, rear: 0 }, "snap"],
  [16.6, { x: 116, crouch: 0.6 }, "out"],
  [16.9, { x: 116, rear: 0.85, neck: 0.8, crouch: 0, jaw: 0.6 }, "out"],
  [17.3, { x: 118, rear: 0.6 }],
  [17.7, { x: 146, rear: 0, crouch: 1, neck: -1, lift: -5, eyes: 0, jaw: 0.2, head: 0.3 }, "out"],
];
const UFACE = [[0, true], [3.05, false], [8.25, true], [9.3, false], [9.75, true], [11.7, false], [15.0, true]];
const UJUMPS = [[4.35, 4.95, 36]];
function uniPose(ta) {
  const q = keysAt(UK, ta), tq = Math.floor(ta * 12) / 12;
  q.lift += arcAt(UJUMPS, ta);
  q.flip = faceAt(UFACE, ta);
  if (ta < 17.6) { q.neck += Math.sin(tq * 2.4) * 0.06; q.head += Math.sin(tq * 3.2 + 1) * 0.06; }
  q.tail = tq * 3;
  q.step = (q.x / 30) * (q.flip ? -1 : 1);
  return q;
}

// ---- the monkey (pixelfx rig poses; faces right unless MFACE says left)
const GUARD = { ...READY, weapon: "staff", two: true, fx: 10, fy: -20, sa: -0.3, bx: 2, by: -20, staffK: 1 };
const OVER = { crouch: 3, weapon: "staff", two: true, fx: 3, fy: -37, sa: -1.5, bx: 1, by: -33, ffx: 6, fbx: -6, turn: 0.4, staffK: 1 };
const STRIKE = { crouch: 4, lean: 6, weapon: "staff", two: true, fx: 20, fy: -16, sa: 0.3, bx: 12, by: -16, ffx: 12, fbx: -10, staffK: 1 };
const LOW = { crouch: 9, lean: 8, weapon: "staff", fx: 16, fy: -8, sa: 0.1, ffx: 6, fbx: -10, staffK: 1 };
const AIR = { ...GUARD, crouch: 0, ffx: 6, ffy: -14, fbx: -4, fby: -12, fx: -4, fy: -30, sa: -2.3 };
const TUCK = { crouch: 10, lean: 12, weapon: "staff", fx: 8, fy: -10, sa: 0.2, ffx: 6, fbx: -6, staffK: 1 };
const POINT = { crouch: 2, lean: 8, weapon: "staff", two: true, fx: 22, fy: -22, sa: 0, bx: 14, by: -22, ffx: 14, fbx: -12, staffK: 1 };
const SIT = { crouch: 10, weapon: "staff", fx: 4, fy: -36, sa: -1.6, ffx: 9, ffy: -6, fbx: -8, fby: -6, staffK: 1 };
const MK = [
  [0, { ...AIR, x: -84, y: -150 }],
  [0.95, { ...AIR, x: -84, y: -150 }],
  [1.3, { ...LOW, x: -80, y: 0 }, "in"],
  [1.55, { ...GUARD, x: -80 }, "out"],
  [1.85, { ...GUARD, x: -78 }],
  [2.15, { ...LOW, x: -66, crouch: 6 }],
  [2.22, { ...AIR, x: -62 }, "out"],
  [2.62, { ...GUARD, x: -10, crouch: 7 }, "line"],
  [2.7, { ...OVER, x: -14 }, "out"],
  [2.75, { ...STRIKE, x: -20 }, "snap"],
  [3.1, { ...GUARD, x: -22 }],
  [3.2, { ...GUARD, x: -24, crouch: 6 }],
  [3.9, { ...GUARD, x: 30, crouch: 7 }, "line"],
  [4.05, { ...OVER, x: 30 }, "out"],
  [4.15, { ...LOW, x: 28, fy: -2, sa: 1.2 }, "snap"],
  [4.6, { ...GUARD, x: 28 }],
  [5.2, { ...GUARD, x: 28, crouch: 6 }],
  [5.5, { ...TUCK, x: 10 }, "line"],
  [5.55, { ...GUARD, x: 9, crouch: 6 }],
  [5.85, { ...TUCK, x: -8 }, "line"],
  [5.95, { ...GUARD, x: -10 }],
  [6.15, { ...OVER, x: -12, sa: -1.57 }, "out"],
  [6.55, { ...POINT, x: -16 }, "snap"],
  [6.9, { ...GUARD, x: -14 }],
  [7.3, { ...GUARD, x: -6, crouch: 6 }],
  [7.55, { ...POINT, x: -2, staffK: 1.6 }, "out"],
  [7.65, { ...TUCK, x: -10 }],
  [8.2, { ...LOW, x: -70 }, "in"],
  [8.6, { ...GUARD, x: -66 }],
  [8.95, { ...OVER, x: -64 }, "out"],
  [10.2, { ...AIR, x: 24, y: -90 }],
  [10.45, { ...SIT, x: 24, y: -40 }, "in"],
  [11.4, { ...SIT, x: 0, y: -40 }],
  [11.45, { ...AIR, x: 4, y: -40 }, "out"],
  [11.95, { ...LOW, x: 60, y: 0 }, "line"],
  [12.1, { ...GUARD, x: 60 }],
  [12.25, { ...OVER, x: 60, sa: -1.57 }, "out"],
  [12.8, { ...OVER, x: 60, sa: -1.57, crouch: 6 }],
  [12.85, { ...POINT, x: 58 }, "snap"],
  [13.8, { ...POINT, x: 62 }],
  [14.3, { ...AIR, x: 6, y: -100 }],
  [14.6, { ...OVER, x: 10, y: -96, sa: -1.57, staffK: 1 }, "out"],
  [15.6, { ...OVER, x: 20, y: -100, sa: -1.57, staffK: 3.4 }],
  [16.02, { ...OVER, x: 44, y: 0, sa: -1.2, staffK: 3.4 }, "in"],
  [16.05, { ...STRIKE, x: 46, y: 0, staffK: 3.4 }, "snap"],
  [16.5, { ...GUARD, x: 50, staffK: 1 }, "out"],
  [16.95, { ...GUARD, x: 56, crouch: 7 }],
  [17.25, { ...POINT, x: 96 }, "line"],
  [17.6, { ...GUARD, x: 92 }, "out"],
  [18.0, { ...OVER, x: 92, sa: -1.57 }, "out"],
  [19.2, { ...OVER, x: 92, sa: -1.57, crouch: 5 }],
];
const MFACE = [[0, false], [2.4, true], [8.3, false], [10.3, true], [11.95, true], [14.3, false]];
const MJUMPS = [[2.22, 2.62, 46], [5.2, 5.5, 20], [5.55, 5.85, 18], [7.62, 8.2, 40], [11.45, 11.95, 46], [16.5, 16.95, 0]];
const SPINS = [[1.55, 1.85], [3.2, 3.9]];
const HIDDEN = [[9.0, 10.2], [13.9, 14.45]];
const visible = (ta) => !HIDDEN.some(([a, b]) => ta >= a && ta < b);
function monkeyPose(ta) {
  const q = { ...poseAt(MK, ta) };
  q.y = (q.y ?? 0) - arcAt(MJUMPS, ta);
  if (ta > 10.45 && ta < 11.45) { // riding: stuck to the bucking back
    const u = uniPose(ta), s = u.flip ? -1 : 1;
    q.x = u.x - s * 2 + s * u.rear * 10; q.y = -38 - u.rear * 14 + Math.round(Math.sin(ta * 30));
  }
  for (const [a, b] of SPINS) if (ta > a && ta < b) q.sa = Math.floor(ta * 24) * 0.9;
  q.flip = faceAt(MFACE, ta);
  return q;
}
// clones: [x, from, to (poof), pose, faces left]
const CLONES = [[100, 9.0, 9.65, GUARD, true], [12, 9.0, 10.1, OVER, false], [-60, 9.0, 10.6, GUARD, false], [40, 13.9, 14.35, GUARD, true],
  [70, 18.2, 20.1, OVER, false], [48, 18.25, 20.1, OVER, false]];

/** Positions for the camera and tools/motion_check.mjs. */
export function track(ta) {
  const u = uniPose(ta), m = monkeyPose(ta), vis = visible(ta);
  const live = CLONES.filter((c) => ta >= c[1] && ta < c[2]);
  const mx = vis ? m.x : live.length ? live.reduce((s, c) => s + c[0], 0) / live.length : u.x;
  return { ax: u.x, ay: -u.lift - 20, bx: mx, by: vis ? m.y - 15 : -15, lift: Math.max(u.lift, vis ? -m.y : 0),
    actors: [{ name: "unicorn", x: u.x, y: -u.lift }, { name: "monkey", x: mx, y: vis ? m.y : 0, hidden: !vis }] };
}

// ---- camera
function trackCam(ta) {
  let mx = 0, my = 0, dist = 0;
  for (const dt of [0, 0.08, 0.16]) {
    const p = track(Math.max(0, ta - dt));
    mx += (p.ax + p.bx) / 6; my += (p.ay + p.by) / 6; dist += Math.hypot(p.ax - p.bx, (p.ay - p.by) * 0.7) / 3;
  }
  const s = clamp(OUT_W / (dist * 1.25 + 160), OUT_W / 330, OUT_W / 190);
  return { x: mx, y: Math.min(-36, my - 14), s };
}
const SHOTS = [
  [0.0, 0.95, (ta, c, p) => ({ x: p.ax - 4, y: -58, s: lerp(8, 9, seg(ta, 0, 0.95)) })],
  [0.95, 1.8, (ta, c, p) => ({ x: p.bx + 4, y: lerp(-70, -24, sm(seg(ta, 0.95, 1.3))), s: lerp(10, 11.5, seg(ta, 0.95, 1.8)) })],
  [11.8, 12.85, (ta, c) => ({ x: c.x, y: -44, s: lerp(c.s, c.s * 1.25, seg(ta, 11.8, 12.85)) })],
  [14.45, 15.95, (ta, c, p) => ({ x: lerp(p.bx, p.ax, 0.45), y: lerp(-110, -80, seg(ta, 14.45, 15.95)), s: lerp(6.2, 5.2, seg(ta, 14.45, 15.95)) })],
  [18.3, 20.0, (ta, c, p) => ({ x: 96, y: -42, s: lerp(7, 8.6, seg(ta, 18.3, 20)) })],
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
  if (t < 0.3) return lerp(0.15, 0.85, t / 0.3);
  if (t > 12.0 && t < 13.85) return 0.6;
  if (t < 18.8) return 0.85;
  return lerp(0.85, 0.45, seg(t, 18.8, 19.6));
}

// ---- hand-made powers
function rainbowTrail(f, ta, on) {
  if (!on) return;
  const p = painterFor(f).place(0, 0);
  for (let i = 0; i < 14; i++) {
    const q = uniPose(ta - i * 0.035), q2 = uniPose(ta - (i + 1) * 0.035), y0 = -q.lift - 34;
    for (let k = 0; k < 6; k++) p.line(q.x, y0 + k * 2, q2.x, -q2.lift - 34 + k * 2, RAINBOW[k], 0.9 * (1 - i / 14));
  }
}
function rainbowBeam(f, a, b, t, k = 1) {
  const p = painterFor(f).place(0, 0), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d;
  const w = 1 + Math.sin(t * 40) * 0.5;
  for (let s = 0; s < 6; s++) { const o = (s - 2.5) * 1.6 * k * w; p.line(a[0] + nx * o * 0.3, a[1] + ny * o * 0.3, b[0] + nx * o, b[1] + ny * o, RAINBOW[s], 1); }
  p.beam(a[0], a[1], b[0], b[1], 1.2, WHITE, 1);
  p.glowLine(a[0], a[1], b[0], b[1], 10 * k, PINK, 0.35);
  p.glow(a[0], a[1], 10, WHITE, 0.6);
}
function hornGlow(f, U, t, k) {
  if (!U.horn || k <= 0) return;
  const p = painterFor(f).place(0, 0);
  p.glow(U.horn[0], U.horn[1], 8 + k * 10, RAINBOW[Math.floor(t * 10) % 6], 0.4 * k);
  p.glow(U.horn[0], U.horn[1], 4, WHITE, 0.6 * k);
}

const frames = new Map();
const frameFor = (w, h, tag = "back", z = 1) => { const k = tag + w + "x" + h; if (!frames.has(k)) frames.set(k, Object.assign(createFrame(w, h), { z })); return frames.get(k); };

export function renderFrame(t) {
  const ta = actionTime(t);
  const cam = camera(t, ta), [sx, sy] = shake(t);
  cam.s *= CFG.PIXEL ?? 0.75;
  const w = Math.round(OUT_W / cam.s), h = Math.round(OUT_H / cam.s);
  let f = frameFor(w, h);
  clearFrame(f);
  f.ox = Math.round(cam.x - w / 2) + sx;
  f.oy = Math.round(cam.y - h / 2) + sy;
  const uq = uniPose(ta), mq = monkeyPose(ta), vis = visible(ta);

  const marks = [];
  if (ta > 4.15) marks.push({ x: -40, r: 60, c: hex("#2a1a10"), k: 0.5 });
  if (ta > 16.05) marks.push({ x: 90, r: 50, c: hex("#1a1008"), k: 0.7 });
  drawSky(f, t, cam, PL, 1);
  drawGround(f, t, cam, PL, marks);

  // behind
  playFx(f, sunburst, uq.x - 10, -70, ta < 1.2 ? ta : -1, { seed: 2, palette: ["#4a1e5a", "#b0406a", "#ff9a5a", "#ffe08a", "#fff6d8", "#ffffff"], light: 0.6 });
  playFx(f, quake, mq.x - 6, 0, ta - 4.15, { flip: true, seed: 3, key: "quake1" });
  playFx(f, quake, 70, 0, ta - 16.05, { seed: 4, key: "quake2" });
  rainbowTrail(f, ta, (ta > 1.82 && ta < 2.8) || (ta > 7.1 && ta < 8.1) || (ta > 14.05 && ta < 14.8));

  // the fighters go on a detail frame (CFG.DETAIL x more pixels each way: finer pixels, same size on screen);
  // everything drawn after them goes on a front frame. rgbaAt lays back, fighters and front together.
  const back = f, S = splitForFighters(back, CFG.DETAIL ?? 1), g = S.detail;
  f = S.front;

  // the unicorn
  const uHit = [2.75, 6.6, 16.05, 17.3].some((a) => ta - a >= -0.01 && ta - a < 0.08);
  uq.flash = uHit ? 1 : 0;
  if (ta > 6.6 && ta < 6.95) uq.tint = [hex("#bff0ff"), 0.4 * (1 - seg(ta, 6.6, 6.95))];
  if (ta > 17.5) uq.tint = [hex("#3a2a4a"), 0.4];
  const U = drawBeast(g, Math.round(uq.x), 0, "unicorn", uq, ta);
  const hornK = ta < 1.2 ? 1 : ta > 3.0 && ta < 3.95 ? 1 : ta > 9.4 && ta < 9.7 ? 1 : ta > 11.8 && ta < 13.85 ? 1.5 : ta > 16.8 && ta < 17.3 ? 1.2 : ta > 17.6 ? 0 : 0.3;
  hornGlow(f, U, t, hornK);
  if (uq.eyes > 0.5) addLight(f, U.eye[0], U.eye[1], PINK, 0.6);

  // clones (the same monkey, poofing away when touched)
  for (const [x, a, b, pose, left] of CLONES) {
    if (ta < a || ta >= b) continue;
    const bob = Math.round(Math.sin((ta + x) * 6));
    drawMonkey(g, 0, 0, { ...pose, x, y: bob, crouch: (pose.crouch ?? 3) + (bob > 0 ? 1 : 0) }, { flip: left, t: ta, eye: hex("#ffe04a") });
    if (ta > 18) drawArcs(f, [[x, -40], [x + (left ? -1 : 1) * 3, -60], [x, -20]], t + x, 0.8, 2, 5);
  }
  // the monkey
  let M = null;
  if (vis) {
    const mHit = [3.2, 7.6, 13.8].some((a) => ta - a >= -0.01 && ta - a < 0.07);
    M = drawMonkey(g, 0, 0, mq, { flip: mq.flip, t: ta, flash: mHit ? 1 : 0, eye: hex("#ffe04a") });
    const staffTip = [M.hand[0] + M.S * Math.cos(mq.sa ?? 0) * 30 * (mq.staffK ?? 1), M.hand[1] + Math.sin(mq.sa ?? 0) * 30 * (mq.staffK ?? 1)];
    M.staffTip = staffTip;
    const zap = (ta > 1.55 && ta < 1.9) || (ta > 6.15 && ta < 6.9) || (ta > 12.1 && ta < 13.85) || (ta > 14.6 && ta < 16.1) || ta > 18.0;
    if (zap) { drawArcs(f, [M.hand, staffTip, [(M.hand[0] + staffTip[0]) / 2, (M.hand[1] + staffTip[1]) / 2], M.head], t, 1, 3, 7); drawAura(f, staffTip, t, 0.8, 14); }
  }

  // ---- powers in front
  const ud = uq.flip ? -1 : 1;
  playFx(f, landing, -80, 0, ta - 1.3, { seed: 5, key: "land1" });
  drawDownwash(f, -80, ta - 1.3, 0.15, 1.1);
  drawHit(f, [U.hip[0], U.hip[1]], ta - 2.75, Math.PI, 3, 1);
  // horn beam blocked by the spinning staff
  if (ta > 3.2 && ta < 3.9 && M) {
    const block = [M.hand[0], M.hand[1]];
    rainbowBeam(f, U.horn, block, t, 1);
    playFx(f, parry, block[0], block[1], (ta - 3.2) % 0.35, { seed: Math.floor((ta - 3.2) / 0.35) + 1, key: "parry" + Math.floor((ta - 3.2) / 0.35) });
  }
  playFx(f, starFall, mq.x, 0, ta - 5.15, { seed: 6, key: "stars", palette: CANDY.slice(0, 7) });
  // lightning call: a bolt from the sky onto the staff, then chain lightning into the unicorn
  if (ta > 6.3 && ta < 6.55 && M) drawBolt(f, M.staffTip[0] + 10, f.oy - 10, M.staffTip[0], M.staffTip[1], 31 + Math.floor(t * 20), 1, 1.2, ta < 6.37);
  playFx(f, thunderclap, mq.x, 0, ta - 6.3, { seed: 7, key: "tc1" });
  if (ta > 6.55 && ta < 6.95 && M) { drawBolt(f, M.staffTip[0], M.staffTip[1], U.body[0], U.body[1], 41 + Math.floor(t * 20), 1, 1, true); drawBolt(f, M.staffTip[0], M.staffTip[1], U.head[0], U.head[1], 51 + Math.floor(t * 20), 0.8, 0.8); }
  playFx(f, shield, U.body[0], U.body[1] + 26, ta > 6.75 && ta < 7.62 ? ta - 6.75 : ta > 15.4 && ta < 16.05 ? ta - 15.4 : -1, { seed: 8, radius: 34, palette: ["#4a1e5a", "#9a6aff", "#ff8ad8", "#ffe08a", "#ffffff"] });
  // clash: horn vs staff
  if (ta >= 7.6) { const at = [lerp(-10, -2, 0.5) + 4, -30]; drawHit(f, at, ta - 7.6, -1.57, 9, 1.6); playFx(f, crit, at[0], 0, ta - 7.6, { seed: 9, key: "crit1", light: 0.6 }); }
  // clones vanish: poofs (and the real monkey's escapes)
  for (const [x, a, b] of CLONES) if (b < 20) playFx(f, poof, x, 0, ta - b, { seed: 10 + x, key: "poofc" + x });
  playFx(f, poof, -64, 0, ta - 9.0, { seed: 11, key: "poof1" });
  playFx(f, poof, 60, 0, ta - 13.9, { seed: 12, key: "poof2" });
  for (const [x, a] of CLONES.filter((c) => c[1] > 18)) playFx(f, poof, x, 0, ta - a, { seed: 13 + x, key: "poofv" + x });
  if (ta > 9.6 && ta < 9.66) rainbowBeam(f, U.horn, [100, -18], t, 1);
  drawDownwash(f, 12, ta - 10.1, 0.15, 1.2);
  // charge-up face-off, then the beam struggle
  playFx(f, charge, U.horn[0], U.horn[1], ta > 11.8 && ta < 12.85 ? ta - 11.8 : -1, { seed: 14, palette: CANDY });
  playFx(f, chargeUp, 60, 0, ta - 12.1, { seed: 15, key: "cu" });
  let meet = null;
  if (ta > 12.85 && ta < 13.8 && M) {
    const u = seg(ta, 12.85, 13.8), mx = lerp(U.horn[0], M.staffTip[0], 0.5 + 0.18 * Math.sin(u * 14) * (1 - u * 0.5)), my = lerp(U.horn[1], M.staffTip[1], 0.5);
    meet = [mx, my];
    rainbowBeam(f, U.horn, meet, t, 1.4);
    drawBolt(f, M.staffTip[0], M.staffTip[1], mx, my, 61 + Math.floor(t * 20), 1, 1.3, true);
    drawBolt(f, M.staffTip[0], M.staffTip[1], mx, my - 4, 71 + Math.floor(t * 20), 0.7, 0.9);
    drawHit(f, meet, (ta - 12.85) % 0.18, -1.57, 20 + Math.floor((ta - 12.85) / 0.18), 0.8);
  }
  playFx(f, plasma, 24, -26, ta - 13.8, { seed: 16, key: "boom1", light: 0.6, palette: CANDY.slice(0, 7), accent: ["#ffffff", "#ffe03c", "#ff8ad8", "#7a6cff", "#3a1a5a"] });
  // the reveal in the sky, the giant staff slam
  if (ta > 14.5 && ta < 14.65 && M) drawBolt(f, M.staffTip[0] - 20, f.oy - 10, M.staffTip[0], M.staffTip[1], 81, 1, 1.2, true);
  playFx(f, slam, 72, 0, ta - 16.05, { seed: 17, key: "slam", light: 0.4 });
  playFx(f, thunderclap, 72, 0, ta - 16.05, { seed: 18, key: "tc2", light: 0.25 });
  drawHit(f, [U.body[0], U.body[1] - 6], ta - 16.05, -1.57, 22, 1.0);
  drawDownwash(f, 80, ta - 16.05, 0.15, 1.8);
  // real debris: rocks, crystal, sparks, petals and stars simulated with Rapier (PHYSICS below)
  drawPhysics(f, ta);
  drawHit(f, U.chest, ta - 17.3, ud < 0 ? 0 : Math.PI, 24, 0.8);
  playFx(f, crit, U.chest[0], 0, ta - 17.3, { seed: 19, key: "crit2", light: 0.25 });
  drawDownwash(f, 146, ta - 17.7, 0.3, 1);
  drawDownwash(f, -112, ta - 3.0, 0.3, 0.7);
  drawDownwash(f, -104, ta - 6.95, 0.3, 0.8);
  drawDownwash(f, 60, ta - 11.95, 0.3, 0.8);
  playFx(f, firework, 92, -100, ta - 18.4, { seed: 20, key: "fw1", palette: CANDY.slice(0, 7) });
  playFx(f, firework, 40, -120, ta - 18.9, { seed: 21, key: "fw2" });
  drawWeather(f, t, cam, "sparkle", 0.8, 0.6);
  return { frame: f, back, detail: g, amb: ambient(t), flash: flashAt(t) };
}

export function rgbaAt(t, out) {
  const r = renderFrame(t), f = mergeLayers(r), n = f.w * f.h, C = f.color, L = f.light;
  if (!out || out.length !== n * 4) out = new Uint8ClampedArray(n * 4);
  const amb = r.amb, fl = r.flash;
  for (let i = 0; i < n; i++) {
    const c = C[i], l = L[i], a = (c >>> 24) / 255;
    let R = (c & 255) * a * amb + (l & 255), G = ((c >>> 8) & 255) * a * amb * 0.97 + ((l >>> 8) & 255), B = ((c >>> 16) & 255) * a * amb + ((l >>> 16) & 255);
    if (fl > 0) { R += (230 + R * 0.6) * fl; G += (220 + G * 0.6) * fl; B += (250 + B * 0.6) * fl; }
    const j = i * 4; out[j] = R; out[j + 1] = G; out[j + 2] = B; out[j + 3] = 255;
  }
  return { rgba: out, w: f.w, h: f.h };
}

// ---- real physics (Rapier 2D, baked by the skill's scripts/physics_bake.mjs; times are action time)
setPhysicsLook("ice", [["#5a2a8a", "#b07aff", "#ffe0fa"], ["#7a2a6a", "#ff8ad8", "#fff0fb"]]); // the shield's crystal
setPhysicsLook("rock", [["#3a2a2e", "#6a4a46", "#9a7460"], ["#2e2a36", "#54485e", "#80708a"], ["#3e3024", "#6e5636", "#a08052"]]);
const UP = -Math.PI / 2, ux = (ta) => uniPose(ta).x, mxAt = (ta) => monkeyPose(ta).x;
export const PHYSICS = {
  gravity: 620,
  actors: { unicorn: { w: 48, h: 26, up: 12 }, monkey: { w: 14, h: 28, up: 3 } },
  spawns: [
    { t: 1.3, kind: "rock", n: 12, x: -80, y: -3, spread: 16, size: [1.4, 3.4], speed: [80, 210], angle: [UP - 1.2, UP + 1.2], seed: 1 },
    { t: 1.3, kind: "petal", n: 16, x: -80, y: -4, spread: 30, size: [1, 2.4], speed: [50, 140], angle: [UP - 1.2, UP + 1.2], life: 2.2, seed: 2 },
    { t: 4.15, kind: "rock", n: 14, x: mxAt(4.15) - 30, y: -3, spread: 50, size: [1.4, 3.6], speed: [100, 240], angle: [UP - 0.7, UP + 0.7], seed: 3 },
    { t: 5.2, kind: "star", n: 18, x: mxAt(5.15), y: -60, spread: 60, size: [1, 3], speed: [20, 80], angle: [0.6, 2.5], life: 1.8, seed: 4 },
    { t: 6.32, kind: "spark", n: 24, x: mxAt(6.3), y: -40, spread: 10, size: [1, 2.6], speed: [100, 260], angle: [-Math.PI, 0], life: 0.9, seed: 5 },
    { t: 7.6, kind: "ice", n: 26, x: ux(7.6), y: -28, spread: 40, size: [1.4, 3.6], speed: [90, 250], angle: [-Math.PI, 0], ghost: 0.25, seed: 6 },
    { t: 7.6, kind: "spark", n: 18, x: 2, y: -30, spread: 6, size: [1, 2.4], speed: [100, 260], angle: [-Math.PI, 0], life: 0.9, seed: 7 },
    { t: 10.1, kind: "rock", n: 12, x: 12, y: -3, spread: 14, size: [1.4, 3.4], speed: [90, 220], angle: [UP - 1.2, UP + 1.2], seed: 8 },
    { t: 13.8, kind: "petal", n: 26, x: 24, y: -26, spread: 20, size: [1, 2.6], speed: [80, 220], angle: [-Math.PI, Math.PI], life: 2.4, seed: 9 },
    { t: 13.8, kind: "spark", n: 22, x: 24, y: -26, spread: 10, size: [1, 2.6], speed: [120, 300], angle: [-Math.PI, 0], life: 1.0, seed: 10 },
    { t: 16.05, kind: "rock", n: 30, x: 76, y: -4, spread: 40, size: [1.6, 4.6], speed: [130, 330], angle: [UP - 1.25, UP + 1.25], seed: 11 },
    { t: 16.05, kind: "ice", n: 14, x: ux(16.05), y: -30, spread: 40, size: [1.4, 3.2], speed: [90, 240], angle: [-Math.PI, 0], ghost: 0.25, seed: 12 },
    { t: 16.05, kind: "spark", n: 26, x: 72, y: -10, spread: 20, size: [1, 2.6], speed: [120, 300], angle: [-Math.PI, 0], life: 1.1, seed: 13 },
    { t: 17.3, kind: "star", n: 14, x: ux(17.3), y: -26, spread: 10, size: [1, 2.6], speed: [80, 220], angle: [-Math.PI, 0], life: 1.2, seed: 14 },
    { t: 18.45, kind: "star", n: 22, x: 92, y: -100, spread: 30, size: [1, 3], speed: [20, 90], angle: [-Math.PI, Math.PI], life: 1.5, seed: 15 },
    { t: 18.95, kind: "star", n: 22, x: 40, y: -120, spread: 30, size: [1, 3], speed: [20, 90], angle: [-Math.PI, Math.PI], life: 1.1, seed: 16 },
  ],
  blasts: [
    { t: 13.8, x: 24, y: 0, power: 200, radius: 90 },
    { t: 16.05, x: 76, y: 0, power: 380, radius: 150 },
  ],
};
