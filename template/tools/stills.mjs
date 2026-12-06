// node tools/stills.mjs out.png 1 2.5 6 ...  -> a contact sheet of stills at those times (env CW cell width, COLS columns)
import { rgbaAt } from "../scene/film.js";
import { CFG } from "../scene/config.js";
import { encodePNG } from "./png.mjs";
import { writeFileSync } from "node:fs";
const [out, ...ts] = process.argv.slice(2); const times = ts.map(Number);
const portrait = CFG.H > CFG.W;
const CW = +(process.env.CW || (portrait ? 360 : 960)), CH = Math.round(CW * CFG.H / CFG.W), cols = +(process.env.COLS || (portrait ? 4 : 2)), rows = Math.ceil(times.length / cols);
const sheet = new Uint8Array(CW * cols * CH * rows * 4);
let ms = 0;
times.forEach((t, k) => {
  const t0 = performance.now(); const { rgba, w, h } = rgbaAt(t); ms += performance.now() - t0;
  const ox = (k % cols) * CW, oy = Math.floor(k / cols) * CH;
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
    const sx = Math.floor(x * w / CW), sy = Math.floor(y * h / CH), s = (sy * w + sx) * 4, d = ((oy + y) * CW * cols + ox + x) * 4;
    sheet[d] = rgba[s]; sheet[d + 1] = rgba[s + 1]; sheet[d + 2] = rgba[s + 2]; sheet[d + 3] = 255;
  }
});
writeFileSync(out, encodePNG(CW * cols, CH * rows, sheet));
console.log("avg ms/frame", (ms / times.length).toFixed(1), "(keep under ~60 for a smooth preview)");
