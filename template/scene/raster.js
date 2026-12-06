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
  /** w, h, ox, oy in world pixels; k = detail (k x k layer pixels per world pixel). Shapes take world coordinates. */
  constructor(w, h, ox, oy, k = 1) {
    this.k = k; this.w = w * k; this.h = h * k; this.ox = ox * k; this.oy = oy * k; // local (0,0) sits at pixel (ox, oy)
    this.c = new Uint32Array(this.w * this.h);
  }
  clear() { this.c.fill(0); return this; }
  /** One layer pixel (layer-local units, k per world pixel). */
  px(X, Y, c) {
    X += this.ox; Y += this.oy;
    if (c && X >= 0 && Y >= 0 && X < this.w && Y < this.h) this.c[Y * this.w + X] = c;
  }
  /** A world pixel: a k x k block, so small details (eyes, noses) keep their size. */
  set(x, y, c) {
    const k = this.k, X = Math.floor(x * k), Y = Math.floor(y * k);
    if (k === 1) return this.px(X, Y, c);
    const X0 = Math.floor(Math.floor(x) * k), Y0 = Math.floor(Math.floor(y) * k);
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) this.px(X0 + i, Y0 + j, c);
    void X; void Y;
  }
  get(x, y) {
    const X = Math.floor(x * this.k) + this.ox, Y = Math.floor(y * this.k) + this.oy;
    return X >= 0 && Y >= 0 && X < this.w && Y < this.h ? this.c[Y * this.w + X] : 0;
  }
  /** Rotated ellipse; fn(u, v, x, y) gets u along the long axis, v across it (both -1..1), x y in world units. */
  ellipse(cx, cy, rx, ry, ang, fn) {
    const k = this.k, R = Math.max(rx, ry) + 1, ca = Math.cos(ang), sa = Math.sin(ang);
    for (let Y = Math.floor((cy - R) * k); Y <= (cy + R) * k; Y++)
      for (let X = Math.floor((cx - R) * k); X <= (cx + R) * k; X++) {
        const x = X / k, y = Y / k, dx = (X + 0.5) / k - cx, dy = (Y + 0.5) / k - cy, u = (dx * ca + dy * sa) / rx, v = (-dx * sa + dy * ca) / ry;
        if (u * u + v * v <= 1) this.px(X, Y, typeof fn === "function" ? fn(u, v, k === 1 ? x : x, y) : fn);
      }
  }
  /** Even-odd filled polygon; fn(x, y) or a color. */
  poly(pts, fn) {
    const k = this.k;
    let y0 = Infinity, y1 = -Infinity;
    for (const [, y] of pts) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    for (let Y = Math.floor(y0 * k); Y <= y1 * k; Y++) {
      const sy = (Y + 0.5) / k, xs = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2)
        for (let X = Math.round(xs[q] * k); X < Math.round(xs[q + 1] * k); X++) this.px(X, Y, typeof fn === "function" ? fn(X / k, Y / k) : fn);
    }
  }
  /** A tapered capsule from (x0,y0,r0) to (x1,y1,r1); fn(s along 0..1, d across -1..1, x, y). */
  capsule(x0, y0, x1, y1, r0, r1, fn) {
    const k = this.k, L = Math.hypot(x1 - x0, y1 - y0) || 1e-6, ux = (x1 - x0) / L, uy = (y1 - y0) / L, R = Math.max(r0, r1) + 1;
    for (let Y = Math.floor((Math.min(y0, y1) - R) * k); Y <= (Math.max(y0, y1) + R) * k; Y++)
      for (let X = Math.floor((Math.min(x0, x1) - R) * k); X <= (Math.max(x0, x1) + R) * k; X++) {
        const px = (X + 0.5) / k - x0, py = (Y + 0.5) / k - y0, s = Math.max(0, Math.min(1, (px * ux + py * uy) / L));
        const r = r0 + (r1 - r0) * s, d = (px * -uy + py * ux) / Math.max(r, 0.5), dd = Math.hypot(px - ux * s * L, py - uy * s * L);
        if (dd <= r) this.px(X, Y, typeof fn === "function" ? fn(s, d, X / k, Y / k) : fn);
      }
  }
  /** A line one world pixel thick (k layer pixels). */
  line(x0, y0, x1, y1, c) {
    const k = this.k, n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * k) || 1, t = Math.max(1, Math.round(k * 0.5));
    for (let i = 0; i <= n; i++) {
      const X = Math.floor((x0 + ((x1 - x0) * i) / n) * k), Y = Math.floor((y0 + ((y1 - y0) * i) / n) * k), col = typeof c === "function" ? c(i / n) : c;
      for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) this.px(X + a, Y + b, col);
    }
  }
  /** Ink every empty pixel that touches a filled one (4-neighbours), thick layer pixels wide. */
  outline(ink, thick = OUTLINE(this.k)) {
    const { w, h } = this;
    for (let pass = 0; pass < thick; pass++) {
      const c = this.c, out = c.slice();
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (c[i]) continue;
          if ((x > 0 && c[i - 1]) || (x < w - 1 && c[i + 1]) || (y > 0 && c[i - w]) || (y < h - 1 && c[i + w])) out[i] = ink;
        }
      this.c = out;
    }
    return this;
  }
  /** Lay another layer on top (same size and origin). */
  over(L) {
    for (let i = 0; i < this.c.length; i++) if (L.c[i]) this.c[i] = L.c[i];
    return this;
  }
  /**
   * Stamp into a pixelfx frame with local (0,0) at world (X, Y), mirrored if flip. tint(c, lx, ly) may recolor.
   * A detail frame (frame.z = k) gets every layer pixel; its ox / oy are in its own (fine) pixels.
   */
  stamp(frame, X, Y, flip = false, tint = null) {
    const { w, h, c, ox, oy, k } = this, z = frame.z ?? 1, F = frame.color, FW = frame.w, FH = frame.h;
    if (z !== k) throw new Error(`Layer detail ${k} stamped into a frame of detail ${z}`);
    const bx = Math.round(X * z) - frame.ox, by = Math.round(Y * z) - frame.oy;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let col = c[y * w + x];
        if (!col) continue;
        const lx = x - ox, ly = y - oy;
        if (tint) col = tint(col, lx / k, ly / k);
        const sx = bx + (flip ? -lx - 1 : lx), sy = by + ly;
        if (sx >= 0 && sy >= 0 && sx < FW && sy < FH) F[sy * FW + sx] = col;
      }
  }
}
/** Outline width in layer pixels for a detail k (1 at k = 1; change to taste). */
export let OUTLINE = (k) => Math.max(1, Math.round(k * 0.5));
export function setOutline(fn) { OUTLINE = fn; }
