// A small off-screen pixel layer: shapes filled with per-pixel shading, a clean 1 px ink outline per group,
// then stamped into a pixelfx frame. Colors are pixelfx colors (hex() numbers). Pure: no state between frames.

import { hex } from "../lib/pixelfx/core/index.js";

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const bayer = (x, y) => BAYER[((y & 3) << 2) | (x & 3)];
export const ramp = (list) => list.map(hex);
/** A ramp step from lightness l (0 dark .. 1 bright), hard steps. */
export const step = (R, l) => R[Math.max(0, Math.min(R.length - 1, Math.floor(l * R.length)))];
/** Same, with an ordered-dither seam between steps (only on big flat areas). */
export const stepD = (R, l, x, y) => step(R, l + (bayer(x, y) - 0.5) / R.length * 0.9);

export class Layer {
  constructor(w, h, ox, oy) {
    this.w = w; this.h = h; this.ox = ox; this.oy = oy; // local (0,0) sits at pixel (ox, oy)
    this.c = new Uint32Array(w * h);
  }
  clear() { this.c.fill(0); return this; }
  set(x, y, c) {
    x = Math.floor(x) + this.ox; y = Math.floor(y) + this.oy;
    if (c && x >= 0 && y >= 0 && x < this.w && y < this.h) this.c[y * this.w + x] = c;
  }
  get(x, y) {
    x = Math.floor(x) + this.ox; y = Math.floor(y) + this.oy;
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.c[y * this.w + x] : 0;
  }
  /** Rotated ellipse; fn(u, v, x, y) gets u along the long axis, v across it (both -1..1). */
  ellipse(cx, cy, rx, ry, ang, fn) {
    const R = Math.max(rx, ry) + 1, ca = Math.cos(ang), sa = Math.sin(ang);
    for (let y = Math.floor(cy - R); y <= cy + R; y++)
      for (let x = Math.floor(cx - R); x <= cx + R; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = (dx * ca + dy * sa) / rx, v = (-dx * sa + dy * ca) / ry;
        if (u * u + v * v <= 1) this.set(x, y, typeof fn === "function" ? fn(u, v, x, y) : fn);
      }
  }
  /** Even-odd filled polygon; fn(x, y) or a color. */
  poly(pts, fn) {
    let y0 = Infinity, y1 = -Infinity;
    for (const [, y] of pts) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    for (let y = Math.floor(y0); y <= y1; y++) {
      const sy = y + 0.5, xs = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) this.set(x, y, typeof fn === "function" ? fn(x, y) : fn);
    }
  }
  /** A tapered capsule from (x0,y0,r0) to (x1,y1,r1); fn(s along 0..1, d across -1..1, x, y). */
  capsule(x0, y0, x1, y1, r0, r1, fn) {
    const L = Math.hypot(x1 - x0, y1 - y0) || 1e-6, ux = (x1 - x0) / L, uy = (y1 - y0) / L, R = Math.max(r0, r1) + 1;
    for (let y = Math.floor(Math.min(y0, y1) - R); y <= Math.max(y0, y1) + R; y++)
      for (let x = Math.floor(Math.min(x0, x1) - R); x <= Math.max(x0, x1) + R; x++) {
        const px = x + 0.5 - x0, py = y + 0.5 - y0, s = Math.max(0, Math.min(1, (px * ux + py * uy) / L));
        const r = r0 + (r1 - r0) * s, d = (px * -uy + py * ux) / Math.max(r, 0.5), dd = Math.hypot(px - ux * s * L, py - uy * s * L);
        if (dd <= r) this.set(x, y, typeof fn === "function" ? fn(s, d, x, y) : fn);
      }
  }
  /** A 1 px line. */
  line(x0, y0, x1, y1, c) {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1;
    for (let i = 0; i <= n; i++) this.set(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, typeof c === "function" ? c(i / n) : c);
  }
  /** Ink every empty pixel that touches a filled one (4-neighbours). */
  outline(ink) {
    const { w, h, c } = this, out = c.slice();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (c[i]) continue;
        if ((x > 0 && c[i - 1]) || (x < w - 1 && c[i + 1]) || (y > 0 && c[i - w]) || (y < h - 1 && c[i + w])) out[i] = ink;
      }
    this.c = out;
    return this;
  }
  /** Lay another layer on top (same size and origin). */
  over(L) {
    for (let i = 0; i < this.c.length; i++) if (L.c[i]) this.c[i] = L.c[i];
    return this;
  }
  /**
   * Stamp into a pixelfx frame with local (0,0) at world (X, Y), mirrored if flip. tint(c, lx, ly) may recolor.
   */
  stamp(frame, X, Y, flip = false, tint = null) {
    const { w, h, c, ox, oy } = this, F = frame.color, FW = frame.w, FH = frame.h;
    const bx = Math.round(X) - frame.ox, by = Math.round(Y) - frame.oy;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let col = c[y * w + x];
        if (!col) continue;
        const lx = x - ox, ly = y - oy;
        if (tint) col = tint(col, lx, ly);
        const sx = bx + (flip ? -lx - 1 : lx), sy = by + ly;
        if (sx >= 0 && sy >= 0 && sx < FW && sy < FH) F[sy * FW + sx] = col;
      }
  }
}
