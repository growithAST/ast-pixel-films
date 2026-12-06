// STARTER FILM (ast-pixel-films). A hero walks into the storm arena, charges up, a pixelfx lightning strike hits,
// he dashes across, a big explosion, then a hero pose on black. It is here to be REPLACED: copy its structure
// (beats -> poses/keys -> camera -> draw -> composite) and direct your own film. Pure function of t throughout.

import { createFrame, clearFrame, poseAt, READY, hex, clamp } from "../lib/pixelfx/core/index.js";
import { CFG } from "./config.js";
import { drawBackdrop, drawPillars, drawFloor, drawAsh } from "./arena.js";
import { drawHero, addLight } from "./hero.js";
import { splitForFighters, mergeLayers } from "./compose.js";
import { drawBolt, drawArcs, drawAura, drawHit, drawRubble } from "./fx.js";
import { playFx } from "./play.js";
import * as strike from "../lib/pixelfx/fx/lightning/lightning-strike.js";
import * as boom from "../lib/pixelfx/fx/explosions/big-explosion.js";

export const DURATION = CFG.DUR, OUT_W = CFG.W, OUT_H = CFG.H;
const LOOK = "king";                          // king | ninja | wizard | samurai | ranger (scene/hero.js LOOKS)
const sm = (u) => u * u * (3 - 2 * u), seg = (t, a, b) => clamp((t - a) / (b - a)), lerp = (a, b, u) => a + (b - a) * u;
// beats are fractions of the film, so the starter fits any length
const B = (f) => f * DURATION;

// ---- hit-stops and shakes: [time, seconds] / [time, pixels]
const HOLDS = [[B(0.55), 0.1]];
const SHAKES = [[B(0.35), 3], [B(0.55), 6]];
const actionTime = (t) => { for (const [a, d] of HOLDS) if (t >= a && t < a + d) return a; return t; };
function shake(t) {
  let dx = 0, dy = 0;
  for (const [a, amp] of SHAKES) { const g = t - a; if (g < 0 || g > 0.3) continue; const k = amp * (1 - g / 0.3), n = Math.floor(g * 60); dx += Math.round(Math.sin(n * 2.4) * k); dy += Math.round(Math.cos(n * 3.7) * k * 0.7); }
  return [dx, dy];
}
const flashAt = (t) => { const g = t - B(0.35); return g >= 0 && g < 0.25 ? (g < 0.07 ? 1 : 0.5 * (1 - g / 0.25)) : 0; };

// ---- the hero's poses (drawn facing right; flip mirrors him)
const GUARD = { ...READY, weapon: "sword", fx: 12, fy: -19, sa: -0.75 };
const RAISED = { crouch: 3, weapon: "sword", two: true, fx: 3, fy: -37, sa: -1.45, ffx: 6, fbx: -6, turn: 0.4 };
const DASH = { ...GUARD, crouch: 6, lean: 9, fx: 15, fy: -15, sa: -0.25 };
const CUT = { crouch: 4, lean: 5, weapon: "sword", fx: 22, fy: -24, sa: -0.25, ffx: 13, fbx: -10, bx: 2, by: -22 };
const KEYS = [
  [0, { ...GUARD, x: -120 }],
  [B(0.2), { ...GUARD, x: -40 }, "line"],
  [B(0.3), { ...RAISED, x: -36 }, "out"],
  [B(0.45), { ...RAISED, x: -36, crouch: 6 }],
  [B(0.53), { ...DASH, x: 50, ghost: 1 }, "line"],
  [B(0.55), { ...CUT, x: 60 }, "snap"],
  [B(0.75), { ...GUARD, x: 60, crouch: 7 }, "out"],
  [B(0.85), { ...RAISED, x: 60 }, "out"],
];
const WALK = [0, B(0.2)];
function heroPose(ta) {
  let q = { ...poseAt(KEYS, ta) };
  if (ta > WALK[0] && ta < WALK[1]) {
    const ph = (Math.floor(ta * 12) / 12) * 2.2 * Math.PI * 2, s = Math.sin(ph);
    q = { ...q, ffx: 3 + 8 * s, fbx: 1 - 8 * s, ffy: -2 * Math.max(0, Math.cos(ph)), fby: -2 * Math.max(0, -Math.cos(ph)) };
  }
  q.flip = false;
  return q;
}
const charge = (ta) => (ta < B(0.35) ? 0 : 1.2);

/** Positions for tools/motion_check.mjs. */
export function track(t) { const q = heroPose(actionTime(t)); return { actors: [{ name: "hero", x: q.x ?? 0, y: q.y ?? 0 }] }; }

