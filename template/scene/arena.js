// The scorched arena: smoky sky, a ruined ring wall, broken burning pillars, cracked and scorched stone, drifting ash.
// Every layer is a function of the camera and of t alone. World: x right, y down, the floor at y = 0.

import { hex, mix, rand, noise2, fbm, cycle, painterFor } from "../lib/pixelfx/core/index.js";
import { flameTongue, LAYERS, smokePuff, ember, drift, noiseFor } from "../lib/pixelfx/fx/fire/_lib.js";
import { bayer, ramp, step } from "./raster.js";
import { addLight } from "./hero.js";

const STORM = ramp(["#05040a", "#0b0a18", "#141327", "#1e1d3a", "#2b2b52", "#3e3f70", "#5a5e96"]);
const SKY = ramp(["#0c070b", "#170b10", "#241015", "#3a1717", "#55211a", "#77321c", "#9a4a22"]);
const WALL = ramp(["#120b10", "#1c1218", "#2a1b20", "#3a262a"]);
const STONE = ramp(["#140d10", "#21161a", "#2e2024", "#3e2c2c", "#544036", "#6a5040"]);
const PILLAR = ramp(["#150e12", "#24191c", "#352628", "#4a3632", "#62483e"]);
const FIRE_H = ["#ffffff", "#fff3a6", "#ffe26b", "#ffc23d", "#ff8a2a", "#f2561d", "#c9281f", "#8a1f17", "#4a1712"].map(hex);
const EMB = ["#ffe26b", "#ffb347", "#f2561d", "#8a1f17"].map(hex);
const INK = hex("#0c0709"), GLOW = hex("#ff7a2a"), CRACK = ramp(["#5a1608", "#a8300e", "#ff6a1a", "#ffc24a"]);
const NL = noiseFor(4);

const PILLARS = [-250, -175, -95, 150, 225, 300, 380].map((x, i) => ({ x, h: 40 + rand(i, 3) * 46, w: 9 + Math.floor(rand(i, 4) * 5), fire: i % 2 === 0, broke: rand(i, 5) }));

/** The sky, ring wall and far smoke. Writes every pixel of the frame. */
export function drawBackdrop(frame, t, cam, storm = 0, glowK = 1) {
  const { w, h, ox, oy, color: C } = frame;
  for (let sy = 0; sy < h; sy++) {
    const wy = oy + sy, skyY = wy * 0.35 - cam.y * 0.0; // the sky barely moves with the camera
    for (let sx = 0; sx < w; sx++) {
      const wx = ox + sx;
      // sky: dark above, a smoky fire glow towards the horizon, slow rolling clouds of smoke
      const hz = Math.max(0, Math.min(1, (wy + 150) / 150));
      const cl = fbm((wx * 0.25 + cam.x * -0.1) * 0.02 + t * 0.03, wy * 0.035, 7, 3);
      let l = hz * 0.82 + (cl - 0.5) * 0.35;
      let c = step(SKY, l + (bayer(sx, sy) - 0.5) * 0.12);
      if (storm > 0) {
        // storm clouds: a slow swirl of dark billows over the arena
        const ang = Math.atan2(wy + 200, wx - 40) + t * 0.25 * storm, rr = Math.hypot(wx - 40, wy + 200);
        const sw = fbm(Math.cos(ang) * rr * 0.02 + 10, Math.sin(ang) * rr * 0.02, 5, 3);
        const flick = Math.max(0, Math.sin(t * 23 + Math.floor(t * 3) * 1.7)) * (sw > 0.58 ? 0.35 : 0);
        const ls = (1 - hz) * 0.3 + hz * 0.5 + (sw - 0.5) * 1.2 + flick;
        c = mix(c, step(STORM, ls + (bayer(sx, sy) - 0.5) * 0.12), Math.min(1, storm));
      }
      // the ring wall far behind: parallax 0.45
      const px = wx - cam.x * 0.55, base = -14, topY = -66 + Math.round(Math.sin(px * 0.013) * 3);
      if (wy < base && wy >= topY - 4) {
        const merlon = Math.floor(px / 7) % 2 === 0;
        if (wy >= topY || merlon) {
          const ax = ((px % 30) + 30) % 30, archTop = -50, inArch = ax > 8 && ax < 22 && wy > archTop + Math.pow(Math.abs(ax - 15) / 7, 2) * 6;
          const inArch2 = ax > 11 && ax < 19 && wy > -74 && wy < -62;
          if (inArch) c = mix(SKY[1], GLOW, (0.06 + 0.05 * Math.sin(t * 3 + px * 0.2) + (wy > -30 ? 0.08 : 0)) * glowK);
          else if (inArch2) c = SKY[1];
          else c = step(WALL, 0.55 - (wy - topY) / 120 + (ax < 2 || ax > 28 ? -0.2 : 0) + (wy === topY || wy === topY - 4 ? 0.3 : 0));
        }
      }
      // a low far rim of rubble at the horizon
      if (wy >= base && wy < 0) c = step(WALL, 0.2 + (wy - base) / 60 + (rand(Math.floor(px / 3), 9) - 0.5) * 0.2);
      C[sy * w + sx] = c;
    }
  }
}

