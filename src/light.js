// SYSTEM 3e - global illumination: how much sky every spot of the stage sees through its own hills and trees, from which side, and what colour bounces back.
import { clamp } from './track.js';
export function bakeLight(T, plants) {
  const C = 4, W = Math.ceil((T.maxX - T.minX) / C) + 1, H = Math.ceil((T.maxZ - T.minZ) / C) + 1, n = W * H, gy = new Float32Array(n), top = new Float32Array(n), lo = new Float32Array(n), hi = new Float32Array(n), use = new Uint8Array(n), alb = new Float32Array(n * 3), cov = new Float32Array(n);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i, x = T.minX + i * C, z = T.minZ + j * C, p = T.project(x, z); gy[k] = T.ground(x, z, p); const d = Math.hypot(x - T.X[p.i], z - T.Z[p.i]); use[k] = d < 46 ? 1 : 0; const g = d < 2.6 ? [.055, .058, .060] : [.088, .086, .042]; for (let q = 0; q < 3; q++) alb[k * 3 + q] = g[q]; }
  const tint = [[.035, .050, .028], [.040, .052, .030], [.075, .100, .034], [.150, .085, .024], [.040, .056, .028]];
  for (const t of plants.trees) { // splat each crown as a volume that dims the light crossing it
    const r = t.sc * .15, i0 = Math.max(0, Math.round((t.x - r - T.minX) / C)), i1 = Math.min(W - 1, Math.round((t.x + r - T.minX) / C)), j0 = Math.max(0, Math.round((t.z - r - T.minZ) / C)), j1 = Math.min(H - 1, Math.round((t.z + r - T.minZ) / C)), m = (i1 - i0 + 1) * (j1 - j0 + 1), e = .30 * t.sc * .62 / (C * C) / m;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * W + i; top[k] = Math.max(top[k], t.sc); hi[k] += e; lo[k] += e * (t.v === 1 ? .22 : 1.15); const c = Math.min(1, e * 5); cov[k] += c; for (let q = 0; q < 3; q++) alb[k * 3 + q] += (tint[t.v][q] - alb[k * 3 + q]) * Math.min(.7, c); } }
  const AZ = 12, EL = [[.24, .24], [.66, .42], [1.13, .34]], D = [3, 6.5, 11, 17, 25, 36, 52, 76], dirs = Array.from({ length: AZ }, (_, a) => [Math.cos(a / AZ * 6.28318), Math.sin(a / AZ * 6.28318)]);
  const px = new Uint8Array(n * 4 * 3), open = new Float32Array(n).fill(.8);
  for (let L = 0; L < 2; L++) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, o = (L * n + k) * 4; let sum = 0, bx = 0, bz = 0; if (!use[k]) { px[o] = 205; px[o + 1] = px[o + 2] = 128; px[o + 3] = 255; continue; } const y0 = gy[k] + (L ? 7 : .8);
    for (const [cx, cz] of dirs) for (const [el, w] of EL) {
      const tn = Math.tan(el), ce = 1 / Math.cos(el); let tr = 1, pd = 0; for (const d of D) { const ii = Math.round(i + cx * d / C), jj = Math.round(j + cz * d / C), dd = d - pd; pd = d; if (ii < 0 || jj < 0 || ii >= W || jj >= H) break; const q = jj * W + ii, h = y0 + d * tn - gy[q]; if (h < 0) { tr = 0; break; } if (h < top[q]) tr *= Math.exp(-(h < top[q] * .42 ? lo[q] : hi[q]) * Math.min(dd, 9) * ce * (1 - .6 * h / top[q])); if (tr < .02) break; }
      sum += tr * w; bx += tr * w * cx * Math.cos(el); bz += tr * w * cz * Math.cos(el); }
    sum /= AZ; bx /= AZ * .5; bz /= AZ * .5; if (!L) open[k] = sum; px[o] = clamp(sum, 0, 1) * 255; px[o + 1] = clamp(.5 + bx * .5, 0, 1) * 255; px[o + 2] = clamp(.5 + bz * .5, 0, 1) * 255; px[o + 3] = 255;
  }
  // bounce: what the lit surroundings send back, gathered over roughly twelve metres
  let B = new Float32Array(n * 3); for (let k = 0; k < n; k++) for (let q = 0; q < 3; q++) B[k * 3 + q] = alb[k * 3 + q] * (.25 + .75 * open[k]);
  for (let pass = 0; pass < 2; pass++) for (const st of [1, W]) { const O = new Float32Array(n * 3); for (let k = 0; k < n; k++) for (let q = 0; q < 3; q++) { let s = 0; for (let e = -2; e <= 2; e++) { const m = clamp(k + e * st, 0, n - 1); s += B[m * 3 + q]; } O[k * 3 + q] = s / 5; } B = O; }
  for (let k = 0; k < n; k++) { const o = (2 * n + k) * 4; for (let q = 0; q < 3; q++) px[o + q] = clamp(B[k * 3 + q] * 5, 0, 1) * 255; px[o + 3] = 255; }
  return { W, H, C, px, open };
}
export const lightAt = (T, { W, H, C, data: px }) => { const n = W * H; return (x, z, L) => { const u = clamp((x - T.minX) / C, 0, W - 1.001), v = clamp((z - T.minZ) / C, 0, H - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, r = [0, 0, 0]; for (let q = 0; q < 3; q++) { const e = (a, b) => px[(L * n + (j + b) * W + i + a) * 4 + q] / 255; r[q] = (e(0, 0) * (1 - f) + e(1, 0) * f) * (1 - g) + (e(0, 1) * (1 - f) + e(1, 1) * f) * g; } return r; }; };
