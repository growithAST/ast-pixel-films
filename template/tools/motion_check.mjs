// node tools/motion_check.mjs  -> is everything moving, do the fighters swap sides, are they in view?
// Needs scene/film.js to export track(t) -> { actors: [{ name, x, y }] } (world pixels; y up is negative).
import * as film from "../scene/film.js";
const { CFG } = await import("../scene/config.js");
if (!film.track) { console.log("film.js exports no track(t): nothing to check"); process.exit(0); }
const D = film.DURATION, fps = CFG.FPS, names = film.track(0).actors.map((a) => a.name), MIN = +(process.env.MIN || 25);
for (const [ai, name] of names.entries()) {
  const low = [];
  for (let w = 0; w < D - 1; w += 0.5) {
    let path = 0, a = film.track(w).actors[ai];
    for (let t = w + 1 / fps; t <= w + 0.5 + 1e-6; t += 1 / fps) { const b = film.track(t).actors[ai]; path += Math.hypot(b.x - a.x, b.y - a.y); a = b; }
    if (path < MIN) low.push(`${w.toFixed(1)}s:${path.toFixed(0)}px`);
  }
  console.log(`${name}: half-seconds moving under ${MIN}px:`, low.length ? low.join(" ") : "none");
}
if (names.length > 1) {
  let prev = 0, swaps = [], inView = 0, n = 0;
  for (let i = 0; i < D * fps; i++) {
    const t = i / fps, [A, B] = film.track(t).actors, s = Math.sign(B.x - A.x);
    if (prev && s && s !== prev) swaps.push(t.toFixed(2));
    if (s) prev = s;
    if (i % 3 === 0 && film.renderFrame) {
      const f = film.renderFrame(t).frame; n++;
      if ([A, B].every((p) => p.x > f.ox - 10 && p.x < f.ox + f.w + 10)) inView++;
    }
  }
  console.log(`side swaps (${names[0]} vs ${names[1]}):`, swaps.length, swaps.join(" "));
  if (n) console.log("both in view:", ((inView / n) * 100).toFixed(0) + "%");
}