/** Broken pillars with fires on some; drawn before the fighters. */
export function drawPillars(frame, t, cam) {
  const p = painterFor(frame);
  for (const P of PILLARS) {
    const x = P.x - cam.x * 0.18; // a little parallax: they stand behind the arena floor
    const top = -P.h;
    for (let y = Math.floor(top); y < 0; y++)
      for (let i = 0; i < P.w; i++) {
        const u = i / (P.w - 1), broken = y < top + 6 && rand(i, Math.floor(P.x)) * 6 > y - top;
        if (broken) continue;
        const fl = (i % 3 === 0 ? -0.15 : 0) + 0.7 - u * 0.6 + (rand(i, y, 2) - 0.5) * 0.1;
        setPx(frame, x + i, y, step(PILLAR, fl));
      }
    // ink edges
    for (let y = Math.floor(top); y < 0; y++) { setPx(frame, x - 1, y, INK); setPx(frame, x + P.w, y, INK); }
    if (P.fire) {
      const fx = x + P.w / 2, fy = top + 2, N = (rate, seed = 0) => NL(t, rate, seed);
      p.place(0, 0);
      for (let k = 0; k < 3; k++) flameTongue(p, fx + (k - 1) * 3, fy, 9 + 4 * N(3, k + P.x), 3, N(2, k) * 2, N, Math.floor(P.x) + k * 7, FIRE_H, LAYERS);
      p.glow(fx, fy - 4, 34, GLOW, 0.3 + 0.08 * N(6, 3));
      cycle(t, 2.2, 5, Math.floor(P.x), 2.2, (age, life, r) => smokePuff(p, fx + age * 10, fy - 12 - age * 18, 1 - age / life, 4 + r.range(0, 3), 0, true, 0.6));
    }
  }
}

/** The arena floor: cracked, scorched stone with glowing seams; and scorch marks where fire has hit. */
export function drawFloor(frame, t, cam, scorches = []) {
  const { w, h, ox, oy, color: C } = frame;
  for (let sy = 0; sy < h; sy++) {
    const wy = oy + sy;
    if (wy < 0) continue;
    for (let sx = 0; sx < w; sx++) {
      const wx = ox + sx;
      // rows of slabs that get taller towards us
      const row = Math.floor(Math.sqrt(wy * 6)), rowTop = Math.ceil((row * row) / 6), offs = row * 17;
      const sw = 22 + row * 4, col = Math.floor((wx + offs) / sw), sxl = (((wx + offs) % sw) + sw) % sw;
      let l = 0.62 - wy / 70 + (rand(col, row, 1) - 0.5) * 0.18 + (noise2(wx * 0.15, wy * 0.3, 4) - 0.5) * 0.12;
      let c;
      if (wy === 0) c = STONE[5];
      else if (wy === rowTop || sxl === 0) c = STONE[0];
      else c = step(STONE, l);
      // glowing cracks: thin seams of ember light that breathe
      const n = noise2(wx * 0.05, wy * 0.14, 11);
      if (wy > 2 && Math.abs(n - 0.5) < 0.012) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + wx * 0.07);
        c = step(CRACK, 0.35 + pulse * 0.5);
        addLight(frame, wx, wy - 1, GLOW, 0.12 * pulse);
      }
      // scorch marks: dark burned patches with a hot rim that cools
      for (const s of scorches) {
        const d = Math.hypot((wx - s.x) / s.r, (wy - 2) / (s.r * 0.22));
        if (d < 1) {
          c = mix(c, hex("#0a0507"), 0.75 * s.k * (1 - d * d * 0.6));
          if (d > 0.7 && s.heat > 0 && rand(wx, wy, 3) < 0.4) c = mix(c, CRACK[2], s.heat * 0.8);
        }
      }
      C[sy * w + sx] = c;
    }
  }
}

/** Ash and embers carried on the wind across the whole picture. density 0..1. */
export function drawAsh(frame, t, cam, density = 1, wind = 1) {
  const p = painterFor(frame);
  p.place(0, 0);
  const { w, h, ox, oy } = frame;
  cycle(t, 6, Math.round(70 * density), 41, 6, (age, life, r) => {
    const x0 = ox + r.range(-60, w + 20), y0 = oy + r.range(-10, h);
    const x = x0 + age * 26 * wind + Math.sin(age * 2 + r.range(0, 6)) * 4, y = y0 + age * 6 + Math.sin(age * 1.3 + r.range(0, 6)) * 3;
    const k = Math.sin((age / life) * Math.PI);
    if (r.chance(0.3)) ember(p, x, y, k, r.chance(0.2) ? 2 : 1, EMB, age * 30);
    else p.dot(x, y, r.chance(0.5) ? hex("#6a5a5a") : hex("#3a2e30"), k);
  });
}

function setPx(frame, x, y, c) {
  const sx = Math.floor(x) - frame.ox, sy = Math.floor(y) - frame.oy;
  if (sx >= 0 && sy >= 0 && sx < frame.w && sy < frame.h) frame.color[sy * frame.w + sx] = c;
}
