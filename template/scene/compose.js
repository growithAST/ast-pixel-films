// Fine fighters on a chunky world. The world (sky, ground) and the effects are drawn at the film's pixel size; the
// fighters are drawn on a detail frame with CFG.DETAIL x more pixels each way (finer pixels, same size on screen).
//
// In renderFrame, after the background and the effects that go behind the fighters:
//   const S = splitForFighters(f, CFG.DETAIL);  f = S.front;   // keep drawing effects into f: they land in front
//   drawBeast(S.detail, ...); drawHero(S.detail, ...);          // fighters into the detail frame
//   return { frame: f, back: S.back, detail: S.detail, ... };
// In rgbaAt: const f = mergeLayers(r);  then grade f.color / f.light as before (f.w x f.h is the detail size).
import { createFrame, clearFrame } from "../lib/pixelfx/core/index.js";

const cache = new Map();
const frameOf = (tag, w, h, z) => {
  const key = tag + w + "x" + h;
  if (!cache.has(key)) cache.set(key, Object.assign(createFrame(w, h), { z }));
  return cache.get(key);
};

/** Start the fighters' layer: returns { back: f, detail, front } (front is empty, same place as f). */
export function splitForFighters(f, K = 1) {
  const detail = frameOf("detail", f.w * K, f.h * K, K), front = frameOf("front", f.w, f.h, 1);
  clearFrame(detail); detail.ox = f.ox * K; detail.oy = f.oy * K;
  clearFrame(front); front.ox = f.ox; front.oy = f.oy;
  return { back: f, detail, front };
}

/** One frame at detail size: front over fighters over back, light from all three added. Without a detail frame: r.frame. */
export function mergeLayers(r) {
  const d = r.detail;
  if (!d) return r.frame;
  const fr = r.frame, bk = r.back, K = d.z, w = fr.w, W = d.w, H = d.h;
  const out = frameOf("merged", W, H, K), C = out.color, L = out.light;
  const FC = fr.color, FL = fr.light, BC = bk.color, BL = bk.light, DC = d.color, DL = d.light;
  for (let y = 0; y < H; y++) {
    const row = ((y / K) | 0) * w;
    for (let x = 0; x < W; x++) {
      const i = row + ((x / K) | 0), j = y * W + x;
      const fc = FC[i], lo = DC[j] || BC[i], fa = fc >>> 24;
      if (!fc) C[j] = lo;
      else if (fa === 255 || !lo) C[j] = fc;
      else {
        // see-through smoke and dust in front: blend over what is below (fighter or world)
        const k = fa / 255, la = (lo >>> 24) / 255, oa = k + la * (1 - k), q = k / (oa || 1);
        const ch = (sh) => (((fc >>> sh) & 255) * q + ((lo >>> sh) & 255) * (1 - q)) & 255;
        C[j] = (((oa * 255) & 255) << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0);
      }
      const a = BL[i], b = FL[i], c = DL[j];
      if (!(b | c)) { L[j] = a; continue; }
      const R = Math.min(255, (a & 255) + (b & 255) + (c & 255)), G = Math.min(255, ((a >>> 8) & 255) + ((b >>> 8) & 255) + ((c >>> 8) & 255)), B = Math.min(255, ((a >>> 16) & 255) + ((b >>> 16) & 255) + ((c >>> 16) & 255));
      L[j] = (255 << 24) | (B << 16) | (G << 8) | R;
    }
  }
  return out;
}
