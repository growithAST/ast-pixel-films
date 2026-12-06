// Outdoor places for beast fights, all functions of the camera and t: sky with a moon or sun, stars, an aurora,
// far mountains, a ridge of trees, and the ground. One PLACE object holds the palette, so a new place is a new object.

import { hex, mix, rand, noise2, fbm, painterFor, cycle } from "../lib/pixelfx/core/index.js";
import { bayer, ramp, step } from "./raster.js";

export const PLACES = {
  // a frozen mountain pass at night: green-violet aurora, snow on the ground, dark pines
  snow: {
    sky: ramp(["#05060f", "#0a0d1e", "#10162e", "#18223f", "#22304f", "#2e4060"]),
    aurora: ["#1a6a5a", "#3ad8a0", "#8affc8", "#9a6aff"].map(hex), auroraK: 1,
    moon: { x: 70, y: -150, r: 13, c: hex("#eef4ff"), glow: hex("#6a8ac8") }, stars: 1,
    far: ramp(["#0e1426", "#16203a", "#22304e", "#40567a", "#9ab0d0", "#e0ecff"]), farSnow: true,
    mid: ramp(["#060a12", "#0a1220", "#0e1a2a"]), trees: "pine",
    ground: ramp(["#2a3a5a", "#4a6088", "#7a92b8", "#aec2e0", "#dce8f8", "#ffffff"]), groundTop: hex("#ffffff"), rocks: hex("#1a2236"),
  },
  // an enchanted valley at dusk: pink-gold sky, violet hills, round trees, grass with glowing flowers
  dusk: {
    sky: ramp(["#2a1440", "#4a1e5a", "#7a2a6a", "#b0406a", "#e06a5a", "#ffa85a", "#ffd88a"]),
    aurora: null, sun: { x: -40, y: -40, r: 12, c: hex("#fff0b0"), glow: hex("#ff9a5a") }, stars: 0.3,
    far: ramp(["#2a1640", "#3a1e56", "#4e2a6a", "#6a3a7e", "#8a4e8e", "#a86a9a"]), farSnow: false,
    mid: ramp(["#140a1e", "#1e1030", "#2a1640"]), trees: "round",
    ground: ramp(["#0e2a1a", "#164226", "#1e5a2e", "#2e7a36", "#4a9a3a", "#7ac04a"]), groundTop: hex("#9ae05a"), rocks: hex("#0a1a10"),
    flowers: ["#ff6ad5", "#ffe04a", "#6af0ff", "#ffffff"].map(hex),
  },
};

const ridge = (x, seed, a) => fbm(x * 0.006 + seed, seed * 0.37, seed, 4) * a;

/** Sky, aurora, moon/sun, stars, far mountains and the tree ridge. Writes every pixel above the floor. */
export function drawSky(frame, t, cam, P, k = 1) {
  const { w, h, ox, oy, color: C } = frame;
  for (let sx = 0; sx < w; sx++) {
    const wx = ox + sx;
    const fx = wx - cam.x * 0.8, mx = wx - cam.x * 0.55, tx = wx - cam.x * 0.3;
    const farTop = -40 - ridge(fx, 3, 120) + 20, midTop = -10 - ridge(mx, 9, 40) - 6;
    for (let sy = 0; sy < h; sy++) {
      const wy = oy + sy;
      if (wy >= 0) break;
      const hz = Math.max(0, Math.min(1, (wy + 200) / 200));
      let c = step(P.sky, hz * 0.95 + (bayer(sx, sy) - 0.5) * 0.1);
      // stars, twinkling
      if (P.stars && hz < 0.7 && rand(Math.floor(fx), wy, 5) > 1 - 0.004 * P.stars) c = mix(c, hex("#ffffff"), 0.5 + 0.5 * Math.sin(t * 3 + wx));
      // aurora: curtains swaying across the upper sky
      if (P.aurora) {
        const ax = wx - cam.x * 0.9, band = -150 + Math.sin(ax * 0.012 + t * 0.4) * 22 + Math.sin(ax * 0.031 - t * 0.7) * 8;
        const d = wy - band;
        if (d > -6 && d < 50) {
          const curtain = 0.55 + 0.45 * Math.sin(ax * 0.07 + Math.sin(ax * 0.021 + t * 0.6) * 3);
          const a = (d < 0 ? (d + 6) / 6 : Math.pow(1 - d / 50, 1.6)) * curtain * 0.45 * P.auroraK * k + (bayer(sx, sy) - 0.5) * 0.08;
          if (a > 0.06) c = mix(c, P.aurora[Math.min(3, Math.floor(Math.max(0, d) / 16))], a);
        }
      }
      // far mountains with snowy tops
      if (wy > farTop) {
        const sl = (ridge(fx + 2, 3, 120) - ridge(fx - 2, 3, 120)) * 0.6;
        let l = 0.3 + sl * 0.15 - (wy - farTop) / 260;
        if (P.farSnow && wy < farTop + 10 + Math.sin(fx * 0.3) * 3) l = 0.75 + sl * 0.3;
        c = step(P.far, l + (bayer(sx, sy) - 0.5) * 0.08);
      }
      // the tree ridge
      if (wy > midTop - treeH(tx, P.trees)) c = step(P.mid, 0.3 + (wy - midTop) / 90 + (rand(Math.floor(tx / 2), Math.floor(wy / 2), 2) - 0.5) * 0.25);
      C[sy * w + sx] = c;
    }
  }
  // moon or sun with a glow
  const p = painterFor(frame).place(0, 0), O = P.moon ?? P.sun;
  if (O) {
    const x = O.x + cam.x * 0.92, y = O.y + cam.y * 0.9;
    p.glow(x, y, O.r * 4, O.glow, 0.35 * k);
    for (let j = -O.r; j <= O.r; j++) for (let i = -O.r; i <= O.r; i++) if (i * i + j * j <= O.r * O.r) {
      const sx = Math.round(x + i) - ox, sy = Math.round(y + j) - oy;
      if (sx >= 0 && sy >= 0 && sx < w && sy < h && oy + sy < farTopAt(x + i, cam)) C[sy * w + sx] = P.moon && rand(i, j, 7) < 0.12 && i * i + j * j < (O.r - 2) ** 2 ? mix(O.c, hex("#a8b8d0"), 0.6) : O.c;
    }
  }
}
const farTopAt = (wx, cam) => -40 - ridge(wx - cam.x * 0.8, 3, 120) + 20;
function treeH(x, kind) {
  if (kind === "pine") { const cell = Math.floor(x / 9), u = ((x % 9) + 9) % 9, hgt = 10 + rand(cell, 3) * 16; return Math.max(0, hgt - Math.abs(u - 4.5) * (hgt / 4.5) * (1 - (Math.floor((hgt - Math.abs(u - 4.5) * 2)) % 4 === 0 ? 0.2 : 0))); }
  const cell = Math.floor(x / 16), u = ((x % 16) + 16) % 16, r = 6 + rand(cell, 4) * 4, d = (u - 8) / r;
  return Math.abs(d) < 1 ? 8 + rand(cell, 6) * 10 + Math.sqrt(1 - d * d) * r : 2;
}

