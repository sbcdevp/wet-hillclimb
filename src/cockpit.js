// SYSTEM 3a - cockpit and rig geometry. Hard parts are lofted, soft parts are meshed from distance fields.
import { clamp, mix, smooth, vnoise, fbm } from './track.js';
import { M4, LAY, WIPE, HAND, sub, add, mul, norm, cross3, dot3 } from './anim.js';

// vertex = pos3 nrm3 mat part aux3 ao
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export class Mesh {
  constructor() { this.v = []; this.i = []; }
  get n() { return this.v.length / 12; }
  vert(p, n, mat, part, a = p, ao = 1) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], mat, part, a[0], a[1], a[2], ao); return this.n - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  // flat quad p0..p3 with uv in aux
  plate(p0, p1, p2, p3, mat, part = 0) { const n = norm(cross3(sub(p1, p0), sub(p3, p0))); const b = this.n; [[p0, 0, 0], [p1, 1, 0], [p2, 1, 1], [p3, 0, 1]].forEach(([p, u, v]) => this.vert(p, n, mat, part, [u, v, 0])); this.quad(b, b + 1, b + 2, b + 3); }
  tube(path, r, mat, part = 0, seg = 12, closed = false) {
    const N = path.length, b = this.n, rf = typeof r === 'function' ? r : () => r; let u = null, L = 0;
    for (let k = 0; k < N; k++) {
      const a = path[closed ? (k - 1 + N) % N : Math.max(0, k - 1)], c = path[closed ? (k + 1) % N : Math.min(N - 1, k + 1)], t = norm(sub(c, a));
      if (!u) u = norm(cross3(t, Math.abs(t[1]) < .9 ? [0, 1, 0] : [1, 0, 0])); u = norm(sub(u, mul(t, dot3(u, t)))); const w = cross3(t, u); if (k) L += Math.hypot(...sub(path[k], path[k - 1]));
      for (let j = 0; j <= seg; j++) { const q = j / seg * 2 * Math.PI, n = add(mul(u, Math.cos(q)), mul(w, Math.sin(q))); this.vert(add(path[k], mul(n, rf(k / (N - 1)))), n, mat, part, [L, q, k / (N - 1)]); }
    }
    const S = seg + 1; for (let k = 0; k < N - 1 + (closed ? 1 : 0); k++) for (let j = 0; j < seg; j++) { const a = b + k * S + j, c = b + ((k + 1) % N) * S + j; this.quad(a, a + 1, c + 1, c); }
  }
  // naive surface nets
  sdf(f, lo, hi, h, mat, part = 0, xf = null, auxf = null) {
    const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1, g = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1);
    for (let z = 0, k = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, k++) g[k] = f(lo[0] + x * h, lo[1] + y * h, lo[2] + z * h);
    const X = 1, Y = nx, Z = nx * ny, off = [0, X, Y, X + Y, Z, X + Z, Y + Z, X + Y + Z], ed = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
      const k = x + y * Y + z * Z; let m = 0; for (let c = 0; c < 8; c++) if (g[k + off[c]] < 0) m |= 1 << c; if (!m || m === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0; for (const [a, b] of ed) { const A = g[k + off[a]], B = g[k + off[b]]; if ((A < 0) === (B < 0)) continue; const t = A / (A - B); sx += mix(a & 1, b & 1, t); sy += mix(a >> 1 & 1, b >> 1 & 1, t); sz += mix(a >> 2, b >> 2, t); n++; }
      const p = [lo[0] + (x + sx / n) * h, lo[1] + (y + sy / n) * h, lo[2] + (z + sz / n) * h], e = h * .5;
      let nn = norm([f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)]);
      const q = xf ? M4.pt(xf, p) : p; if (xf) nn = norm(sub(M4.pt(xf, nn), M4.pt(xf, [0, 0, 0])));
      id[k] = this.vert(q, nn, typeof mat === 'function' ? mat(p) : mat, part, auxf ? auxf(p) : p);
    }
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const k = x + y * Y + z * Z, a = g[k] < 0;
      if (a !== g[k + X] < 0) { const q = [id[k], id[k - Y], id[k - Y - Z], id[k - Z]]; a ? this.quad(...q) : this.quad(q[3], q[2], q[1], q[0]); }
      if (a !== g[k + Y] < 0) { const q = [id[k], id[k - Z], id[k - Z - X], id[k - X]]; a ? this.quad(...q) : this.quad(q[3], q[2], q[1], q[0]); }
      if (a !== g[k + Z] < 0) { const q = [id[k], id[k - X], id[k - X - Y], id[k - Y]]; a ? this.quad(...q) : this.quad(q[3], q[2], q[1], q[0]); }
    }
  }
}
// distance helpers
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const cap = (x, y, z, a, b, r, r2 = r) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1); return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - mix(r, r2, t); };
const rbox = (x, y, z, hx, hy, hz, r) => { const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r, c = Math.abs(z) - hz + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r; };
const ell = (x, y, z, a, b, c) => { const k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / a / a, y / b / b, z / c / c); return k1 < 1e-6 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };

export const MAT = { dash: 0, tube: 1, suede: 2, black: 4, gold: 5, glove: 6, sleeve: 7, strap: 8, shell: 9, visor: 10, lcd: 11, panel: 12, red: 13, led: 14, door: 15, chrome: 16, label: 17, wiper: 18, frame: 19, steel: 20, orange: 21, teal: 22, tyre: 23, rim: 24, seat: 25, dark: 26, key: 27, blue: 28, clay: 29, cloth: 30, skin: 31, hood: 32, trim: 35, buckle: 36, wing: 37, board: 38 };
// un-project a pixel of the 1636x919 reference frame onto the plane z = const
const camM = M4.mul(M4.mul(M4.mul(M4.tr(...LAY.cam), M4.ry(LAY.yaw)), M4.rx(LAY.pitch)), M4.rz(LAY.roll));
export const px = (x, y, z) => { const o = M4.pt(camM, [0, 0, 0]), d = sub(M4.pt(camM, [(x - 818) * .000938, (459.5 - y) * .000938, -1]), o), t = (z - o[2]) / d[2]; return add(o, mul(d, t)); };

// windscreen plane: u across (metres from centre), v up the glass
export const GLASS = { o: [0, .402, -.80], up: norm([0, .56, .33]), w: .605, h: .612, r: .085 };
export const glassPt = (u, v, lift = 0) => { const n = [0, -GLASS.up[2], GLASS.up[1]]; const bow = -.035 * (1 - (u / GLASS.w) ** 2); return [u, GLASS.o[1] + GLASS.up[1] * v + n[1] * (lift + bow), GLASS.o[2] + GLASS.up[2] * v + n[2] * (lift + bow)]; };
function outline(grow, r, n = 14) { // rounded, slightly tapered opening
  const o = [], W = GLASS.w + grow, H = GLASS.h, gb = grow * .28, corners = [[1, 0], [1, 1], [-1, 1], [-1, 0]];
  corners.forEach(([sx, sy], c) => { for (let k = 0; k <= n; k++) { const a = (c - 1) * Math.PI / 2 + k / n * Math.PI / 2; let v = sy ? H + grow - r : r - gb; v += Math.sin(a) * r; const taper = 1 - .055 * v / H; o.push([(sx * (W - r) + Math.cos(a) * r) * taper, v]); } });
  const d = []; o.forEach((p, i) => { const q = o[(i + 1) % o.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.max(1, Math.round(L / .05)); for (let k = 0; k < m; k++) d.push([mix(p[0], q[0], k / m), mix(p[1], q[1], k / m)]); }); return d;
}
// the clock's arm slides along the dash so that the screen is in the picture whatever the shape of the window (a = width / height)
export function slideFor(a) { const hx = (a >= 1.5 ? .767 : .767 * Math.max(.62, a / 1.5)) / .000938, p = px(Math.min(1462, 818 + hx - 152), Math.min(776, 459.5 + hx / a - 94), -.50), q = px(1462, 776, -.50); return M4.tr(...sub(p, q)); }
export function buildGlass() { // pos3 uv2 as Mesh with aux = u,v,which
  const m = new Mesh(), n = [0, -GLASS.up[2], GLASS.up[1]], NX = 24, NY = 6, W = GLASS.w + .03, H = GLASS.h + .03;
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const u = mix(-W, W, i / NX), v = mix(-.03, H, j / NY); m.vert(glassPt(u, v, -.012), n, 40, 0, [u, v, 0]); }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i; m.quad(a, a + 1, a + NX + 2, a + NX + 1); }
  for (const s of [-1, 1]) { const b = m.n, x = s * .672, g0 = glassPt(0, 0, 0), g1 = glassPt(0, GLASS.h, 0), fz = y => g0[2] + (g1[2] - g0[2]) * (y - g0[1]) / (g1[1] - g0[1]) + .035; [[fz(.36), .36], [.9, .36], [.9, 1.02], [fz(1.02), 1.02]].forEach(([z, y]) => m.vert([x, y, z], [-s, 0, 0], 41, 0, [z, y, s])); m.quad(b, b + 1, b + 2, b + 3); }
  return m;
}
const arc = (c, r, a0, a1, n, fn) => Array.from({ length: n + 1 }, (_, k) => { const a = mix(a0, a1, k / n); return fn(Math.cos(a) * r, Math.sin(a) * r); });
const bend = (pts, r = .06, n = 5) => { // round the corners of a polyline
  const o = [pts[0]]; for (let i = 1; i < pts.length - 1; i++) { const p = pts[i], a = norm(sub(pts[i - 1], p)), b = norm(sub(pts[i + 1], p)), q = Math.min(r, Math.hypot(...sub(pts[i - 1], p)) * .45, Math.hypot(...sub(pts[i + 1], p)) * .45); for (let k = 0; k <= n; k++) { const t = k / n; o.push(add(p, add(mul(a, q * (1 - t) * (1 - t)), mul(b, q * t * t)))); } } o.push(pts[pts.length - 1]); return o;
};