// ---- the camera: world x, y of the centre and pixel scale s (one world pixel = s screen pixels)
const PORTRAIT = OUT_H > OUT_W;
function camera(t, ta, hx) {
  const base = PORTRAIT ? OUT_W / 200 : OUT_W / 300;              // ~200 world px wide in portrait, 300 in landscape
  if (t < B(0.2)) return { x: lerp(-60, hx, seg(t, 0, B(0.2))), y: -60, s: base };
  if (t < B(0.45)) return { x: hx + 4, y: -40, s: base * lerp(1.3, 1.6, seg(t, B(0.2), B(0.45))) };
  if (t < B(0.75)) return { x: hx - 10, y: -50, s: base * (t - B(0.55) < 0.15 && t > B(0.55) ? 1.5 : 1.05) };
  return { x: hx, y: -36, s: base * lerp(1.4, 1.9, seg(t, B(0.75), DURATION)) };
}

const frames = new Map();
const frameFor = (w, h) => { const k = w + "x" + h; if (!frames.has(k)) frames.set(k, createFrame(w, h)); return frames.get(k); };

export function renderFrame(t) {
  const ta = actionTime(t), q = heroPose(ta), hx = q.x ?? 0;
  const cam = camera(t, ta, hx), [sx, sy] = shake(t);
  cam.s *= CFG.PIXEL ?? 0.75; // pixel size: 1 chunky, 0.75 medium (default), 0.5 fine
  const w = Math.round(OUT_W / cam.s), h = Math.round(OUT_H / cam.s), back = frameFor(w, h);
  clearFrame(back);
  back.ox = Math.round(cam.x - w / 2) + sx;
  back.oy = Math.round(cam.y - h / 2) + sy;
  // three layers: the world in `back`, the fighters in `g` (CFG.DETAIL x finer pixels), effects in `f` (in front)
  const S = splitForFighters(back, CFG.DETAIL ?? 1), g = S.detail, f = S.front;
  const end = t >= B(0.85);
  if (!end) {
    drawBackdrop(back, t, cam, clamp((t - B(0.25)) / 0.5));
    drawPillars(back, t, cam);
    drawFloor(back, t, cam, ta > B(0.55) ? [{ x: 90, r: 30, k: 1, heat: clamp(1 - (ta - B(0.55)) / 2) }] : []);
  }
  const ch = charge(ta);
  const ghosts = q.ghost ? [[0.04, 1], [0.08, 0.6], [0.12, 0.3]].map(([dt, k]) => ({ pose: heroPose(ta - dt), k })) : [];
  const H = drawHero(g, 0, 0, q, { look: LOOK, t, flow: 0.3 + ch * 0.5, ghosts, ghostC: hex("#7fd0ff"), ghostK: 0.22, flip: q.flip, eye: ch ? hex("#bff0ff") : null });
  if (ch) {
    drawAura(f, H.chest, t, ch, 26);
    drawArcs(f, [H.hand, H.tip, H.P("chest"), H.P("head"), H.P("elbowN")], t, 1, 3, 3);
  }
  if (!end) {
    playFx(f, strike, H.tip[0], 0, ta - B(0.33), { seed: 3 });          // a library effect, placed in world pixels
    drawHit(f, [100, -30], ta - B(0.55), 0.2, 4, 1.4);
    playFx(f, boom, 100, 0, ta - B(0.56), { seed: 5 });
    drawRubble(f, 100, ta - B(0.55), 18, 21, 1.2);
    drawAsh(f, t, cam, 1, 1.2);
  } else {
    // the end: black, the hero lit by his own lightning, bolts behind him
    for (let i = 0; i < 3; i++) { const g = (t * 2.3 + i * 0.37) % 1; if (g < 0.22) drawBolt(back, hx + (i - 1) * 50, back.oy - 10, hx + (i - 1) * 44, 0, 200 + i * 13 + Math.floor(t * 2.3), 1 - g / 0.22, 1, false); }
  }
  return { frame: f, back, detail: g, amb: end ? 0 : ambient(t), flash: flashAt(t), end };
}
const ambient = (t) => lerp(0.35, 0.85, seg(t, 0, B(0.15)));

/** Composite into RGBA at the frame's own size: colour by ambient light, plus glow, plus flashes. */
export function rgbaAt(t, out) {
  const r = renderFrame(t), f = mergeLayers(r), n = f.w * f.h, C = f.color, L = f.light;
  if (!out || out.length !== n * 4) out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const c = C[i], l = L[i], a = (c >>> 24) / 255, k = r.end ? (c ? 0.85 : 0) : r.amb;
    let R = (c & 255) * a * k * 0.92 + (l & 255), G = ((c >>> 8) & 255) * a * k * 0.95 + ((l >>> 8) & 255), Bl = ((c >>> 16) & 255) * a * k * 1.05 + ((l >>> 16) & 255);
    if (r.flash > 0) { R += (210 + R * 0.6) * r.flash; G += (225 + G * 0.6) * r.flash; Bl += (255 + Bl * 0.6) * r.flash; }
    const j = i * 4; out[j] = R; out[j + 1] = G; out[j + 2] = Bl; out[j + 3] = 255;
  }
  return { rgba: out, w: f.w, h: f.h };
}