/** The ground: snow or grass with texture, rows getting bigger towards us, scorch / frost patches. */
export function drawGround(frame, t, cam, P, marks = []) {
  const { w, h, ox, oy, color: C } = frame;
  for (let sy = 0; sy < h; sy++) {
    const wy = oy + sy;
    if (wy < 0) continue;
    for (let sx = 0; sx < w; sx++) {
      const wx = ox + sx;
      const n = noise2(wx * 0.08, wy * 0.35, 4), n2 = noise2(wx * 0.3, wy * 0.9, 8);
      let c = wy === 0 ? P.groundTop : step(P.ground, 0.85 - wy / 60 + (n - 0.5) * 0.35 + (n2 - 0.5) * 0.15 + (bayer(sx, sy) - 0.5) * 0.1);
      if (wy > 3 && rand(Math.floor(wx / 3), Math.floor(wy / 2), 11) > 0.985) c = P.rocks;
      if (P.flowers && wy > 1 && rand(wx, wy, 13) > 0.988) { c = P.flowers[Math.floor(rand(wx, wy, 14) * 4)]; }
      for (const m of marks) {
        const d = Math.hypot((wx - m.x) / m.r, (wy - 2) / (m.r * 0.25));
        if (d < 1) c = mix(c, m.c, m.k * (1 - d * d * 0.5));
      }
      C[sy * w + sx] = c;
    }
  }
  if (P.flowers) { // glowing flowers breathe light
    const p = painterFor(frame).place(0, 0);
    for (let i = 0; i < 40; i++) { const x = Math.floor(cam.x / 40) * 40 + (i - 20) * 23 + Math.floor(rand(i, 1) * 20), y = 2 + Math.floor(rand(i, 2) * 14); p.glow(x, y, 5, P.flowers[i % 3], 0.18 * (0.6 + 0.4 * Math.sin(t * 2 + i))); }
  }
}

/** Falling snow or floating sparkles / petals over everything. */
export function drawWeather(frame, t, cam, kind = "snow", density = 1, wind = 1) {
  const p = painterFor(frame).place(0, 0), { w, h, ox, oy } = frame;
  cycle(t, 5, Math.round(90 * density), 77, 5, (age, life, r) => {
    const x0 = ox + r.range(-40, w + 40), y0 = oy - 10 + r.range(-20, h * 0.4);
    const x = x0 + age * 14 * wind + Math.sin(age * 2 + r.range(0, 6)) * 5, y = y0 + age * (kind === "snow" ? 30 : 6);
    const k = Math.sin((age / life) * Math.PI);
    if (kind === "snow") p.dot(x, y, r.chance(0.3) ? hex("#ffffff") : hex("#c8d8f0"), k);
    else { const c = r.chance(0.5) ? hex("#ffe08a") : hex("#ff9ad5"); p.dot(x, y - age * 10, c, k); if (r.chance(0.3)) p.glow(x, y - age * 10, 3, c, 0.3 * k); }
  });
}