// --- the nose of the car as the driver sees it over the dash. aux = x, how far forward (0 screen .. 1 nose), what it is (0 paint 1 black 2 metal)
export const noseY = (x, z) => { const t = (-.88 - z) / .98, a = Math.abs(x), T = clamp(t, 0, 1.2); let y = .418 - .040 * T - .092 * T ** 3 - .30 * smooth(.95, 1.16, T) - .022 * (a / .72) ** 2 - .020 * (a / .72) ** 6; y += .040 * smooth(.30, .20, a) * smooth(.02, .20, t) * smooth(1.02, .70, t); y += .048 * Math.exp(-(((a - .655) / .062) ** 2)) * Math.exp(-(((z + 1.44) / .34) ** 2)); return y - .55 * smooth(.715, .83, a) - .03 * smooth(.02, -.04, t); };
function bonnet(m) {
  const NX = 132, NZ = 84, b = m.n, e = .004; for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const x = mix(-.82, .82, i / NX), z = mix(-.845, -2.0, j / NZ); m.vert([x, noseY(x, z), z], norm([noseY(x - e, z) - noseY(x + e, z), 2 * e, noseY(x, z - e) - noseY(x, z + e)]), MAT.hood, 0, [x, (-.88 - z) / .98, 0]); } for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = b + j * (NX + 1) + i; m.quad(a, a + 1, a + NX + 2, a + NX + 1); }
  const tag = (id, f) => { const s = m.n; f(); for (let i = s; i < m.n; i++) { const o = i * 12; m.v[o + 6] = MAT.hood; m.v[o + 8] = m.v[o]; m.v[o + 9] = (-.88 - m.v[o + 2]) / .98; m.v[o + 10] = id; } };
  for (const s of [-1, 1]) {
    tag(1, () => { for (let k = 0; k < 5; k++) { const z = -1.10 - k * .050, x = s * .405, y = noseY(x, z); m.sdf((X, Y, Z) => { const u = Y - y - .008, w = Z - z, c = .92, q = .39; return rbox(X - x, u * c - w * q, u * q + w * c, .080, .0026, .019, .002); }, [x - .088, y - .012, z - .026], [x + .088, y + .030, z + .026], .0046, MAT.hood); } }); // louvres, open to the rear
    const px0 = s * .47, pz = -1.70, py = noseY(px0, pz); tag(2, () => { m.tube([[px0, py, pz], [px0, py + .004, pz], [px0, py + .0045, pz]], t => t > .9 ? .001 : .020, MAT.hood, 0, 22); m.tube([[px0, py, pz], [px0, py + .030, pz], [px0, py + .032, pz]], t => t > .9 ? .001 : .0048, MAT.hood, 0, 12); m.tube([[px0 - .020, py + .018, pz], [px0 + .024, py + .018, pz]], .0016, MAT.hood, 0, 6); }); // bonnet pins
  }
  // air scoop on the bulge
  tag(0, () => m.sdf((X, Y, Z) => { const y0 = noseY(X, Z), k = smooth(-1.04, -1.27, Z), o = Math.max(rbox(X, Y - y0 - .004, Z + 1.18, .125, .010 + .028 * k, .115, .012), Y - y0 - .040 * k - .006); return Math.max(o, -rbox(X, Y - y0 - .012, Z + 1.30, .110, .017, .055, .008)); }, [-.14, .36, -1.31], [.14, .50, -1.05], .0052, MAT.hood));
  // a bar of four round lamps on the nose, seen from behind
  tag(1, () => { m.tube([[-.52, .325, -1.80], [.52, .325, -1.80]], .011, MAT.hood, 0, 12); for (const x of [-.40, -.14, .14, .40]) { const c = [x, .352, -1.86]; m.sdf((X, Y, Z) => Math.max(ell(X - c[0], Y - c[1], Z - c[2], .078, .078, .072), c[2] - .012 - Z), [x - .086, c[1] - .086, c[2] - .02], [x + .086, c[1] + .086, c[2] + .08], .0052, MAT.hood); m.tube([[x, .325, -1.80], [x, noseY(x, -1.78) - .01, -1.78]], .007, MAT.hood, 0, 8); } });
  tag(2, () => { for (const x of [-.40, -.14, .14, .40]) m.tube(Array.from({ length: 40 }, (_, k) => { const a = k / 40 * 6.28318; return [x + Math.cos(a) * .079, .352 + Math.sin(a) * .079, -1.866]; }), .0042, MAT.hood, 0, 8, true); });
}
export function buildCockpit() {
  const m = new Mesh(), rot = (p, a) => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a), p[2]];
  // --- windscreen surround: rubber lip, frame face, then the return into the cabin
  const rings = [[outline(0, GLASS.r), -.014], [outline(-.004, GLASS.r), .012], [outline(.012, GLASS.r + .01), .022], [outline(.034, GLASS.r + .02), .03], [outline(.066, GLASS.r + .03), .055]];
  const nr = rings.map(([o, l]) => o.map(([u, v]) => glassPt(u, v, l))), cn = nr[0].length;
  for (let k = 0; k < nr.length - 1; k++) { const b = m.n; for (let i = 0; i <= cn; i++) { const j = i % cn, a = nr[k][Math.min(j, nr[k].length - 1)], c = nr[k + 1][Math.min(j, nr[k + 1].length - 1)], q = nr[k][(j + 1) % nr[k].length]; const n = norm(cross3(sub(q, a), sub(c, a))); const s = n[2] < 0 ? -1 : 1; m.vert(a, mul(n, s), MAT.frame, 0, [i, 0, k]); m.vert(c, mul(n, s), MAT.frame, 0, [i, 1, k]); } for (let i = 0; i < cn; i++) m.quad(b + i * 2, b + i * 2 + 2, b + i * 2 + 3, b + i * 2 + 1); }
  // roof skin + header, doors, sills
  const roof = (x, z) => [x, 1.005 - .05 * (x / .66) ** 4 - .02 * smooth(-.2, -.5, z), z]; { const b = m.n; for (let j = 0; j <= 10; j++) for (let i = 0; i <= 16; i++) m.vert(roof(mix(-.67, .67, i / 16), mix(-.47, 1.1, j / 10)), [0, -1, 0], MAT.dark, 0); for (let j = 0; j < 10; j++) for (let i = 0; i < 16; i++) { const a = b + j * 17 + i; m.quad(a, a + 1, a + 18, a + 17); } }
  for (const s of [-1, 1]) {
    // A-post skin closing the gap between screen and side glass
    m.sdf((x, y, z) => cap(x, y, z, [s * .665, .34, -.80], [s * .632, .985, -.40], .034), [s * .65 - .08, .28, -.86], [s * .65 + .08, 1.04, -.34], .012, MAT.dark);
    m.sdf((x, y, z) => smin(rbox(x - s * .70, y - .06, z - .05, .035, .345, .95, .02), rbox(x - s * .672, y - .395, z - .05, .022, .02, .95, .015), .03), [s * .70 - .08, -.32, -.95], [s * .70 + .06, .44, 1.05], .02, s < 0 ? MAT.dash : MAT.door);
    // roll cage
    m.tube(bend([[s * .60, -.2, -.60], [s * .598, .30, -.71], [s * .555, .925, -.40], [s * .56, .935, .75]], .09), .0205, MAT.tube, 0, 16);
  }
  m.tube([[-.555, .945, -.40], [.555, .945, -.40]], .019, MAT.tube, 0, 14);
  m.tube([[-.56, .93, .02], [.56, .93, .02]], .019, MAT.tube, 0, 14);
  // --- dashboard: one wide pad that starts at the glass, rolls over and falls away into the dark
  const CR = (P, n) => { const o = []; for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < n; k++) { const t = k / n, g = j => P[clamp(j, 0, P.length - 1)], a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2); o.push(b.map((_, q) => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3))); } o.push(P[P.length - 1]); return o; };
  const PROF = CR([[-.835, .372], [-.815, .392], [-.755, .391], [-.690, .384], [-.640, .369], [-.607, .343], [-.592, .308], [-.592, .272], [-.604, .232], [-.628, .185], [-.655, .12], [-.672, .02], [-.675, -.12]], 7);
  let EDGE = null; const endX = z => { if (!EDGE) return 9; if (z <= EDGE[0][0]) return EDGE[0][1]; for (let i = 1; i < EDGE.length; i++) if (z < EDGE[i][0]) return mix(EDGE[i - 1][1], EDGE[i][1], (z - EDGE[i - 1][0]) / (EDGE[i][0] - EDGE[i - 1][0])); return .69; };
  const dashAt = (x, q) => { const i = Math.min(PROF.length - 2, q | 0), f = q - i, z = mix(PROF[i][0], PROF[i + 1][0], f), y = mix(PROF[i][1], PROF[i + 1][1], f), c = 1 - Math.min(1, (x / .605) ** 2), back = smooth(-.62, -.80, z); return [x, y + .017 * c * back - .010 * smooth(.25, .62, Math.abs(x)) * (1 - back) + (vnoise(x * 5 + 40, q * .16 + 40) - .5) * .0022 - .075 * smooth(-.002, .006, x - endX(z)) * smooth(.30, .33, y), z - .030 * c * back]; };
  const hitPad = (X, Y) => { let best = null, bd = 1e9; for (let q = 0; q < PROF.length - 1; q += .05) { let z = dashAt(.5, q)[2], r; for (let k = 0; k < 3; k++) { r = px(X, Y, z); z = dashAt(r[0], q)[2]; } const d = Math.abs(r[1] - dashAt(r[0], q)[1]); if (d < bd) { bd = d; best = dashAt(r[0], q); } } return best; };
  const LIP = CR([[1409, 604], [1418, 622], [1429, 642], [1443, 660], [1457, 674], [1471, 682], [1491, 688], [1512, 692], [1531, 699], [1549, 711], [1564, 724]], 5).map(([X, Y]) => hitPad(X, Y));
  { const o = []; for (const p of LIP) if (!o.length || p[2] > o[o.length - 1][0] + 1e-4) o.push([p[2], Math.max(p[0], o.length ? o[o.length - 1][1] : 0)]); EDGE = o; }
  { const NX = 170, NP = PROF.length - 1, b = m.n; for (let j = 0; j <= NP; j++) for (let i = 0; i <= NX; i++) { const zj = PROF[j][0], X1 = endX(zj) - .002, NA = NX - 14, x = i <= NA ? mix(-.66, X1, i / NA) : i === NA + 1 ? X1 + .0085 : mix(X1 + .0085, .69, (i - NA - 1) / 13), e = .004, a = dashAt(i <= NA ? Math.min(x, X1) - e : x - e, j), c = dashAt(i <= NA ? Math.min(x + e, X1) : x + e, j), u = dashAt(x, Math.max(0, j - .5)), v = dashAt(x, Math.min(NP - .001, j + .5)); m.vert(dashAt(x, Math.min(j, NP - .001)), norm(cross3(sub(v, u), sub(c, a))), MAT.dash, 0); } for (let j = 0; j < NP; j++) for (let i = 0; i < NX; i++) { const a = b + j * (NX + 1) + i; m.quad(a, a + NX + 1, a + NX + 2, a + 1); } }
  // the point of the pad seen at a pixel of the reference frame
  const onDash = (X, Y, lift = 0) => { let best = null, bd = 1e9; for (let q = 0; q < PROF.length - 1; q += .05) { const z0 = dashAt(0, q)[2], p = px(X, Y, z0), s = dashAt(p[0], q), r = px(X, Y, s[2]), d = Math.abs(r[1] - s[1]); if (d < bd) { bd = d; const s2 = dashAt(r[0], q), t = dashAt(r[0], q + .3); best = [s2, norm(cross3(sub(t, s2), [1, 0, 0]))]; } } return add(best[0], mul(best[1], lift)); };
  { // a flat folded lip along that edge, thinning out where it meets the pad
    const N = LIP.length, b = m.n, SG = 12; LIP.forEach((p, k) => { const t = norm(sub(LIP[Math.min(N - 1, k + 1)], LIP[Math.max(0, k - 1)])), sd = norm(cross3(t, [0, 1, 0])), up = norm(cross3(sd, t)), w = .0052 * (1 - .75 * smooth(.45, 1, k / (N - 1))), h = .0021 * (1 - .7 * smooth(.5, 1, k / (N - 1))); for (let j = 0; j <= SG; j++) { const a = j / SG * 6.28318, c = Math.cos(a), s = Math.sin(a); m.vert(add(add(p, mul(sd, c * w)), mul(up, s * h * (s < 0 ? 3.2 : 1) + .0022)), norm(add(mul(sd, c * .5), mul(up, s))), MAT.trim, 0, [k / N, a, 0]); } }); for (let k = 0; k < N - 1; k++) for (let j = 0; j < SG; j++) { const a = b + k * (SG + 1) + j; m.quad(a, a + 1, a + SG + 2, a + SG + 1); }
    m.plate([.50, .300, -.640], [.69, .300, -.640], [.69, .330, -.86], [.50, .330, -.86], MAT.seat); m.plate([.50, .330, -.86], [.69, .330, -.86], [.69, .372, -.86], [.50, .372, -.86], MAT.seat);
    // painted gusset between the pillar and the door, and its two screws
    const G = [[1537, 634], [1556, 636], [1580, 630], [1606, 606], [1720, 560], [1720, 830], [1490, 830], [1508, 705]].map(([x, y]) => px(x, y, -.665)), g0 = m.n, mid = px(1590, 720, -.659), gn = (p) => norm([(p[0] - mid[0]) * 2 - .25, (p[1] - mid[1]) * 3 + .55, .75]); m.vert(mid, gn(mid), MAT.door, 0, mid); G.forEach(p => m.vert(p, gn(p), MAT.door, 0, p)); for (let k = 0; k < G.length; k++) m.tri(g0, g0 + 1 + k, g0 + 1 + (k + 1) % G.length); }
  // demister slots: a dark slit, its bright lower lip and five ticks
  const slot = (x0, y0, x1, y1) => { const at = (t, dy, l) => onDash(mix(x0, x1, t), mix(y0, y1, t) + dy - 3 * Math.sin(Math.PI * t), l), run = (dy, l) => Array.from({ length: 15 }, (_, k) => at(k / 14, dy, l)); m.tube(run(0, .0002), .0030, MAT.dark, 0, 8); m.tube(run(3.1, .0014), .0012, MAT.door, 0, 6); for (let k = 0; k < 5; k++) { const t = .06 + k * .22; m.tube([at(t, -3.4, .0030), at(t + .002, 3.4, .0030)], .0014, MAT.chrome, 0, 6); } };
  slot(652, 583, 898, 591); slot(994, 596, 1367, 638);
  // right-hand face vent, left vent behind the wheel
  const vent = (c, w, h) => { m.sdf((x, y, z) => Math.max(rbox(x - c[0], y - c[1], z - c[2], w, h, .0085, .009), -rbox(x - c[0], y - c[1], z - c[2] - .009, w - .0034, h - .0034, .016, .006)), [c[0] - w - .01, c[1] - h - .01, c[2] - .02], [c[0] + w + .01, c[1] + h + .01, c[2] + .02], .0026, MAT.panel); for (let k = 0; k < 5; k++) m.sdf((x, y, z) => rbox(x - c[0], y - c[1] - mix(-h, h, (k + 1) / 6), z - c[2] - .002, w - .003, .0016, .006, .0012), [c[0] - w, c[1] + mix(-h, h, (k + 1) / 6) - .006, c[2] - .012], [c[0] + w, c[1] + mix(-h, h, (k + 1) / 6) + .006, c[2] + .012], .0024, MAT.tube); };
  vent(add(onDash(1500, 822), [0, 0, .004]), .052, .027); vent(px(402, 706, -.62), .046, .03); { const c = onDash(1457, 866, .002); m.sdf((x, y, z) => ell(x - c[0], y - c[1], z - c[2], .0062, .0062, .0035), sub(c, [.01, .01, .008]), add(c, [.01, .01, .008]), .0018, MAT.chrome); }
  { // embossed label tape, loop strap with its plate
    const a = onDash(1080, 758, .004); m.plate([a[0] - .03, a[1] - .010, a[2]], [a[0] + .03, a[1] - .012, a[2]], [a[0] + .03, a[1] + .008, a[2]], [a[0] - .03, a[1] + .010, a[2]], MAT.label);
    const b = onDash(1212, 736, .001); m.sdf((x, y, z) => rbox(x - b[0], y - b[1], z - b[2] + (y - b[1]) * .25, .058, .016, .0026, .002), sub(b, [.07, .03, .012]), add(b, [.07, .03, .012]), .004, MAT.dash);
    for (const [x, y] of [[1163, 737], [1255, 742]]) { const c = onDash(x, y, .007); m.sdf((X, Y, Z) => Math.hypot(X - c[0], Y - c[1], (Z - c[2]) * 1.4) - .006, sub(c, [.01, .01, .01]), add(c, [.01, .01, .01]), .0022, MAT.chrome); }
    const P = [[1186, 778], [1184, 805], [1196, 838], [1222, 856], [1256, 856], [1284, 838], [1294, 806], [1286, 778], [1268, 756], [1244, 748]].map(([x, y], i) => px(x, y, -.565 - .02 * Math.abs(i - 5) / 5)), cr = []; for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < 6; k++) { const t = k / 6, g = j => P[clamp(j, 0, P.length - 1)], p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2); cr.push([0, 1, 2].map(q => .5 * (2 * p1[q] + (p2[q] - p0[q]) * t + (2 * p0[q] - 5 * p1[q] + 4 * p2[q] - p3[q]) * t * t + (3 * p1[q] - p0[q] - 3 * p2[q] + p3[q]) * t ** 3))); }
    m.tube(cr, .0042, MAT.chrome, 0, 10); for (const e of [[0, 3], [cr.length - 4, cr.length - 1]]) m.tube(cr.slice(e[0], e[1] + 1), .0062, MAT.chrome, 0, 10);
  }
  // --- switch panel: a tilted alloy box (own frame), with toggle, start, master, 8 backlit keys, lever
  {
    const c = px(893, 830, -.545), X = M4.mul(M4.mul(M4.tr(...c), M4.rx(-.16)), M4.rz(-.075)), W = .083, H = .118;
    m.sdf((x, y, z) => rbox(x, y, z + .02, W, H, .024, .009), [-W - .01, -H - .01, -.05], [W + .01, H + .01, .012], .0036, MAT.panel, 0, X);
    m.plate(...[[-W * .97, -H * .97, .0046], [W * .97, -H * .97, .0046], [W * .97, H * .97, .0046], [-W * .97, H * .97, .0046]].map(p => M4.pt(X, p)), 33);
    m.sdf((x, y, z) => { const o = rbox(x, y + .0075, z - .004, .0755, .0475, .0042, .003), c = Math.max(Math.abs(x) - .0755 + .014, 0), e = Math.max(Math.abs(y + .0075) - .0475 + .014, 0), r = Math.hypot(c, e) + Math.min(Math.max(Math.abs(x) - .0755, Math.abs(y + .0075) - .0475) + .014, 0) - .014; return Math.max(Math.hypot(r + .0022, Math.max(z - .0052, 0)) - .0024, o - .004); }, [-.082, -.062, 0], [.082, .047, .012], .0017, MAT.panel, 0, X);
    const knob = (x, y, r, h, mat) => m.sdf((a, b, z) => { const q = Math.hypot(a - x, b - y) - r, w = Math.abs(z - .004 - h / 2) - h / 2; return Math.min(Math.max(q, w), 0) + Math.hypot(Math.max(q, 0), Math.max(w, 0)) - .0012; }, [x - r - .006, y - r - .006, 0], [x + r + .006, y + r + .006, h + .012], Math.max(.0014, r / 8), mat, 0, X);
    knob(.047, .073, .0172, .004, MAT.black); knob(.047, .073, .0145, .013, MAT.red); knob(-.010, .073, .0142, .0055, MAT.door); knob(-.010, .073, .0112, .0074, MAT.tube); knob(-.053, .075, .0085, .0035, MAT.chrome); knob(-.053, .075, .0055, .0075, MAT.chrome);
    m.tube([[-.053, .075, .006], [-.0555, .080, .018], [-.0585, .0855, .029], [-.0592, .0865, .0312], [-.0594, .0868, .0318]].map(p => M4.pt(X, p)), t => t > .9 ? .0006 : t > .7 ? .0040 : mix(.0026, .0046, t), MAT.chrome, 0, 12);
    for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) { knob(sx * .074, sy * .108, .0054, .0010, MAT.dark); knob(sx * .074, sy * .108, .0031, .0022, MAT.door); }
    for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) { const x = -.053 + k * .0355, y = .012 - r * .037; m.sdf((a, b, z) => rbox(a - x, b - y, z - .007, .0138, .0125, .006, .0055), [x - .018, y - .017, 0], [x + .018, y + .017, .018], .0022, MAT.key, 0, X, p => [(p[0] - x) / .0135, (p[1] - y) / .0125, r * 4 + k + 1]); const on = [1, 1, 0, 0, 1, 0, 1, 0][r * 4 + k]; m.plate(...[[-.0035, .0152, .0062], [.0035, .0152, .0062], [.0035, .0186, .0062], [-.0035, .0186, .0062]].map(p => M4.pt(X, [p[0] + x, p[1] + y, p[2]])), on ? MAT.led : MAT.dark); }
    // lever rising in front of the panel
    const l0 = px(860, 985, -.44), l1 = px(862, 862, -.455); m.tube(Array.from({ length: 40 }, (_, k) => mix3(l0, l1, k / 39)), t => .0128 - .0016 * (t > .45 && t < .96 && (t * 14) % 1 < .28 ? 1 : 0), MAT.black, 0, 20); m.sdf((x, y, z) => ell(x - l1[0], y - l1[1], z - l1[2], .019, .0085, .019), sub(l1, [.025, .015, .025]), add(l1, [.025, .015, .025]), .0024, MAT.chrome);
    // side bracket
    const s0 = M4.pt(X, [W, -.02, -.01]), s1 = M4.pt(X, [W + .03, .085, -.03]); { const q = [[W + .001, .018, .001], [W + .034, .064, -.012], [W + .032, .012, -.012], [W + .002, -.062, .001]].map(p => M4.pt(X, p)); m.plate(...q, MAT.panel); m.tube([q[0], q[1], q[2], q[3]], .0013, MAT.panel, 0, 6); for (const [y, z] of [[.004, .004], [-.044, .004]]) { const c = M4.pt(X, [W + .006, y, z]); m.sdf((x, Y, Z) => Math.hypot(x - c[0], Y - c[1], Z - c[2]) - .0040, sub(c, [.007, .007, .007]), add(c, [.007, .007, .007]), .0016, MAT.chrome); } }
  }
  // --- dash display on the column, facing the driver
  {
    const c = px(556, 560, -.665), X = M4.mul(M4.mul(M4.tr(...c), M4.ry(.34)), M4.rx(-.16)), W = .066, H = .043;
    m.sdf((x, y, z) => { const ch = (Math.abs(x) + Math.abs(y) - W - H + .014) * .707; return Math.max(rbox(x, y, z + .012, W, H, .014, .004), ch); }, [-W - .008, -H - .008, -.034], [W + .008, H + .008, .01], .0034, MAT.black, 0, X);
    m.plate(...[[-W * .9, -H * .86, .0032], [W * .9, -H * .86, .0032], [W * .9, H * .9, .0032], [-W * .9, H * .9, .0032]].map(p => M4.pt(X, p)), MAT.lcd);
    m.tube([M4.pt(X, [0, -.02, -.030]), add(LAY.wheel, [0, .01, -.22])], .010, MAT.black, 0, 12);
  }
  // --- steering wheel (part 1, own frame: disc in xy, driver on +z)
  {
    const R = LAY.wheelR, ring = Array.from({ length: 96 }, (_, k) => { const a = k / 96 * 2 * Math.PI; return [Math.cos(a) * R, Math.sin(a) * R, 0]; });
    const b = m.n; for (let k = 0; k <= 128; k++) { const a = k / 128 * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); for (let j = 0; j <= 18; j++) { const q = j / 18 * 2 * Math.PI, rr = .0162 + .0008 * Math.cos(3 * q); m.vert([c * (R + rr * Math.cos(q)), s * (R + rr * Math.cos(q)), rr * 1.06 * Math.sin(q)], [c * Math.cos(q), s * Math.cos(q), Math.sin(q)], MAT.suede, 1, [a, q, 0]); } } for (let k = 0; k < 128; k++) for (let j = 0; j < 18; j++) { const a = b + k * 19 + j; m.quad(a, a + 19, a + 20, a + 1); }
    m.sdf((x, y, z) => {
      const ax = Math.abs(x); let d = Math.hypot(x, y) - .058;
      d = smin(d, cap(ax, y, 0, [.05, .012, 0], [.168, .034, 0], .021, .012), .045); d = smin(d, cap(x, y, 0, [0, -.04, 0], [0, -.168, 0], .024, .014), .045);
      d = Math.max(d, -(Math.hypot(x, y) - .027)); for (const yy of [-.085, -.11]) d = Math.max(d, -(Math.hypot(x, y - yy) - .0052)); for (const xx of [.09, .115]) d = Math.max(d, -(Math.hypot(ax - xx, y - .021) - .0048));
      const w = Math.abs(z + .004) - .0024; return Math.min(Math.max(d, w), 0) + Math.hypot(Math.max(d, 0), Math.max(w, 0)) - .0006;
    }, [-.18, -.18, -.012], [.18, .07, .004], .0026, MAT.black, 1);
    for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283 + .5, x = Math.cos(a) * .040, y = Math.sin(a) * .040; m.sdf((X, Y, Z) => Math.max(Math.hypot(X - x, Y - y) - .0042, Math.abs(Z + .001) - .0026), [x - .007, y - .007, -.006], [x + .007, y + .007, .005], .0013, MAT.chrome, 1); }
    const btn = (x, y, mat) => m.sdf((X, Y, Z) => Math.min(Math.max(Math.hypot(X - x, Y - y) - .0068, Math.abs(Z - .002) - .006), Math.max(Math.hypot(X - x, Y - y) - .009, Math.abs(Z) - .0025)), [x - .013, y - .013, -.006], [x + .013, y + .013, .012], .0016, mat, 1);
    btn(-.103, .042, MAT.red); btn(.098, .040, MAT.blue);
    m.tube([[0, 0, -.016], [0, 0, -.045]], .034, MAT.black, 1, 28); m.tube([[0, 0, -.045], [0, 0, -.052], [0, 0, -.054], [0, 0, -.066], [0, 0, -.068], [0, 0, -.082]].map(p => [.010, .026, p[2]]), t => t < .5 ? .050 : t < .7 ? .044 : .054, MAT.gold, 1, 40); m.tube([[.010, .026, -.044], [.010, .026, -.045]], t => t ? .050 : .030, MAT.gold, 1, 40); m.tube([[0, 0, -.05], [0, 0, -.42]], .024, MAT.black, 1, 18);
    m.sdf((x, y, z) => Math.max(Math.hypot(x, y) - .041, Math.abs(z + .0105) - .003), [-.05, -.05, -.017], [.05, .05, -.003], .003, MAT.dark, 1);
  }
  // paddles, parts 8 (right) and 9 (left)
  for (const s of [1, -1]) m.sdf((x, y, z) => { const X = x * s, d = Math.max(rbox(X - .105, y - .034, 0, .034, .034, 1, .012), (X * .5 + y - .112) * .9); const w = Math.abs(z + .026 + (X - .07) * .12) - .0018; return Math.max(Math.min(d, cap(X, y, 0, [.03, .01, 0], [.09, .04, 0], .012)), w); }, s > 0 ? [.01, -.01, -.045] : [-.15, -.01, -.045], s > 0 ? [.15, .10, -.012] : [-.01, .10, -.012], .0026, MAT.tube, s > 0 ? 8 : 9);
  // --- gear lever, part 15: own frame at the grip, y along the stick
  {
    m.tube([[0, -LAY.leverLen, 0], [0, -.30, 0], [0, -.075, 0], [0, -.052, 0]], .0078, MAT.steel, 15, 18); m.tube([[0, -.068, 0], [0, -.066, 0], [0, -.054, 0], [0, -.052, 0]], t => t > .1 && t < .9 ? .0128 : .0105, MAT.chrome, 15, 24);
    m.sdf((x, y, z) => { const w = Math.abs(y) < .040 ? .0007 * smooth(.3, .8, Math.abs(Math.sin(y * 420))) : 0; return smin(Math.max(Math.hypot(x, z) - .0148 + w, Math.abs(y + .002) - .049), ell(x, y - .056, z, .0195, .0155, .0195), .008); }, [-.024, -.056, -.024], [.024, .076, .024], .0021, MAT.black, 15); m.tube([[0, .0712, 0], [0, .0726, 0]], t => t ? .0096 : .0108, MAT.red, 15, 24);
  }
  // --- gloves (left in part 1 with the wheel, right in part 14, free to leave it). Palm, four fingers and thumb are separate pieces modelled
  // closed round the rim; every finger vertex carries its bone and how much the bone before it still pulls (aux.w), so the joints bend like cloth over knuckles
  for (const s of [1, -1]) {
    const R = LAY.wheelR, vly = x => Math.abs(Math.sin(x)), rim = (d, X, z) => Math.max(d, .0168 - Math.hypot(X, z / 1.06)), xf = M4.rz(LAY.grip[s > 0 ? 0 : 1]), part = s > 0 ? 14 : 1, auxf = p => [p[0] * s - R, p[1], p[2]];
    const piece = (f, lo, hi, h) => { const b = m.n, x = [s * (lo[0] + R), s * (hi[0] + R)]; m.sdf((x, y, z) => f(x * s - R, y, z, x), [Math.min(...x), lo[1], lo[2]], [Math.max(...x), hi[1], hi[2]], h, MAT.glove, part, xf, auxf); return b; };
    piece((X, y, z, x) => {
      let d = cap(X, y, z, [.036, .022, .002], [.024, -.050, .046], .0225, .027);
      d = smin(d, cap(X, y, z, [.034, -.024, .000], [.018, -.052, .050], .0205, .028), .016); d = smin(d, cap(X, y, z, [.020, .000, .030], [.012, -.045, .052], .020, .025), .018);
      for (const F of HAND.fingers) d = smin(d, cap(X, y, z, [.034, F.y - .004, .014], F.j[0], F.r + .0004, F.r + .0022), .004);
      d = smin(d, cap(X, y, z, HAND.thumb[0], mix3(HAND.thumb[0], HAND.thumb[1], .35), .0165, .0150), .010); d = smin(d, cap(X, y, z, [.017, -.052, .049], [.012, -.075, .070], .030, .034), .014);
      if (d > .010 || d < -.008) return rim(d, X, z); const wob = vnoise(x * 26 + 9, y * 22 + z * 24 + 50) - .5, wrist = smooth(-.018, -.052, y), web = Math.exp(-(((X - .018) / .02) ** 2 + ((y + .012) / .022) ** 2)) * smooth(.012, .03, z);
      return rim(d - .0027 * wrist * (vly((y - z * .55) * 135 + X * 38 + wob * 5) - .6) - .0022 * web * (vly((y + X * .9) * 190 + wob * 4) - .6) + wob * .0016, X, z);
    }, [-.045, -.116, -.040], [.075, .070, .112], .0021);
    const skin = (b, chain, first) => { for (let i = b; i < m.n; i++) { const o = i * 12, p = [m.v[o + 8], m.v[o + 9], m.v[o + 10]]; let best = 9, bone = first, par = 0; for (let k = 0; k < chain.length - 1; k++) { const A = chain[k], q = sub(chain[k + 1], A), t = clamp(dot3(sub(p, A), q) / dot3(q, q), 0, 1), e = Math.hypot(...sub(p, add(A, mul(q, t)))); if (e < best) { best = e; bone = first + k; par = t < .3 ? .5 * (1 - t / .3) : 0; if (t > .7 && k < chain.length - 2) { bone++; par = 1 - .5 * (t - .7) / .3; } } } m.v[o + 11] = 2 + bone + Math.min(par, .98); } };
    HAND.fingers.forEach((F, k) => { const c = F.j, r = F.r, b = piece((X, y, z, x) => {
      let d = cap(X, y, z, c[0], c[1], r + .0020, r + .0002); d = smin(d, cap(X, y, z, c[1], c[2], r + .0006, r - .0002), .002); d = smin(d, cap(X, y, z, c[2], c[3], r + .0002, r * .90), .002);
      d = smin(d, Math.hypot(X - c[1][0], y - c[1][1], z - c[1][2]) - r - .0011, .003); // the middle knuckle stands out
      const wob = vnoise(x * 60 + 9 + k * 7, y * 40 + z * 60 + 50) - .5; let cr = 0; for (const q of [c[1], c[2]]) { const l = Math.hypot(X - q[0], z - q[2]); cr += Math.exp(-((l / .010) ** 2)) * (vly(Math.atan2(z - q[2], X - q[0]) * 4.5 + wob * 2) - .6); }
      return rim(d - .0009 * cr + wob * .0012, X, z); 
    }, [-.043, F.y - .021, -.052], [.058, F.y + .019, .014], .00185); skin(b, c, 1 + k * 3); });
    { const c = HAND.thumb, b = piece((X, y, z, x) => { let d = smin(cap(X, y, z, c[0], c[1], .0160, .0134), cap(X, y, z, c[1], c[2], .0137, .0108), .003); const wob = vnoise(x * 50 + 3, y * 44 + z * 50 + 20) - .5, l = Math.hypot(y - c[1][1], z - c[1][2]); return rim(d - .0010 * Math.exp(-((l / .012) ** 2)) * (vly(y * 420 + wob * 3) - .6) + wob * .0013, X, z); }, [-.022, -.042, .008], [.042, .062, .060], .0019); skin(b, c, 13); }
  }
  // --- helmet (part 2, faces -z): open eyeport, chin bar, rubber trim, a face in a balaclava, clear visor lifted
  {
    const shell = (x, y, z) => { let d = ell(x, y - .012, z - .010, .126, .142, .150); d = smin(d, ell(x, y + .080, z + .075, .080, .052, .100), .05); d = smin(d, rbox(x, y + .088, z + .089, .072, .052, .080, .034) + Math.max(0, Math.hypot(x / .072, Math.max(0, -z - .089) / .080) - 1) * .035, .024); d = smin(d, ell(x, y + .085, z - .05, .098, .06, .09), .05); d -= .0022 * smooth(.010, .002, Math.abs(y - .080 + z * .30)) * smooth(.03, -.02, z); return Math.max(d, -(y + .140)); };
    const eye = (x, y, z) => rbox(x, y - .010, z + .165, .2, .063, .136, .042);
    m.sdf((x, y, z) => { const o = shell(x, y, z); return Math.max(o, -eye(x, y, z), -(o + .020)); }, [-.15, -.15, -.20], [.15, .165, .17], .0036, MAT.shell, 2);
    m.sdf((x, y, z) => Math.hypot(Math.max(Math.abs(shell(x, y, z) + .003) - .002, 0), eye(x, y, z) - .001) - .0042, [-.14, -.075, -.19], [.14, .095, .0], .0032, MAT.dark, 2);
    m.sdf((x, y, z) => { let d = ell(x, y + .012, z + .018, .080, .108, .098); d = smin(d, cap(x, y, z, [0, .010, -.106], [0, -.018, -.117], .008, .011), .018); d = smin(d, cap(Math.abs(x), y, z, [.012, .032, -.104], [.040, .030, -.092], .010, .010), .015); d = smin(d, cap(Math.abs(x), y, z, [0, -.046, -.112], [.016, -.045, -.108], .008, .006), .012); return d; }, [-.1, -.13, -.15], [.1, .1, .09], .0052, MAT.skin, 2);
    for (const s of [-1, 1]) { const y = -.080, z = .060; let x = .16; while (x > .05 && shell(x, y, z) > 0) x -= .0005; const c = [s * (x + .002), y, z], F = (X, Y, Z) => { const a = Y - c[1], b = Z - c[2], u = a * .96 - b * .28, v = a * .28 + b * .96; const pl = rbox(X - c[0], u, v, .0035, .0125, .024, .003); return Math.min(Math.max(pl, .0045 - Math.hypot(u, v + .012)), Math.max(Math.hypot(u, v - .010) - .0068, Math.abs(X - c[0]) - .0062)); }; m.sdf(F, [c[0] - .012, y - .022, z - .032], [c[0] + .012, y + .022, z + .032], .0022, MAT.buckle, 2); }
    const vr = M4.rx(.50); m.sdf((x, y, z) => { const o = ell(x, y - .010, z - .004, .1335, .147, .163), c = -smin(smin(y + .052 + z * .10, .066 - y, .05), .012 - Math.abs(y) * .55 - z, .05); return Math.max(o, -(o + .0075), c); }, [-.155, -.115, -.19], [.155, .09, .055], .0036, MAT.visor, 2, vr);
    for (const s of [-1, 1]) { const b = [s > 0 ? .118 : -.156, -.024, -.018], e = [s > 0 ? .156 : -.118, .034, .042]; m.sdf((x, y, z) => Math.min(Math.max(Math.hypot(y - .004, z - .012) - .0165, Math.abs(x - s * .139) - .006), Math.max(Math.hypot(y - .004, z - .012) - .0085, Math.abs(x - s * .144) - .006)), b, e, .0022, MAT.dark, 2); }
  }
  // --- torso, HANS collar, harness, seat wings
  {
    const c = LAY.helmet[0], fold = (x, y, z) => (fbm(x * 14 + 30, y * 9 + z * 14 + 30, 3) - .5) * .022;
    m.sdf((x, y, z) => { const X = Math.abs(x - c); let d = ell(X, y - .16, z - .085, .205, .30, .135); d = smin(d, cap(X, y, z, [0, .43, .06], [.185, .415, .065], .072, .066), .07); d = smin(d, cap(X, y, z, [0, .42, .04], [0, .56, .03], .062, .058), .05); return d + fold(x, y, z); }, [c - .30, -.16, -.08], [c + .30, .56, .25], .0095, MAT.cloth);
    for (const s of [-1, 1]) {
      const P = []; for (let k = 0; k <= 48; k++) { const t = k / 48; P.push([c + s * mix(.115, .095, t), mix(.515, .02, t ** 2.2) + .015 * Math.sin(t * 3), mix(.16, -.075, Math.min(1, t * 1.9)) + .02 * t]); }
      const b = m.n; P.forEach((p, k) => { const t = norm(sub(P[Math.min(48, k + 1)], P[Math.max(0, k - 1)])), n = norm(cross3([1, 0, 0], t)), nn = n[2] > 0 ? mul(n, -1) : n; const puck = .0011 * Math.sin(k * .55) + .0006 * Math.sin(k * 1.3 + s); for (let j = 0; j <= 12; j++) { const e = -.045 + .0075 * j, w = Math.abs(e), pipe = Math.max(0, 1 - ((w - .0415) / .0045) ** 2), dome = .017 * Math.sqrt(Math.max(0, 1 - (w / .044) ** 2)) - .004 * Math.exp(-(((w - .031) / .003) ** 2)), sl = e / .045 * .85 + puck * 40; m.vert(add(add(p, [e, 0, 0]), mul(nn, .003 + dome + pipe * .004 + puck * (1 - w / .045))), norm(add(nn, [sl * (w > .036 ? 1.6 : .55), 0, 0])), MAT.strap, 0, [e, k / 48, 1]); } }); for (let k = 0; k < 48; k++) for (let j = 0; j < 12; j++) { const a = b + k * 13 + j; m.quad(a, a + 1, a + 14, a + 13); }
    }
    m.sdf((x, y, z) => { const X = Math.abs(x - c); let d = Math.max(cap(X, y, z, [.0, .455, .10], [.115, .455, .02], .05, .038), -cap(X, y, z, [0, .47, .02], [0, .47, .02], .085)); return d; }, [c - .17, .39, -.04], [c + .17, .52, .17], .0068, MAT.strap, 0, null, p => [p[0], p[1], 0]);
    m.sdf((x, y, z) => { const X = Math.abs(x - c); const wing = Math.max(ell(X - .06, y - .12, z - .20, .23, .52, .30), -ell(X - .02, y - .12, z - .12, .225, .60, .30)); return Math.max(wing, y - .36, -.16 - y) - .006; }, [c - .33, -.18, -.14], [c + .33, .60, .53], .0125, MAT.seat);
  }
  { const z = .10, e = [[-60, 772], [60, 822], [170, 872], [250, 910], [330, 960]].map(([x, y]) => px(x, y, z)); m.tube(CR(e, 6), .0105, MAT.wing, 0, 14); const lo = [[-60, 1000], [330, 1000]].map(([x, y]) => px(x, y, z - .004)), b = m.n; [...e, lo[1], lo[0]].forEach(p => m.vert(p, norm([.25, .75, .6]), MAT.wing, 0, p)); for (let k = 1; k < e.length + 1; k++) m.tri(b, b + k, b + k + 1); }
  // --- the stage clock: a rugged screen on a short arm, turned to the lens
  {
    const c = px(1462, 776, -.50), W = .118, H = .066, X = M4.mul(M4.mul(M4.mul(M4.tr(...c), M4.ry(-.02)), M4.rx(-.30)), M4.rz(-.035));
    m.sdf((x, y, z) => { const o = rbox(x, y, z + .012, W, H, .013, .010), hole = rbox(x, y, z - .006, W - .0105, H - .0085, .0085, .003), bump = Math.min(...[-1, 1].flatMap(a => [-1, 1].map(b => rbox(x - a * (W - .010), y - b * (H - .010), z + .011, .0155, .0155, .0155, .007)))); return Math.min(Math.max(o, -hole), Math.max(bump, -hole)); }, [-W - .012, -H - .012, -.036], [W + .012, H + .012, .012], .0034, MAT.black, 16, X);
    m.plate(...[[-W + .0095, -H + .0075, -.0015], [W - .0095, -H + .0075, -.0015], [W - .0095, H - .0075, -.0015], [-W + .0095, H - .0075, -.0015]].map(p => M4.pt(X, p)), MAT.board, 16);
    m.tube([M4.pt(X, [0, .01, -.024]), M4.pt(X, [0, .012, -.060]), M4.pt(X, [0, .03, -.130])], t => t < .3 ? .013 : .0095, MAT.black, 16, 14); m.sdf((x, y, z) => Math.hypot(x, y - .01, z + .040) - .017, [-.022, -.012, -.062], [.022, .032, -.018], .0036, MAT.chrome, 16, X);
    for (const s of [-1, 1]) for (const e of [-1, 1]) { const q = M4.pt(X, [s * (W - .008), e * (H - .008), .0052]); m.sdf((x, y, z) => Math.hypot(x - q[0], y - q[1], z - q[2]) - .0031, sub(q, [.006, .006, .006]), add(q, [.006, .006, .006]), .0015, MAT.chrome, 16); }
  }
  // --- wiper (part 3: +x along the blade, origin at the spindle)
  {
    const arm = [[0, 0, .018], [.05, .004, .022], [.17, .007, .026], [.31, .005, .020]]; m.tube(arm, t => mix(.0085, .0042, t), MAT.wiper, 3, 8); m.tube([[.04, .012, .020], [.20, .013, .020], [.30, .008, .018]], .0025, MAT.wiper, 3, 8);
    m.sdf((x, y, z) => Math.min(rbox(x - .365, y, z - .012, .212, .0034, .005, .002), rbox(x - .365, y + .002, z - .003, .210, .0018, .007, .001), rbox(x - .31, y + .002, z - .02, .020, .006, .006, .003)), [.14, -.014, -.008], [.59, .02, .032], .0042, MAT.wiper, 3);
    m.sdf((x, y, z) => Math.max(Math.hypot(x, y) - .015, Math.abs(z - .012) - .012), [-.02, -.02, -.004], [.02, .02, .03], .003, MAT.wiper, 3);
  }
  bonnet(m);
  return m;
}

// Distance to the nearest surface on a grid, for tracing shadows. want(mat, part) picks the triangles; r8, 0..0.2 m.
export function bakeSDF(m, lo, hi, h, want) {
  const N = lo.map((v, k) => Math.ceil((hi[k] - v) / h)), [nx, ny, nz] = N, INF = 1e6, g = new Float32Array(nx * ny * nz).fill(INF), V = m.v, I = m.i;
  const put = (x, y, z) => { const i = (x - lo[0]) / h | 0, j = (y - lo[1]) / h | 0, k = (z - lo[2]) / h | 0; if (x >= lo[0] && y >= lo[1] && z >= lo[2] && i < nx && j < ny && k < nz) g[i + nx * (j + ny * k)] = 0; };
  for (let t = 0; t < I.length; t += 3) { const a = I[t] * 12, b = I[t + 1] * 12, c = I[t + 2] * 12; if (!want(V[a + 6], V[a + 7])) continue; const e = Math.max(Math.hypot(V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]), Math.hypot(V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]), Math.hypot(V[c] - V[b], V[c + 1] - V[b + 1], V[c + 2] - V[b + 2])), n = Math.ceil(e / (h * .7));
    if (n < 2) { put(V[a], V[a + 1], V[a + 2]); continue; } for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v; put(V[a] * w + V[b] * u + V[c] * v, V[a + 1] * w + V[b + 1] * u + V[c + 1] * v, V[a + 2] * w + V[b + 2] * u + V[c + 2] * v); } }
  const M = Math.max(nx, ny, nz), f = new Float64Array(M), v = new Int32Array(M), z = new Float64Array(M + 1), line = (o, st, n) => { let any = false; for (let q = 0; q < n; q++) { f[q] = g[o + q * st]; if (f[q] < INF) any = true; } if (!any) return; let k = 0; v[0] = 0; z[0] = -1e9; z[1] = 1e9; for (let q = 1; q < n; q++) { let s; do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = 1e9; } k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; g[o + q * st] = (q - v[k]) ** 2 + f[v[k]]; } };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) line(nx * (j + ny * k), 1, nx); for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) line(i + nx * ny * k, nx, ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) line(i + nx * j, nx * ny, nz);
  const row = Math.ceil(nx / 256) * 256, out = new Uint8Array(row * ny * nz); for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out[i + row * (j + ny * k)] = Math.min(255, Math.sqrt(g[i + nx * (j + ny * k)]) * h / .2 * 255); return { N, row, data: out, lo, size: N.map(n => n * h) };
}
// How much of each window (front, left, right) every point of the cabin can see: ray-marched once through a voxelised cockpit.
export function bakeVis(m, parts) {
  const N = [56, 56, 80], h = .025, o = [-.7, -.35, -1], occ = new Uint8Array(N[0] * N[1] * N[2]), out = new Uint8Array(occ.length * 4), at = (x, y, z) => { const i = (x - o[0]) / h | 0, j = (y - o[1]) / h | 0, k = (z - o[2]) / h | 0; return i < 0 || j < 0 || k < 0 || i >= N[0] || j >= N[1] || k >= N[2] ? -1 : i + N[0] * (j + N[1] * k); };
  for (let i = 0; i < m.v.length; i += 12) { const mt = m.v[i + 6], pr = m.v[i + 7]; if (mt === MAT.frame || mt === MAT.hood || mt === MAT.glove || mt === MAT.visor || mt === MAT.label || pr === 3 || pr > 7) continue; const p = M4.pt(parts[pr], [m.v[i], m.v[i + 1], m.v[i + 2]]), q = at(...p); if (q >= 0) occ[q] = 1; }
  const R = (n => () => { n = Math.imul(n, 1664525) + 1013904223 | 0; return (n >>> 8) / 16777216; })(7), T = []; for (let k = 0; k < 24; k++) { const u = (k * .618034) % 1, v = (k + .5) / 24; T.push([glassPt(mix(-.55, .55, u), mix(.06, .56, v)), [-.66, mix(.46, .92, v), mix(-.45, .5, u)], [.66, mix(.46, .92, v), mix(-.45, .5, u)]]); }
  const S = [10, 5, 5]; for (let z = 0, c = 0; z < N[2]; z++) for (let y = 0; y < N[1]; y++) for (let x = 0; x < N[0]; x++, c++) for (let w = 0; w < 3; w++) { let hit = 0; const px = o[0] + (x + .5) * h, py = o[1] + (y + .5) * h, pz = o[2] + (z + .5) * h; for (let r = 0; r < S[w]; r++) { const t = T[(R() * 24) | 0][w], dx = t[0] - px, dy = t[1] - py, dz = t[2] - pz, L = Math.hypot(dx, dy, dz), n = L / .034 | 0; let ok = 1; for (let k = 1.3 + R(); k < n - 1.2; k++) { const q = at(px + dx * k / n, py + dy * k / n, pz + dz * k / n); if (q >= 0 && occ[q]) { ok = 0; break; } } hit += ok; } out[c * 4 + w] = hit / S[w] * 255; }
  const b = new Uint8Array(out), st = [1, N[0], N[0] * N[1]]; for (let z = 1; z < N[2] - 1; z++) for (let y = 1; y < N[1] - 1; y++) for (let x = 1; x < N[0] - 1; x++) { const c = x + N[0] * (y + N[1] * z); for (let w = 0; w < 3; w++) { let s = out[c * 4 + w] * 2; for (const d of st) s += out[(c + d) * 4 + w] + out[(c - d) * 4 + w]; b[c * 4 + w] = s / 8; } }
  return { N, data: b };
}
// --- the exposed rig: tube frame, coilovers, wheels, legs. Parts 4-7 wheels, 10-13 springs
export function buildRig(P) {
  const m = new Mesh(), S = MAT.steel, g = -P.cg, T = (p, r = .024, mt = S) => m.tube(bend(p, .1), r, mt, 0, 14);
  for (const s of [-1, 1]) {
    T([[s * .62, g + .22, -.95], [s * .64, g + .20, -.55], [s * .66, g + .2, 1.0]], .026); T([[s * .60, g + .2, -.62], [s * .62, .38, -.80], [s * .56, .96, -.40], [s * .56, .97, .55], [s * .62, .30, .60], [s * .62, g + .2, .60]], .026);
    T([[s * .56, .95, .55], [s * .52, .30, 1.32]]); T([[s * .62, g + .2, .60], [s * .52, .30, 1.32], [s * .48, g + .22, 1.45], [s * .66, g + .2, 1.0]]); T([[s * .64, g + .22, -.55], [s * .62, .18, .60]], .02); T([[s * .62, .22, -.70], [s * .64, g + .22, .60]], .02);
    T([[s * .62, .36, -.80], [s * .50, .20, -1.45], [s * .46, g + .2, -1.55], [s * .60, g + .2, -.95]], .024); T([[s * .60, g + .22, -.95], [s * .50, .20, -1.42]], .02);
    for (const [z, ty] of [[-P.a, .32], [P.b, .36]]) { T([[s * .30, g + .20, z - .16], [s * .66, g + .26, z], [s * .30, g + .20, z + .16]], .016); T([[s * .34, g + .42, z - .12], [s * .66, g + .40, z], [s * .34, g + .42, z + .12]], .014); m.sdf((x, y, Z) => Math.max(Math.hypot(x - s * .47, Z - z) - .062, Math.abs(y - ty - .02) - .012), [s * .47 - .08, ty - .01, z - .08], [s * .47 + .08, ty + .05, z + .08], .01, S); }
  }
  for (const [y, z] of [[.97, -.38], [.97, .55], [g + .2, -.95], [g + .2, .6], [.30, 1.32], [.30, .60], [.36, -.80], [g + .2, -1.55], [g + .22, 1.45]]) T([[-.56, y, z], [.56, y, z]], .022);
  T([[-.56, .95, .56], [.62, g + .22, .60]], .02);
  // floor pan, pedals box, steering motor housing
  m.sdf((x, y, z) => rbox(x, y - g - .17, z - .1, .62, .008, .98, .006), [-.65, g + .15, -.9], [.65, g + .2, 1.1], .02, MAT.clay);
  m.sdf((x, y, z) => { const q = Math.max(Math.abs(x + .365) * .92 + Math.abs(y - .30) * .4, Math.abs(y - .30)) - .055; return Math.max(q, Math.abs(z + .82) - .13); }, [-.46, .21, -.98], [-.27, .39, -.66], .009, MAT.rim);
  // legs
  for (const s of [-1, 1]) { const c = LAY.helmet[0] + s * .10; m.sdf((x, y, z) => { let d = cap(x, y, z, [c, -.12, .05], [c + s * .02, .07, -.42], .085, .068); d = smin(d, cap(x, y, z, [c + s * .02, .07, -.42], [c, -.20, -.80], .062, .046), .03); d = smin(d, cap(x, y, z, [c, -.20, -.80], [c, -.15, -.93], .045, .034), .03); return d + (fbm(z * 16 + 60, x * 9 + y * 8 + 60, 2) - .5) * .022; }, [c - .14, -.29, -1.0], [c + .14, .18, .16], .011, MAT.cloth); }
  for (let w = 0; w < 4; w++) {
    const b = m.n, prof = [[.075, .19], [.085, .225], [.10, .27], [.098, .295], [.085, .308], [.045, .311], [0, .312], [-.045, .311], [-.085, .308], [-.098, .295], [-.10, .27], [-.085, .225], [-.075, .19], [.075, .19]];
    for (let k = 0; k <= 56; k++) { const a = k / 56 * 6.28318; prof.forEach(([x, r], j) => { const p = prof[(j + 1) % 14], q = prof[(j + 12) % 13], n = norm([-(p[1] - q[1]), (p[0] - q[0]), 0]); m.vert([x, Math.cos(a) * r, Math.sin(a) * r], [-n[0], -n[1] * Math.cos(a), -n[1] * Math.sin(a)], MAT.tyre, 4 + w, [a, x, r]); }); } for (let k = 0; k < 56; k++) for (let j = 0; j < 13; j++) { const a = b + k * 14 + j; m.quad(a, a + 1, a + 15, a + 14); }
    const s = w & 1 ? 1 : -1; m.tube([[-.09, 0, 0], [.09, 0, 0]], .192, MAT.rim, 4 + w, 48); m.tube([[s * .075, 0, 0], [s * .088, 0, 0]], .198, MAT.rim, 4 + w, 48);
    m.sdf((x, y, z) => { const r = Math.hypot(y, z), a = Math.atan2(z, y), n = 9, q = Math.abs(((a / 6.28318 * n) % 1 + 1.5) % 1 - .5) / n * 6.28318 * r; const sp = Math.max(q - mix(.010, .017, r / .19), r - .194); const d = Math.min(sp, r - .038); return Math.max(d, Math.abs(x - s * (.055 + .018 * smooth(.05, .19, r))) - .011) * .8; }, [s * .065 - .03, -.2, -.2], [s * .065 + .03, .2, .2], .0072, MAT.rim, 4 + w);
    const sp = []; for (let k = 0; k <= 150; k++) { const t = k / 150, a = t * 6 * 6.28318; sp.push([Math.cos(a) * .052, t, Math.sin(a) * .052]); } m.tube(sp, .0085, w < 2 ? MAT.orange : MAT.teal, 10 + w, 8); m.tube([[0, -.1, 0], [0, .55, 0]], .022, MAT.black, 10 + w, 12); m.tube([[0, .5, 0], [0, 1.1, 0]], .030, S, 10 + w, 12);
  }
  return m;
}
// --- sleeves + gauntlets, re-skinned every frame along the IK chain
const RING = 40, SEGS = 124, HEM = .275;
// cloth relief, worked out once: [rest, extra when the elbow bends]. Folds have round crests and sharp valleys.
const FOLD = [0, 1].map(ai => { const o = new Float32Array((SEGS + 1) * (RING + 1) * 2), v = x => Math.abs(Math.sin(x)); for (let k = 0; k <= SEGS; k++) for (let j = 0; j <= RING; j++) {
  const t = k / SEGS, a = j / RING * 6.28318, ca = Math.cos(a), sa = Math.sin(a), w = vnoise(ca * 1.1 + 9 + ai * 7, t * 9 + sa * 1.1 + 9) - .5, w2 = vnoise(ca * 1.3 + 30, t * 15 + sa * 1.3 + ai * 11) - .5, i = (k * (RING + 1) + j) * 2;
  const tape = ai ? 1 : 1 - .85 * Math.exp(-(((a - 5.3) / .42) ** 2)); // the sewn-on stripe keeps the cloth flat under it
  if (t < HEM) o[i] = .0044 * (v(1.5 * a + t * 13 + w * 5) - .6) * smooth(.02, .10, t) * smooth(HEM, HEM - .05, t) + .0042 * (v(t * 78 + ca * 1.3 + w * 4) - .6) * smooth(.13, .03, t) + .008 * w;
  else { const hem = smooth(.44, .29, t), m = smooth(-.12, .22, w2); o[i] = .0115 * m * (v(t * 40 + sa * 1.5 + ca * .8 + w * 5) - .55) * (1 - hem * .6) + .0050 * hem * (v(t * 62 + ca * 1.1 + w * 3.2) - .55) + .015 * w; o[i + 1] = .0105 * Math.exp(-(((t - .52) / .10) ** 2)) * (v(t * 58 + ca * 1.7 + w * 2) - .5) * (.55 - .45 * ca); o[i] *= tape; o[i + 1] *= tape; }
} return o; });
export const ARM = { verts: 2 * (SEGS + 1) * (RING + 1), idx: (() => { const o = []; for (let a = 0; a < 2; a++) for (let k = 0; k < SEGS; k++) for (let j = 0; j < RING; j++) { const b = a * (SEGS + 1) * (RING + 1) + k * (RING + 1) + j; o.push(b, b + 1, b + RING + 2, b, b + RING + 2, b + RING + 1); } return new Uint32Array(o); })(), data: new Float32Array(2 * (SEGS + 1) * (RING + 1) * 12) };
export function skinArms(arms) {
  const D = ARM.data; let o = 0;
  arms.forEach((A, ai) => {
    const sg = ai ? -1 : 1, pts = [], q = .10;
    const wd = norm(sub(A.el, A.wr)), start = add(A.wr, mul(wd, .002)), eA = add(A.el, mul(norm(sub(A.wr, A.el)), q)), eB = add(A.el, mul(norm(sub(A.sh, A.el)), q));
    for (let k = 0; k <= SEGS; k++) { const t = k / SEGS; let p; if (t < .36) p = mix3(start, eA, t / .36); else if (t < .66) { const u = (t - .36) / .3; p = add(add(mul(eA, (1 - u) ** 2), mul(A.el, 2 * u * (1 - u))), mul(eB, u * u)); } else p = mix3(eB, add(A.sh, mul(norm(sub(A.sh, eB)), .040)), (t - .66) / .34); pts.push(p); }
    const plane = norm(cross3(sub(A.el, A.sh), sub(A.wr, A.el))), base = o / 12;
    const flex = 1 - clamp(dot3(norm(sub(A.sh, A.el)), norm(sub(A.wr, A.el))) * .5 + .5, 0, 1);
    for (let k = 0; k <= SEGS; k++) {
      const t = k / SEGS, tan = norm(sub(pts[Math.min(SEGS, k + 1)], pts[Math.max(0, k - 1)])), w = norm(sub(plane, mul(tan, dot3(plane, tan)))), u = cross3(w, tan), cuff = t < HEM;
      let r = cuff ? mix(.0345, .0555, Math.pow(t / HEM, .85)) : mix(.0425, .062, smooth(.27, .95, t)) + .007 * Math.exp(-(((t - .5) / .1) ** 2)); if (t > HEM - .017 && cuff) r += .0022; if (k === 0) r = .031; if (t > .90) r *= Math.sqrt(Math.max(0, 1 - ((t - .90) / .1) ** 2)) * .999 + .001;
      for (let j = 0; j <= RING; j++) {
        const a = j / RING * 6.28318, ca = Math.cos(a), sa = Math.sin(a), fi = (k * (RING + 1) + j) * 2, fold = FOLD[ai][fi] + FOLD[ai][fi + 1] * flex, R = r + fold;
        const n = add(mul(u, ca), mul(w, sa)), p = add(pts[k], mul(n, R)); D[o++] = p[0]; D[o++] = p[1]; D[o++] = p[2]; D[o++] = n[0]; D[o++] = n[1]; D[o++] = n[2]; D[o++] = cuff ? MAT.glove : MAT.sleeve; D[o++] = 0; D[o++] = cuff ? .2 + t * .262 / HEM : t; D[o++] = a * sg; D[o++] = ai; D[o++] = 1;
      }
    }
    const S = RING + 1, P = i => [D[(base + i) * 12], D[(base + i) * 12 + 1], D[(base + i) * 12 + 2]]; // smooth normals from the displaced surface
    for (let k = 0; k <= SEGS; k++) for (let j = 0; j <= RING; j++) { const k0 = Math.max(0, k - 1), k1 = Math.min(SEGS, k + 1), j0 = (j - 1 + RING) % RING, j1 = (j + 1) % RING, n = norm(cross3(sub(P(k * S + j1), P(k * S + j0)), sub(P(k1 * S + j), P(k0 * S + j)))), i = (base + k * S + j) * 12, s = n[0] * D[i + 3] + n[1] * D[i + 4] + n[2] * D[i + 5] < 0 ? -1 : 1; D[i + 3] = n[0] * s; D[i + 4] = n[1] * s; D[i + 5] = n[2] * s; }
  });
  return D;
}
